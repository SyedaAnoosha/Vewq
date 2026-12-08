-- 0011 · Applicant magic links.
--
-- The raw token (32 random bytes, base64url) exists only in the email. The database
-- keeps its SHA-256 hash. A link works for ONE viewing, until the earlier of
-- 72 hours or the viewing start, and dies when the viewing is moved or cancelled.
--
-- Staff issue links through issue_magic_link (as themselves, same scope rules as
-- booking). Applicants have no account: the web server looks the link up with the
-- service role and calls the applicant_* functions, which are granted to service_role
-- only and act only on the viewing the link belongs to. Every bad link (unknown,
-- edited, expired, revoked, malformed) gives the same answer: NOT_FOUND.

-- Hex text -> bytea, or NULL for anything that is not exactly a SHA-256 hex digest.
create function app.hash_from_hex(p_hex text) returns bytea
language sql immutable
as $$
  select case when p_hex ~ '^[0-9a-f]{64}$' then decode(p_hex, 'hex') end
$$;

-- The live link for a hash, or nothing.
create function app.live_link(p_hash_hex text) returns public.magic_links
language sql stable
set search_path = public, pg_temp
as $$
  select l.* from public.magic_links l
  where l.token_hash = app.hash_from_hex(p_hash_hex)
    and l.revoked_at is null
    and now() < l.expires_at
$$;

revoke all on function app.hash_from_hex(text) from public;
revoke all on function app.live_link(text) from public;

-- ── Staff: issue a link ────────────────────────────────────────────────
create function public.issue_magic_link(p_viewing uuid, p_hash_hex text) returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  v_uid    uuid := auth.uid();
  v_role   public.app_role := app.my_role();
  v_agency uuid := app.my_agency_id();
  v        public.viewings;
  v_hash   bytea := app.hash_from_hex(p_hash_hex);
  v_exp    timestamptz;
begin
  if v_role is null or v_agency is null or v_role = 'landlord' then
    return app.fail('FORBIDDEN');
  end if;
  if v_hash is null then
    return app.fail('INVALID_INPUT');
  end if;

  select * into v from public.viewings
  where id = p_viewing and agency_id = v_agency
    and (v_role = 'admin' or agent_id = v_uid)
  for update;
  if not found then
    return app.fail('NOT_FOUND');
  end if;
  if v.status = 'cancelled' or v.starts_at <= now() then
    return app.fail('INVALID_STATE');
  end if;

  -- One live link per viewing: a new one replaces the old one.
  update public.magic_links set revoked_at = now()
  where viewing_id = v.id and revoked_at is null;

  v_exp := least(now() + make_interval(hours => (select link_ttl_hours from public.app_settings where id = 1)),
                 v.starts_at);
  insert into public.magic_links (agency_id, viewing_id, token_hash, expires_at)
  values (v.agency_id, v.id, v_hash, v_exp);

  return jsonb_build_object('ok', true, 'expires_at', v_exp);
end;
$$;

-- ── Applicant: read ────────────────────────────────────────────────────
-- Only what the applicant needs. No ids, no other people's details.
create function public.applicant_get(p_hash_hex text) returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  l public.magic_links := app.live_link(p_hash_hex);
  r jsonb;
begin
  if l.id is null then
    return app.fail('NOT_FOUND');
  end if;
  update public.magic_links set last_used_at = now() where id = l.id;

  select jsonb_build_object(
           'ok', true,
           'starts_at', v.starts_at,
           'ends_at', v.ends_at,
           'status', v.status,
           'applicant_first_name', split_part(v.applicant_name, ' ', 1),
           'address_line1', p.address_line1,
           'town', p.town,
           'postcode', p.postcode,
           'agent_first_name', split_part(a.full_name, ' ', 1),
           'agency_name', ag.name,
           'expires_at', l.expires_at)
    into r
  from public.viewings v
  join public.properties p on p.id = v.property_id
  join public.profiles a on a.id = v.agent_id
  join public.agencies ag on ag.id = v.agency_id
  where v.id = l.viewing_id and v.status <> 'cancelled';

  return coalesce(r, app.fail('NOT_FOUND'));
end;
$$;

-- ── Applicant: confirm ─────────────────────────────────────────────────
-- Confirming twice is harmless.
create function public.applicant_confirm(p_hash_hex text) returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  l public.magic_links := app.live_link(p_hash_hex);
  v public.viewings;
begin
  if l.id is null then
    return app.fail('NOT_FOUND');
  end if;
  select * into v from public.viewings where id = l.viewing_id for update;
  if v.status = 'cancelled' then
    return app.fail('NOT_FOUND');
  end if;
  if v.status = 'booked' then
    perform set_config('app.actor_kind', 'applicant', true);
    update public.viewings set status = 'confirmed' where id = v.id;
  end if;
  update public.magic_links set last_used_at = now() where id = l.id;
  return jsonb_build_object('ok', true, 'status', 'confirmed');
end;
$$;

-- ── Applicant: cancel ──────────────────────────────────────────────────
create function public.applicant_cancel(p_hash_hex text, p_reason text default null) returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  l public.magic_links := app.live_link(p_hash_hex);
  v public.viewings;
  v_reason text := nullif(btrim(p_reason), '');
