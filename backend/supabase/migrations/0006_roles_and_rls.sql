-- 0006 · Who am I, and what may I read.
--
-- Role and agency always come from the `profiles` table (never from the JWT payload,
-- which a user could influence). Unknown or inactive users get NULL, and every policy
-- compares against these helpers, so NULL means "see nothing": deny by default.
--
-- App roles still get NO insert/update/delete on any table. All writes will go through
-- SECURITY DEFINER functions that check role and agency first.

-- ── Helpers ─────────────────────────────────────────────────────────────
-- SECURITY DEFINER so they can read profiles without recursing through its own policy.
create function app.my_agency_id() returns uuid
language sql stable security definer
set search_path = public, pg_temp
as $$
  select agency_id from public.profiles where id = auth.uid() and active
$$;

create function app.my_role() returns public.app_role
language sql stable security definer
set search_path = public, pg_temp
as $$
  select role from public.profiles where id = auth.uid() and active
$$;

-- Policies run as the caller, so the caller needs to reach these two helpers (and nothing else in app).
grant usage on schema app to authenticated;
grant execute on function app.my_agency_id() to authenticated;
grant execute on function app.my_role() to authenticated;

-- ── Read access (SELECT only) ───────────────────────────────────────────
grant select on public.agencies, public.profiles, public.working_hours, public.properties,
                public.viewings, public.audit_log, public.app_settings
  to authenticated;
-- anon (not logged in) gets nothing at all; magic_links has no grants and no policies.

-- Agency: only your own.
create policy agencies_read on public.agencies for select to authenticated
using (id = app.my_agency_id());

-- Profiles: staff see colleagues in their agency; a landlord sees only themself.
create policy profiles_read on public.profiles for select to authenticated
using (
  agency_id = app.my_agency_id()
  and (app.my_role() in ('admin', 'agent') or id = auth.uid())
);

-- Working hours: admin sees the agency; an agent sees only their own.
create policy working_hours_read on public.working_hours for select to authenticated
using (
  agency_id = app.my_agency_id()
  and (app.my_role() = 'admin' or (app.my_role() = 'agent' and agent_id = auth.uid()))
);

-- Properties: staff see the agency's list (needed to book); a landlord sees only their own.
create policy properties_read on public.properties for select to authenticated
using (
  agency_id = app.my_agency_id()
  and (
    app.my_role() in ('admin', 'agent')
    or (app.my_role() = 'landlord' and landlord_id = auth.uid())
  )
);

-- Viewings (contain applicant personal data): admin sees the agency; an agent sees only
-- their own diary. Landlords get no table access; they use landlord_viewings() below.
create policy viewings_read on public.viewings for select to authenticated
using (
  agency_id = app.my_agency_id()
  and (app.my_role() = 'admin' or (app.my_role() = 'agent' and agent_id = auth.uid()))
);

-- Audit log: agency admins only.
create policy audit_log_read on public.audit_log for select to authenticated
using (agency_id = app.my_agency_id() and app.my_role() = 'admin');

-- Settings: global constants, readable by any signed-in user.
create policy app_settings_read on public.app_settings for select to authenticated
using (true);

-- ── Landlord view: own properties' viewings, no applicant personal data ──
create function public.landlord_viewings(p_from timestamptz, p_to timestamptz)
returns table (
  id uuid,
  property_id uuid,
  ref_code text,
  address_line1 text,
  starts_at timestamptz,
  ends_at timestamptz,
  status public.viewing_status,
  agent_name text
)
language sql stable security definer
set search_path = public, app, pg_temp
as $$
  select v.id, v.property_id, p.ref_code, p.address_line1, v.starts_at, v.ends_at, v.status,
         split_part(a.full_name, ' ', 1)          -- agent first name only
  from public.viewings v
  join public.properties p on p.id = v.property_id and p.agency_id = v.agency_id
  join public.profiles a on a.id = v.agent_id
  where app.my_role() = 'landlord'
    and p.landlord_id = auth.uid()
    and v.agency_id = app.my_agency_id()
    and v.starts_at >= p_from
    and v.starts_at < p_to
  order by v.starts_at
$$;

revoke all on function public.landlord_viewings(timestamptz, timestamptz) from public, anon;
grant execute on function public.landlord_viewings(timestamptz, timestamptz) to authenticated;
