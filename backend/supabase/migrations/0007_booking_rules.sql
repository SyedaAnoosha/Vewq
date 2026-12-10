-- Internal booking rules; only the SECURITY DEFINER booking functions call them.

-- A year ahead, so next year's clock-change days can be booked.
alter table public.app_settings
  add column booking_horizon_days int not null default 366 check (booking_horizon_days > 0);

-- ── Travel time ─────────────────────────────────────────────────────────
-- Haversine distance at travel speed plus buffer, rounded up to 5 minutes.
create function app.travel_minutes(lat1 numeric, lng1 numeric, lat2 numeric, lng2 numeric)
returns int
language sql stable
set search_path = public, pg_temp
as $$
  with d as (
    select 2 * 6371 * asin(sqrt(
             power(sin(radians((lat2 - lat1)::float8) / 2), 2)
             + cos(radians(lat1::float8)) * cos(radians(lat2::float8))
               * power(sin(radians((lng2 - lng1)::float8) / 2), 2)
           )) as km
  )
  select (ceil((d.km / s.travel_speed_kmh * 60 + s.travel_buffer_min) / 5) * 5)::int
  from d, public.app_settings s
$$;

-- ── Slot check ──────────────────────────────────────────────────────────
-- NULL if the slot is fine, else an error code. VOLATILE to see rows after locking.
create function app.check_slot(
  p_agent    uuid,
  p_property uuid,
  p_start    timestamptz,
  p_ignore   uuid default null
) returns text
language plpgsql volatile
set search_path = public, pg_temp
as $$
declare
  s           public.app_settings;
  v_end       timestamptz;
  v_local     timestamp;
  v_local_end timestamp;
  wh          public.working_hours;
  pr          public.properties;
  prev        record;
  nxt         record;
begin
  select * into s from public.app_settings where id = 1;

  if p_start is null or p_agent is null or p_property is null then
    return 'INVALID_INPUT';
  end if;
  -- London is whole hours from UTC, so the UTC 15-minute grid matches.
  if extract(epoch from p_start)::bigint % (s.slot_minutes * 60) <> 0 then
    return 'INVALID_INPUT';
  end if;
  if p_start < now() then
    return 'IN_PAST';
  end if;
  if p_start > now() + make_interval(days => s.booking_horizon_days) then
    return 'INVALID_INPUT';
  end if;

  v_end       := p_start + make_interval(mins => s.viewing_minutes);
  v_local     := p_start at time zone s.timezone;
  v_local_end := v_end at time zone s.timezone;

  -- Agent working hours for that London weekday. A slot may not run past midnight.
  select * into wh from public.working_hours
  where agent_id = p_agent and weekday = extract(isodow from v_local);
  if not found
     or v_local_end::date <> v_local::date
     or v_local::time < wh.start_local
     or v_local_end::time > wh.end_local then
    return 'OUTSIDE_HOURS';
  end if;

  -- Property's own viewing window, if it has one.
  select * into pr from public.properties where id = p_property;
  if pr.available_from_local is not null
     and (v_local::time < pr.available_from_local or v_local_end::time > pr.available_to_local) then
    return 'PROPERTY_UNAVAILABLE';
  end if;

  -- Overlaps. Uses the same range type as the exclusion constraints.
  if exists (select 1 from public.viewings
             where agent_id = p_agent and status <> 'cancelled' and id is distinct from p_ignore
               and slot && tstzrange(p_start, v_end, '[)')) then
    return 'SLOT_TAKEN_AGENT';
  end if;
  if exists (select 1 from public.viewings
             where property_id = p_property and status <> 'cancelled' and id is distinct from p_ignore
               and slot && tstzrange(p_start, v_end, '[)')) then
    return 'SLOT_TAKEN_PROPERTY';
  end if;

  -- Travel gap to the agent's previous viewing (same property needs no travel).
  select v.ends_at, v.property_id, p.lat, p.lng into prev
  from public.viewings v join public.properties p on p.id = v.property_id
  where v.agent_id = p_agent and v.status <> 'cancelled' and v.id is distinct from p_ignore
    and v.ends_at <= p_start
  order by v.ends_at desc limit 1;
  if found and prev.property_id <> p_property
     and prev.ends_at + make_interval(mins => app.travel_minutes(prev.lat, prev.lng, pr.lat, pr.lng)) > p_start then
    return 'TRAVEL_GAP';
  end if;

  -- ...and to the agent's next viewing.
  select v.starts_at, v.property_id, p.lat, p.lng into nxt
  from public.viewings v join public.properties p on p.id = v.property_id
  where v.agent_id = p_agent and v.status <> 'cancelled' and v.id is distinct from p_ignore
    and v.starts_at >= v_end
  order by v.starts_at asc limit 1;
  if found and nxt.property_id <> p_property
     and v_end + make_interval(mins => app.travel_minutes(pr.lat, pr.lng, nxt.lat, nxt.lng)) > nxt.starts_at then
    return 'TRAVEL_GAP';
  end if;

  return null;
end;
$$;

-- New functions are executable by PUBLIC by default; lock these down.
revoke all on function app.travel_minutes(numeric, numeric, numeric, numeric) from public;
revoke all on function app.check_slot(uuid, uuid, timestamptz, uuid) from public;