begin
  if l.id is null then
    return app.fail('NOT_FOUND');
  end if;
  if length(v_reason) > 200 then
    return app.fail('INVALID_INPUT');
  end if;
  select * into v from public.viewings where id = l.viewing_id for update;
  if v.status = 'cancelled' then
    return app.fail('NOT_FOUND');
  end if;

  perform set_config('app.actor_kind', 'applicant', true);
  update public.viewings
  set status = 'cancelled', cancel_reason = coalesce(v_reason, 'Cancelled by the applicant')
  where id = v.id;
  update public.magic_links set revoked_at = now()
  where viewing_id = v.id and revoked_at is null;
  return jsonb_build_object('ok', true, 'status', 'cancelled');
end;
$$;

-- ── Applicant: free times on a day ─────────────────────────────────────
-- Same agent, same property (the applicant does not pick staff). Up to 16 starts.
create function public.applicant_slots(p_hash_hex text, p_date date) returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  l    public.magic_links := app.live_link(p_hash_hex);
  v    public.viewings;
  pr   public.properties;
  w    public.working_hours;
  v_tz text := (select timezone from public.app_settings where id = 1);
  r    jsonb;
begin
  if l.id is null then
    return app.fail('NOT_FOUND');
  end if;
  select * into v from public.viewings where id = l.viewing_id;
  if v.status = 'cancelled' then
    return app.fail('NOT_FOUND');
  end if;
  if p_date is null then
    return app.fail('INVALID_INPUT');
  end if;
  select * into pr from public.properties where id = v.property_id;
  select * into w from public.working_hours where agent_id = v.agent_id and weekday = extract(isodow from p_date);
  if not found then
    return jsonb_build_object('ok', true, 'slots', '[]'::jsonb);
  end if;

  select coalesce(jsonb_agg(s order by s), '[]'::jsonb) into r
  from (
    select (t.local at time zone v_tz) as s, t.local
    from generate_series(
           p_date + greatest(w.start_local, coalesce(pr.available_from_local, w.start_local)),
           p_date + least(w.end_local, coalesce(pr.available_to_local, w.end_local)) - interval '30 minutes',
           interval '15 minutes') as t(local)
  ) c
  where (c.s at time zone v_tz) = c.local
    and c.s <> v.starts_at
    and app.check_slot(v.agent_id, v.property_id, c.s, v.id) is null
  limit 16;

  return jsonb_build_object('ok', true, 'slots', r);
end;
$$;

-- ── Applicant: move to a new time ──────────────────────────────────────
-- Same agent and property. The old link dies; p_new_hash_hex becomes the new link,
-- and the web server emails it. Returns the applicant's email for that purpose only.
create function public.applicant_reschedule(p_hash_hex text, p_starts_at timestamptz, p_new_hash_hex text)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  l      public.magic_links := app.live_link(p_hash_hex);
  v      public.viewings;
  v_new  bytea := app.hash_from_hex(p_new_hash_hex);
  v_code text;
  v_exp  timestamptz;
begin
  if l.id is null then
    return app.fail('NOT_FOUND');
  end if;
  if v_new is null or p_starts_at is null then
    return app.fail('INVALID_INPUT');
  end if;
  select * into v from public.viewings where id = l.viewing_id for update;
  if v.status = 'cancelled' then
    return app.fail('NOT_FOUND');
  end if;
  if p_starts_at = v.starts_at then
    return app.fail('INVALID_INPUT');
  end if;

  perform app.lock_slot(v.agent_id, v.property_id);
  v_code := app.check_slot(v.agent_id, v.property_id, p_starts_at, v.id);
  if v_code is not null then
    return app.fail(v_code);
  end if;

  perform set_config('app.actor_kind', 'applicant', true);
  update public.viewings
  set starts_at = p_starts_at,
      ends_at = p_starts_at + (v.ends_at - v.starts_at),
      status = 'booked'
  where id = v.id;

  update public.magic_links set revoked_at = now()
  where viewing_id = v.id and revoked_at is null;
  v_exp := least(now() + make_interval(hours => (select link_ttl_hours from public.app_settings where id = 1)),
                 p_starts_at);
  insert into public.magic_links (agency_id, viewing_id, token_hash, expires_at)
  values (v.agency_id, v.id, v_new, v_exp);

  return jsonb_build_object('ok', true, 'starts_at', p_starts_at,
                            'applicant_email', v.applicant_email, 'applicant_name', v.applicant_name);
exception
  when exclusion_violation then
    return app.fail('SLOT_TAKEN_AGENT');
end;
$$;

-- Staff call issue_magic_link as themselves. Applicant functions: web server (service role) only.
revoke all on function public.issue_magic_link(uuid, text) from public, anon;
grant execute on function public.issue_magic_link(uuid, text) to authenticated;

revoke all on function public.applicant_get(text) from public, anon, authenticated;
revoke all on function public.applicant_confirm(text) from public, anon, authenticated;
revoke all on function public.applicant_cancel(text, text) from public, anon, authenticated;
revoke all on function public.applicant_slots(text, date) from public, anon, authenticated;
revoke all on function public.applicant_reschedule(text, timestamptz, text) from public, anon, authenticated;
grant execute on function public.applicant_get(text) to service_role;
grant execute on function public.applicant_confirm(text) to service_role;
grant execute on function public.applicant_cancel(text, text) to service_role;
grant execute on function public.applicant_slots(text, date) to service_role;
grant execute on function public.applicant_reschedule(text, timestamptz, text) to service_role;
