-- 0010 · Suggestions: the best 3 (agent, start time) pairs for a property on a day.
--
-- Every candidate passes the same app.check_slot used by booking (hours, property
-- window, overlaps, travel gap). Read-only and lock-free: book_viewing re-checks under
-- its locks, so a suggestion that went stale in the meantime is simply refused.
--
-- Ranking (BR-007): earliest start, then least travel (before + after), then the agent
-- with fewest viewings that day, then name. Never two picks at the same start, and at
-- most one pick per agent per 60 minutes, so the three options are really different.

create function public.suggest_slots(
  p_property uuid,
  p_date     date,
  p_agent    uuid default null
) returns table (agent_id uuid, agent_name text, starts_at timestamptz, travel_minutes int)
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
begin
  if v_role is null or v_agency is null or v_role = 'landlord' or p_date is null then
    return;
  end if;
  -- Agents only get suggestions for their own diary.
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
      cross join lateral generate_series(p_date + ag.win_from, p_date + ag.win_to - v_len, interval '15 minutes') as t(local)
    ),
    ok as (
      select sl.id, sl.full_name, sl.s
      from slots sl
      -- Skip wall-clock times that do not exist (clocks going forward).
      where (sl.s at time zone v_tz) = sl.local
        and sl.s >= now()
        and app.check_slot(sl.id, p_property, sl.s) is null
    )
    select ok.id, ok.full_name, ok.s,
           coalesce((select app.travel_minutes(pp.lat, pp.lng, pr.lat, pr.lng)
                     from public.viewings v join public.properties pp on pp.id = v.property_id
                     where v.agent_id = ok.id and v.status <> 'cancelled' and v.property_id <> pr.id
                       and v.ends_at <= ok.s and (v.ends_at at time zone v_tz)::date = p_date
                     order by v.ends_at desc limit 1), 0)
         + coalesce((select app.travel_minutes(pr.lat, pr.lng, pp.lat, pp.lng)
                     from public.viewings v join public.properties pp on pp.id = v.property_id
                     where v.agent_id = ok.id and v.status <> 'cancelled' and v.property_id <> pr.id
                       and v.starts_at >= ok.s + v_len and (v.starts_at at time zone v_tz)::date = p_date
                     order by v.starts_at asc limit 1), 0) as travel,
           (select count(*) from public.viewings v
            where v.agent_id = ok.id and v.status <> 'cancelled'
              and (v.starts_at at time zone v_tz)::date = p_date) as load
    from ok
    order by ok.s, travel, load, ok.full_name
  loop
    clash := false;
    for i in 1 .. coalesce(array_length(taken_agents, 1), 0) loop
      -- One property hosts one viewing at a time, so never offer the same start twice;
      -- and the same agent only once per hour.
      if taken_starts[i] = c.s
         or (taken_agents[i] = c.id and abs(extract(epoch from c.s - taken_starts[i])) < 3600) then
        clash := true;
      end if;
    end loop;
    continue when clash;

    agent_id := c.id;
    agent_name := c.full_name;
    starts_at := c.s;
    travel_minutes := c.travel;
    return next;

    taken_agents := taken_agents || c.id;
    taken_starts := taken_starts || c.s;
    picked := picked + 1;
    exit when picked = 3;
  end loop;
end;
$$;

revoke all on function public.suggest_slots(uuid, date, uuid) from public, anon;
grant execute on function public.suggest_slots(uuid, date, uuid) to authenticated;
