-- 0013 · Smart suggestions, scored, each with a short human reason.
--
-- Same safety as 0010: every candidate must pass app.check_slot(), the exact check a real
-- booking runs (working hours, property hours, overlaps, travel from the previous viewing
-- and to the next one). Only the ORDER changes: candidates are scored, not just sorted.
--
--   score = 100
--         - 3   per hour after 09:00 (UK time)          prefer earlier in the day
--         - 1.5 per minute of travel before and after   prefer short trips
--         - 4   per viewing the agent already has that day   share the work
--         + 8   if the previous viewing is under 15 min away  cluster the day
--
-- Returns the best 3, never two at the same start. First pass: one per agent (variety).
-- If there are fewer than 3 agents, a second pass allows the same agent again, an hour apart.

drop function if exists public.suggest_slots(uuid, date, uuid);

create function public.suggest_slots(
  p_property uuid,
  p_date     date,
  p_agent    uuid default null
) returns table (
  agent_id       uuid,
  agent_name     text,
  starts_at      timestamptz,
  travel_minutes int,   -- total travel before + after (kept for older callers)
  travel_before  int,   -- minutes from the previous viewing that day (null = none)
  travel_after   int,   -- minutes to the next viewing that day (null = none)
  day_load       int,   -- the agent's other viewings that day
  score          numeric,
  reason         text
)
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  v_uid    uuid := auth.uid();
  v_role   public.app_role := app.my_role();
  v_agency uuid := app.my_agency_id();
  v_tz     text := (select timezone from public.app_settings where id = 1);
  v_len    interval := make_interval(mins => (select viewing_minutes from public.app_settings where id = 1));
  pr       public.properties;
  c        record;
  picked   int := 0;
  taken_agents uuid[] := '{}';
  taken_starts timestamptz[] := '{}';
  i        int;
  clash    boolean;
  pass     int;
begin
  if v_role is null or v_agency is null or v_role = 'landlord' or p_date is null then
    return;
  end if;
  if v_role = 'agent' then
    if p_agent is not null and p_agent <> v_uid then
      return;
    end if;
    p_agent := v_uid;
  end if;

  select * into pr from public.properties
  where id = p_property and agency_id = v_agency and active;
  if not found then
    return;
  end if;

  for pass in 1 .. 2 loop
  exit when picked = 3;
  for c in
    with ag as (
      select p.id, p.full_name,
             greatest(w.start_local, coalesce(pr.available_from_local, w.start_local)) as win_from,
             least(w.end_local, coalesce(pr.available_to_local, w.end_local)) as win_to
      from public.profiles p
      join public.working_hours w on w.agent_id = p.id and w.weekday = extract(isodow from p_date)
      where p.agency_id = v_agency and p.role = 'agent' and p.active
        and (p_agent is null or p.id = p_agent)
    ),
    slots as (
      select ag.id, ag.full_name, (t.local at time zone v_tz) as s, t.local
      from ag
      cross join lateral generate_series(p_date + ag.win_from, p_date + ag.win_to - v_len,
                                         interval '15 minutes') as t(local)
    ),
    ok as (
      select sl.id, sl.full_name, sl.s, sl.local
      from slots sl
      where (sl.s at time zone v_tz) = sl.local       -- skip times that do not exist (clocks forward)
        and sl.s >= now()
        and app.check_slot(sl.id, p_property, sl.s) is null
    ),
    facts as (
      select ok.id, ok.full_name, ok.s, ok.local,
             prev.ref_code as prev_ref,
             case when prev.id is null then null
                  when prev.property_id = pr.id then 0
                  else app.travel_minutes(prev.lat, prev.lng, pr.lat, pr.lng) end as t_before,
             case when nxt.id is null then null
                  when nxt.property_id = pr.id then 0
                  else app.travel_minutes(pr.lat, pr.lng, nxt.lat, nxt.lng) end as t_after,
             (select count(*)::int from public.viewings v
              where v.agent_id = ok.id and v.status <> 'cancelled'
                and (v.starts_at at time zone v_tz)::date = p_date) as load
      from ok
      left join lateral (
        select v.id, v.property_id, pp.lat, pp.lng, pp.ref_code
        from public.viewings v join public.properties pp on pp.id = v.property_id
        where v.agent_id = ok.id and v.status <> 'cancelled'
          and v.ends_at <= ok.s and (v.ends_at at time zone v_tz)::date = p_date
        order by v.ends_at desc limit 1
      ) prev on true
      left join lateral (
        select v.id, v.property_id, pp.lat, pp.lng
        from public.viewings v join public.properties pp on pp.id = v.property_id
        where v.agent_id = ok.id and v.status <> 'cancelled'
          and v.starts_at >= ok.s + v_len and (v.starts_at at time zone v_tz)::date = p_date
        order by v.starts_at asc limit 1
      ) nxt on true
    ),
    scored as (
      select f.*,
             round(100
               - 3 * greatest(0, extract(epoch from f.local::time - time '09:00') / 3600)
               - 1.5 * (coalesce(f.t_before, 0) + coalesce(f.t_after, 0))
               - 4 * f.load
               + case when f.t_before is not null and f.t_before < 15 then 8 else 0 end, 1) as sc
      from facts f
    )
    select * from scored
    order by sc desc, s, full_name
  loop
    clash := false;
    for i in 1 .. coalesce(array_length(taken_agents, 1), 0) loop
      if taken_starts[i] = c.s
         or (taken_agents[i] = c.id
             and (pass = 1 or abs(extract(epoch from c.s - taken_starts[i])) < 3600)) then
        clash := true;
      end if;
    end loop;
    continue when clash;

    agent_id       := c.id;
    agent_name     := c.full_name;
    starts_at      := c.s;
    travel_before  := c.t_before;
    travel_after   := c.t_after;
    travel_minutes := coalesce(c.t_before, 0) + coalesce(c.t_after, 0);
    day_load       := c.load;
    score          := c.sc;
    reason := concat_ws(' · ',
      case
        when c.t_before = 0 then 'already at this property before'
        when c.t_before is not null then c.t_before || ' min from ' || c.prev_ref
        when c.load = 0 then 'free day'
        else 'nothing booked before it'
      end,
      case
        when c.load = 0 then null
        when c.load <= 2 then 'light day (' || c.load || ' booked)'
        else 'busy day (' || c.load || ' booked)'
      end,
      case when c.t_after is not null and c.t_after > 0 then c.t_after || ' min to the next one' end,
      case when c.local::time < time '12:00' then 'morning' end
    );
    return next;

    taken_agents := taken_agents || c.id;
    taken_starts := taken_starts || c.s;
    picked := picked + 1;
    exit when picked = 3;
  end loop;
  end loop;
end;
$$;

revoke all on function public.suggest_slots(uuid, date, uuid) from public, anon;
grant execute on function public.suggest_slots(uuid, date, uuid) to authenticated;
