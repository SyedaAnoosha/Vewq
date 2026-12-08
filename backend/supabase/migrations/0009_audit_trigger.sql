-- 0009 · Audit trail. Every change to a viewing writes one audit_log row:
-- who did it, when, which fields changed (old and new values).
--
-- Only this trigger writes audit_log. App roles have SELECT (admins only, via RLS)
-- and nothing else, so nobody can edit or delete history through the API.
-- Applicant contact details are masked, so the log never holds a full email or phone.

-- Edits that are not a move, confirm or cancel (e.g. notes) are logged as 'updated'.
alter table public.audit_log drop constraint audit_log_action_check;
alter table public.audit_log add constraint audit_log_action_check
  check (action in ('created', 'rescheduled', 'confirmed', 'cancelled', 'updated'));

-- jane.doe@example.test -> j***@e***.test
create function app.mask_email(p_email text) returns text
language sql immutable
as $$
  select case
    when p_email is null then null
    when position('@' in p_email) = 0 then '***'
    else left(split_part(p_email, '@', 1), 1) || '***@'
         || left(split_part(p_email, '@', 2), 1) || '***'
         || coalesce('.' || nullif(substring(split_part(p_email, '@', 2) from '\.([^.]+)$'), ''), '')
  end
$$;

-- 07700 900101 -> ***101
create function app.mask_phone(p_phone text) returns text
language sql immutable
as $$
  select case when p_phone is null then null
              else '***' || right(regexp_replace(p_phone, '\D', '', 'g'), 3) end
$$;

-- Row as jsonb, without bookkeeping columns, with contact details masked.
create function app.audit_row(v public.viewings) returns jsonb
language sql immutable
as $$
  select (to_jsonb(v) - array['slot', 'updated_at', 'version', 'created_at', 'id', 'agency_id'])
         || jsonb_build_object('applicant_email', app.mask_email(v.applicant_email),
                               'applicant_phone', app.mask_phone(v.applicant_phone))
$$;

create function app.audit_viewing() returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_kind   text := nullif(current_setting('app.actor_kind', true), '');
  v_old    jsonb;
  v_new    jsonb;
  v_action text;
  k        text;
begin
  -- Staff act through the API (auth.uid() set). Seed/maintenance scripts are 'system'.
  -- Applicant functions set app.actor_kind = 'applicant' themselves.
  v_kind := coalesce(v_kind, case when auth.uid() is null then 'system' else 'user' end);

  if tg_op = 'INSERT' then
    v_action := 'created';
    v_new := jsonb_strip_nulls(app.audit_row(new));
  else
    -- Keep only the fields that changed.
    v_old := app.audit_row(old);
    v_new := app.audit_row(new);
    for k in select jsonb_object_keys(v_new) loop
      if v_new -> k = v_old -> k then
        v_new := v_new - k;
        v_old := v_old - k;
      end if;
    end loop;
    if v_new = '{}'::jsonb then
      return null; -- nothing worth recording
    end if;

    v_action := case
      when new.status = 'cancelled' and old.status <> 'cancelled' then 'cancelled'
      when new.starts_at <> old.starts_at or new.agent_id <> old.agent_id
           or new.property_id <> old.property_id then 'rescheduled'
      when new.status = 'confirmed' and old.status <> 'confirmed' then 'confirmed'
      else 'updated'
    end;
  end if;

  insert into public.audit_log (agency_id, viewing_id, action, actor_id, actor_kind, old_values, new_values)
  values (new.agency_id, new.id, v_action,
          case when v_kind = 'user' then auth.uid() end,
          v_kind, v_old, v_new);
  return null;
end;
$$;

create trigger viewings_audit
  after insert or update on public.viewings
  for each row execute function app.audit_viewing();

revoke all on function app.mask_email(text) from public;
revoke all on function app.mask_phone(text) from public;
revoke all on function app.audit_row(public.viewings) from public;
revoke all on function app.audit_viewing() from public;
