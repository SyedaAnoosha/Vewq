-- 0008 · The only way to write a viewing: book, reschedule, cancel.
--
-- Each function is SECURITY DEFINER (app roles have no write grants at all) and:
--   1. works out the caller's role and agency from `profiles` (never from input),
--   2. treats anything outside the caller's scope as NOT_FOUND (no hint it exists),
--   3. takes transaction-level advisory locks, agent first then property, so two
--      bookings for the same agent or property run one after the other,
--   4. re-checks every rule with app.check_slot under those locks,
--   5. returns jsonb {ok, id} or {ok:false, code} instead of raising, so the API
--      answers 200 with a stable code the UI can map to a message.
-- The exclusion constraints from 0003 stay as the last line of defence.

-- Lock order is always: viewing row (if any) -> agent -> property. Same order everywhere = no deadlocks.
create function app.lock_slot(p_agent uuid, p_property uuid) returns void
language sql volatile
as $$
  select pg_advisory_xact_lock(hashtextextended('vewq:agent:' || p_agent::text, 0)),
         pg_advisory_xact_lock(hashtextextended('vewq:property:' || p_property::text, 0));
$$;
revoke all on function app.lock_slot(uuid, uuid) from public;

create function app.fail(p_code text) returns jsonb
language sql immutable
as $$ select jsonb_build_object('ok', false, 'code', p_code) $$;
revoke all on function app.fail(text) from public;

-- Map a constraint error that slipped past check_slot to a stable code.
create function app.code_for_constraint(p_constraint text) returns text
language sql immutable
as $$
  select case p_constraint
           when 'no_agent_overlap' then 'SLOT_TAKEN_AGENT'
           when 'no_property_overlap' then 'SLOT_TAKEN_PROPERTY'
           else 'INVALID_INPUT'
         end
$$;
revoke all on function app.code_for_constraint(text) from public;

-- ── book_viewing ────────────────────────────────────────────────────────
create function public.book_viewing(
  p_property        uuid,
  p_agent           uuid,
  p_starts_at       timestamptz,
  p_applicant_name  text,
  p_applicant_email text,
  p_applicant_phone text default null,
  p_notes           text default null
) returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  v_uid    uuid := auth.uid();
  v_role   public.app_role := app.my_role();
  v_agency uuid := app.my_agency_id();
  v_name   text := btrim(p_applicant_name);
  v_email  text := lower(btrim(p_applicant_email));
  v_phone  text := nullif(btrim(p_applicant_phone), '');
  v_notes  text := nullif(btrim(p_notes), '');
  v_code   text;
  v_id     uuid;
  v_constraint text;
begin
  -- Who: staff only. Agents book only for themselves.
  if v_role is null or v_agency is null or v_role = 'landlord' then
    return app.fail('FORBIDDEN');
  end if;
  if v_role = 'agent' and p_agent is distinct from v_uid then
    return app.fail('FORBIDDEN');
  end if;

  -- What: plain input checks (the table has the same checks as a backstop).
  if v_name is null or length(v_name) not between 2 and 80
     or v_email is null or v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 254
     or length(v_phone) > 30 or length(v_notes) > 500 then
    return app.fail('INVALID_INPUT');
  end if;

  -- Property and agent must be active and in the caller's agency.
  if not exists (select 1 from public.properties
                 where id = p_property and agency_id = v_agency and active) then
    return app.fail('NOT_FOUND');
  end if;
  if not exists (select 1 from public.profiles
                 where id = p_agent and agency_id = v_agency and role = 'agent' and active) then
    return app.fail('NOT_FOUND');
  end if;

  perform app.lock_slot(p_agent, p_property);

  v_code := app.check_slot(p_agent, p_property, p_starts_at);
  if v_code is not null then
    return app.fail(v_code);
  end if;

  perform set_config('app.actor_kind', 'user', true);
  insert into public.viewings (agency_id, property_id, agent_id, starts_at, ends_at,
                               applicant_name, applicant_email, applicant_phone, notes, created_by)
  values (v_agency, p_property, p_agent, p_starts_at,
          p_starts_at + make_interval(mins => (select viewing_minutes from public.app_settings where id = 1)),
          v_name, v_email, v_phone, v_notes, v_uid)
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
exception
  when exclusion_violation or check_violation then
    get stacked diagnostics v_constraint = constraint_name;
    return app.fail(app.code_for_constraint(v_constraint));
end;
$$;

