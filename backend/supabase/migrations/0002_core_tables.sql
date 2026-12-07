-- 0002 · Agencies, profiles, working hours, properties, settings.
-- Every child row carries agency_id. Composite FKs (agency_id, x_id) make it
-- impossible to link rows from two different agencies.

create table public.agencies (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(name) between 2 and 80),
  created_at timestamptz not null default now()
);

-- One profile per login (auth.users). Role and agency live here, not in the JWT.
create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  agency_id  uuid not null references public.agencies (id),
  role       public.app_role not null,
  full_name  text not null check (length(full_name) between 2 and 80),
  email      text not null,
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  unique (agency_id, id)
);

-- Agent working hours in London wall-clock time (DST-safe: converted per date).
-- weekday is ISO: Monday = 1 ... Sunday = 7. One block per agent per day.
create table public.working_hours (
  id          uuid primary key default gen_random_uuid(),
  agency_id   uuid not null,
  agent_id    uuid not null,
  weekday     smallint not null check (weekday between 1 and 7),
  start_local time not null,
  end_local   time not null,
  check (end_local > start_local),
  unique (agent_id, weekday),
  foreign key (agency_id, agent_id) references public.profiles (agency_id, id) on delete cascade
);

create table public.properties (
  id                   uuid primary key default gen_random_uuid(),
  agency_id            uuid not null references public.agencies (id),
  landlord_id          uuid not null,
  ref_code             text not null,
  address_line1        text not null,
  town                 text not null,
  postcode             text not null,
  lat                  numeric(9, 6) not null check (lat between -90 and 90),
  lng                  numeric(9, 6) not null check (lng between -180 and 180),
  -- Optional extra viewing window (London time). Both null = any working hour.
  available_from_local time,
  available_to_local   time,
  active               boolean not null default true,
  created_at           timestamptz not null default now(),
  check ((available_from_local is null) = (available_to_local is null)),
  check (available_to_local is null or available_to_local > available_from_local),
  unique (agency_id, id),
  unique (agency_id, ref_code),
  foreign key (agency_id, landlord_id) references public.profiles (agency_id, id)
);
create index properties_landlord_idx on public.properties (agency_id, landlord_id);

-- Business constants in one place (single row).
create table public.app_settings (
  id                smallint primary key default 1 check (id = 1),
  travel_speed_kmh  numeric not null default 30 check (travel_speed_kmh > 0),
  travel_buffer_min int not null default 5 check (travel_buffer_min >= 0),
  slot_minutes      int not null default 15,
  viewing_minutes   int not null default 30,
  link_ttl_hours    int not null default 72,
  timezone          text not null default 'Europe/London'
);
insert into public.app_settings (id) values (1);
