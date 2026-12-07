-- 0003 · Viewings. The database itself refuses double bookings:
-- two exclusion constraints stop overlapping slots per agent and per property.

create table public.viewings (
  id              uuid primary key default gen_random_uuid(),
  agency_id       uuid not null,
  property_id     uuid not null,
  agent_id        uuid not null,
  starts_at       timestamptz not null,
  ends_at         timestamptz not null,
  slot            tstzrange generated always as (tstzrange(starts_at, ends_at, '[)')) stored,
  status          public.viewing_status not null default 'booked',
  applicant_name  text not null check (length(applicant_name) between 2 and 80),
  applicant_email text not null check (applicant_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  applicant_phone text check (applicant_phone is null or length(applicant_phone) <= 30),
  notes           text check (notes is null or length(notes) <= 500),
  cancel_reason   text check (cancel_reason is null or length(cancel_reason) <= 200),
  created_by      uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  version         int not null default 1,
  -- Viewings start on the 15-minute grid and last exactly 30 minutes.
  constraint starts_on_grid check (extract(epoch from starts_at)::bigint % 900 = 0),
  constraint lasts_30_min check (ends_at = starts_at + interval '30 minutes'),
  foreign key (agency_id, property_id) references public.properties (agency_id, id),
  foreign key (agency_id, agent_id) references public.profiles (agency_id, id),
  unique (agency_id, id)
);

alter table public.viewings add constraint no_agent_overlap
  exclude using gist (agent_id with =, slot with &&) where (status <> 'cancelled');

alter table public.viewings add constraint no_property_overlap
  exclude using gist (property_id with =, slot with &&) where (status <> 'cancelled');

create index viewings_agent_time_idx on public.viewings (agency_id, agent_id, starts_at);
create index viewings_property_time_idx on public.viewings (agency_id, property_id, starts_at);
create index viewings_agency_time_idx on public.viewings (agency_id, starts_at);

-- Keep updated_at and version current on every change.
create function app.touch_viewing() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  new.version := old.version + 1;
  return new;
end;
$$;

create trigger viewings_touch
  before update on public.viewings
  for each row execute function app.touch_viewing();