-- ── reschedule_viewing ──────────────────────────────────────────────────
-- Moves a viewing to a new start (and optionally a new agent). Keeps the id.
-- A move always resets the status to 'booked' (the applicant must confirm again)
-- and revokes the applicant's old links. p_version, if given, must match the
-- version the caller saw, so a move based on stale data is refused.
create function public.reschedule_viewing(
  p_id        uuid,
  p_starts_at timestamptz,
  p_agent     uuid default null,
  p_version   int default null
) returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  v_uid    uuid := auth.uid();
  v_role   public.app_role := app.my_role();
  v_agency uuid := app.my_agency_id();
  v        public.viewings;
  v_agent  uuid;
  v_code   text;
  v_constraint text;
begin
  if v_role is null or v_agency is null or v_role = 'landlord' then
    return app.fail('FORBIDDEN');
  end if;

  -- Lock the row first. Outside the caller's scope it simply does not exist.
  select * into v from public.viewings
  where id = p_id and agency_id = v_agency
    and (v_role = 'admin' or agent_id = v_uid)
  for update;
  if not found then
    return app.fail('NOT_FOUND');
  end if;

  v_agent := coalesce(p_agent, v.agent_id);
  if v_role = 'agent' and v_agent <> v_uid then
    return app.fail('FORBIDDEN');
  end if;
  if v.status = 'cancelled' or (p_version is not null and p_version <> v.version) then
    return app.fail('INVALID_STATE');
  end if;
  if v_agent <> v.agent_id and not exists (
       select 1 from public.profiles
       where id = v_agent and agency_id = v_agency and role = 'agent' and active) then
    return app.fail('NOT_FOUND');
  end if;

  -- Nothing to move.
  if v_agent = v.agent_id and p_starts_at = v.starts_at then
    return jsonb_build_object('ok', true, 'id', v.id);
  end if;

  perform app.lock_slot(v_agent, v.property_id);

  v_code := app.check_slot(v_agent, v.property_id, p_starts_at, v.id);
  if v_code is not null then
    return app.fail(v_code);
  end if;

  perform set_config('app.actor_kind', 'user', true);
  update public.viewings
  set starts_at = p_starts_at,
      ends_at   = p_starts_at + (v.ends_at - v.starts_at),
      agent_id  = v_agent,
      status    = 'booked'
  where id = v.id;

  update public.magic_links set revoked_at = now()
  where viewing_id = v.id and revoked_at is null;

  return jsonb_build_object('ok', true, 'id', v.id);
exception
  when exclusion_violation or check_violation then
    get stacked diagnostics v_constraint = constraint_name;
    return app.fail(app.code_for_constraint(v_constraint));
end;
$$;

-- ── cancel_viewing ──────────────────────────────────────────────────────
-- Cancelled is final. The slot becomes free at once (constraints ignore cancelled rows).
create function public.cancel_viewing(
  p_id     uuid,
  p_reason text default null
) returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  v_uid    uuid := auth.uid();
  v_role   public.app_role := app.my_role();
  v_agency uuid := app.my_agency_id();
  v_reason text := nullif(btrim(p_reason), '');
  v        public.viewings;
begin
  if v_role is null or v_agency is null or v_role = 'landlord' then
    return app.fail('FORBIDDEN');
  end if;
  if length(v_reason) > 200 then
    return app.fail('INVALID_INPUT');
  end if;

  select * into v from public.viewings
  where id = p_id and agency_id = v_agency
    and (v_role = 'admin' or agent_id = v_uid)
  for update;
  if not found then
    return app.fail('NOT_FOUND');
  end if;
  if v.status = 'cancelled' then
    return app.fail('INVALID_STATE');
  end if;

  perform set_config('app.actor_kind', 'user', true);
  update public.viewings
  set status = 'cancelled',
      cancel_reason = coalesce(v_reason, 'Cancelled by the agency')
  where id = v.id;

  update public.magic_links set revoked_at = now()
  where viewing_id = v.id and revoked_at is null;

  return jsonb_build_object('ok', true, 'id', v.id);
end;
$$;

-- Signed-in users only. The functions themselves check role and agency.
revoke all on function public.book_viewing(uuid, uuid, timestamptz, text, text, text, text) from public, anon;
revoke all on function public.reschedule_viewing(uuid, timestamptz, uuid, int) from public, anon;
revoke all on function public.cancel_viewing(uuid, text) from public, anon;
grant execute on function public.book_viewing(uuid, uuid, timestamptz, text, text, text, text) to authenticated;
grant execute on function public.reschedule_viewing(uuid, timestamptz, uuid, int) to authenticated;
grant execute on function public.cancel_viewing(uuid, text) to authenticated;
