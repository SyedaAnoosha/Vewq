-- 0004 · Applicant magic links and the audit log (tables only; the audit trigger comes later).

-- Only the SHA-256 hash of a link token is stored. The raw token exists only in the email.
create table public.magic_links (
  id           uuid primary key default gen_random_uuid(),
  agency_id    uuid not null,
  viewing_id   uuid not null references public.viewings (id) on delete cascade,
  token_hash   bytea not null unique,
  expires_at   timestamptz not null,
  revoked_at   timestamptz,
  last_used_at timestamptz,
  created_at   timestamptz not null default now()
);
create index magic_links_active_idx on public.magic_links (viewing_id) where revoked_at is null;

-- History survives even if a viewing is removed, so no FK cascade on viewing_id.
create table public.audit_log (
  id         bigint generated always as identity primary key,
  agency_id  uuid not null,
  viewing_id uuid not null,
  action     text not null check (action in ('created', 'rescheduled', 'confirmed', 'cancelled')),
  actor_id   uuid,
  actor_kind text not null check (actor_kind in ('user', 'applicant', 'system')),
  old_values jsonb,
  new_values jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_agency_time_idx on public.audit_log (agency_id, created_at desc);
create index audit_log_viewing_idx on public.audit_log (viewing_id, created_at);
