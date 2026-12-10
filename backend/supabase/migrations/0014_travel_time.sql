-- Travel time: 28 km/h town average plus 8 min buffer, rounded up to the minute.

alter table public.app_settings alter column travel_speed_kmh  set default 28;
alter table public.app_settings alter column travel_buffer_min set default 8;
update public.app_settings set travel_speed_kmh = 28, travel_buffer_min = 8 where id = 1;

create or replace function app.travel_minutes(lat1 numeric, lng1 numeric, lat2 numeric, lng2 numeric)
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
  select ceil(d.km / s.travel_speed_kmh::float8 * 60 + s.travel_buffer_min)::int
  from d, public.app_settings s
  where s.id = 1
$$;

revoke all on function app.travel_minutes(numeric, numeric, numeric, numeric) from public;
