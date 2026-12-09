-- 0014 · Travel time: urban average speed plus a fixed door-to-door buffer, to the minute.
--
--   minutes = ceil( haversine_km / 28 km/h * 60  +  8 )
--
-- 28 km/h is a realistic UK town average including traffic lights. The 8 minutes cover
-- parking, walking to the door and a little contingency. Rounding up to the whole minute
-- (not to 5 as in 0007) keeps the number honest and easy to check by hand:
--   0 km -> 8 min, 6 km -> 21 min, 12.4 km -> 35 min.
-- Speed and buffer stay settings in app_settings, so an agency can tune them.
-- Every booking (check_slot) and every suggestion use this one function.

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
