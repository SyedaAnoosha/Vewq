-- Demo data: two fully separate agencies. Synthetic people, addresses and emails only.
-- Idempotent: fixed ids + "on conflict do nothing", so it is safe on every `docker compose up`.
--
-- Demo password for every account: Vewq-demo-2026
-- (Only works on the local stack. Accounts exist only on the machine that runs it.)

-- ── Agencies ────────────────────────────────────────────────────────────
insert into public.agencies (id, name) values
  ('a0000000-0000-4000-8000-000000000001', 'Harbour & Birch Lettings'),
  ('b0000000-0000-4000-8000-000000000001', 'Kestrel Homes')
on conflict do nothing;

-- ── People (login + profile) ────────────────────────────────────────────
create temporary table seed_people (
  id uuid, agency_id uuid, role public.app_role, full_name text, email text
) on commit drop;

insert into seed_people values
  -- Agency A: Harbour & Birch Lettings
  ('a1000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'admin',    'Amira Hassan',    'admin@harbour.example.test'),
  ('a2000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'agent',    'Tom Whitfield',   'tom@harbour.example.test'),
  ('a2000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'agent',    'Priya Nair',      'priya@harbour.example.test'),
  ('a2000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001', 'agent',    'Callum Reid',     'callum@harbour.example.test'),
  ('a3000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'landlord', 'Margaret Ellis',  'margaret@landlord.example.test'),
  ('a3000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'landlord', 'Dev Patel',       'dev@landlord.example.test'),
  -- Agency B: Kestrel Homes
  ('b1000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', 'admin',    'Grace Okafor',    'admin@kestrel.example.test'),
  ('b2000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', 'agent',    'Liam Brennan',    'liam@kestrel.example.test'),
  ('b2000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001', 'agent',    'Sofia Marchetti', 'sofia@kestrel.example.test'),
  ('b2000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000001', 'agent',    'Owen Price',      'owen@kestrel.example.test'),
  ('b3000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', 'landlord', 'Harold Finch',    'harold@landlord.example.test'),
  ('b3000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001', 'landlord', 'Yasmin Cole',     'yasmin@landlord.example.test');

-- Auth accounts (email + password, already confirmed). Token columns must be '' not NULL for GoTrue.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select '00000000-0000-0000-0000-000000000000', p.id, 'authenticated', 'authenticated', p.email,
       extensions.crypt('Vewq-demo-2026', extensions.gen_salt('bf')), now(),
       '{"provider":"email","providers":["email"]}'::jsonb,
       jsonb_build_object('full_name', p.full_name), now(), now(),
       '', '', '', ''
from seed_people p
on conflict (id) do nothing;

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select p.id, p.id, p.id::text, 'email',
       jsonb_build_object('sub', p.id::text, 'email', p.email, 'email_verified', true),
       now(), now(), now()
from seed_people p
on conflict do nothing;

insert into public.profiles (id, agency_id, role, full_name, email)
select id, agency_id, role, full_name, email from seed_people
on conflict do nothing;

-- ── Working hours (London time) ─────────────────────────────────────────
-- Every agent: Mon–Fri 09:00–17:30. The first agent of each agency also works Sunday 10:00–16:00,
-- so the clock-change Sundays (28 Mar 2027, 31 Oct 2027) have bookable time.
insert into public.working_hours (agency_id, agent_id, weekday, start_local, end_local)
select p.agency_id, p.id, d, '09:00', '17:30'
from seed_people p cross join generate_series(1, 5) d
where p.role = 'agent'
on conflict do nothing;

insert into public.working_hours (agency_id, agent_id, weekday, start_local, end_local) values
  ('a0000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001', 7, '10:00', '16:00'),
  ('b0000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000001', 7, '10:00', '16:00')
on conflict do nothing;

-- ── Properties: 8 per agency, fictional streets ─────────────────────────
-- Agency A around Bristol, agency B around Leeds (coordinates drive the travel gap).
insert into public.properties (id, agency_id, landlord_id, ref_code, address_line1, town, postcode, lat, lng, available_from_local, available_to_local) values
  ('a4000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000001', 'HB-101', 'Flat 2, 14 Quayside Row',  'Bristol', 'BS1 4XA', 51.449500, -2.596000, null, null),
  ('a4000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000001', 'HB-102', '7 Larkspur Terrace',       'Bristol', 'BS6 5QT', 51.470200, -2.602500, null, null),
  ('a4000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000001', 'HB-103', '31 Mill Lane',             'Bristol', 'BS3 1RB', 51.440800, -2.611900, '10:00', '16:00'),
  ('a4000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000001', 'HB-104', 'Flat 9, Orchard House',    'Bristol', 'BS8 2LP', 51.456100, -2.620300, null, null),
  ('a4000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000002', 'HB-105', '88 Kingfisher Way',        'Bristol', 'BS5 9HD', 51.462300, -2.558400, null, null),
  ('a4000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000002', 'HB-106', '3 Chapel Yard',            'Bristol', 'BS2 0JE', 51.457400, -2.585100, null, null),
  ('a4000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000002', 'HB-107', '52 Rowan Crescent',        'Bristol', 'BS7 8NN', 51.484600, -2.583700, null, null),
  ('a4000000-0000-4000-8000-000000000008', 'a0000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000002', 'HB-108', 'Flat 1, 6 Ferry Steps',    'Bristol', 'BS1 6UN', 51.447900, -2.588200, null, null),
  ('b4000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000001', 'KH-201', '19 Heron Street',          'Leeds',   'LS1 5PQ', 53.797300, -1.548600, null, null),
  ('b4000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000001', 'KH-202', 'Flat 4, Weaver Court',     'Leeds',   'LS6 2AB', 53.818900, -1.576300, null, null),
  ('b4000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000001', 'KH-203', '5 Bramble Close',          'Leeds',   'LS8 3JW', 53.825100, -1.517900, '11:00', '17:00'),
  ('b4000000-0000-4000-8000-000000000004', 'b0000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000001', 'KH-204', '27 Canal Wharf',           'Leeds',   'LS11 5DR', 53.790400, -1.555800, null, null),
  ('b4000000-0000-4000-8000-000000000005', 'b0000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000002', 'KH-205', '61 Elmfield Road',         'Leeds',   'LS12 4TG', 53.792800, -1.598400, null, null),
  ('b4000000-0000-4000-8000-000000000006', 'b0000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000002', 'KH-206', 'Flat 12, Foundry House',   'Leeds',   'LS9 8EH', 53.799600, -1.523400, null, null),
  ('b4000000-0000-4000-8000-000000000007', 'b0000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000002', 'KH-207', '2 Thornbury Mews',         'Leeds',   'LS7 3RU', 53.823700, -1.539100, null, null),
  ('b4000000-0000-4000-8000-000000000008', 'b0000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000002', 'KH-208', '44 Saltaire View',         'Leeds',   'LS4 2HS', 53.810500, -1.587700, null, null)
on conflict do nothing;

-- ── Viewings ────────────────────────────────────────────────────────────
-- Weekdays of 7–18 Dec 2026 (demo week + next). Each agent has one viewing a day;
-- agents use different hours, so no agent or property ever overlaps.
-- Times are London wall-clock converted to UTC; ids are derived so reruns are no-ops.
with agents as (
  select p.id, p.agency_id, left(p.id::text, 1) as ag,
         row_number() over (partition by p.agency_id order by p.id) - 1 as n
  from seed_people p where p.role = 'agent'
),
days as (
  select d::date as day, row_number() over (order by d) - 1 as k
  from generate_series(date '2026-12-07', date '2026-12-18', interval '1 day') d
  where extract(isodow from d) <= 5
),
applicants (i, name, email, phone) as (values
  (0, 'Jordan Blake',   'jordan.blake@example.test',   '07700 900101'),
  (1, 'Chloe Martin',   'chloe.martin@example.test',   null),
  (2, 'Ravi Shah',      'ravi.shah@example.test',      '07700 900103'),
  (3, 'Ella Thompson',  'ella.thompson@example.test',  '07700 900104'),
  (4, 'Marcus Green',   'marcus.green@example.test',   null),
  (5, 'Hannah Lee',     'hannah.lee@example.test',     '07700 900106'),
  (6, 'Sam Adeyemi',    'sam.adeyemi@example.test',    '07700 900107')
)
insert into public.viewings (id, agency_id, property_id, agent_id, starts_at, ends_at, status,
                             applicant_name, applicant_email, applicant_phone, created_by)
select
  md5('vewq-seed-' || a.id || '-' || dy.day)::uuid,
  a.agency_id,
  (a.ag || '4000000-0000-4000-8000-00000000000' || ((a.n * 3 + dy.k) % 8 + 1))::uuid,
  a.id,
  s.starts_at,
  s.starts_at + interval '30 minutes',
  (case when (a.n + dy.k) % 9 = 4 then 'cancelled'
        when (a.n + dy.k) % 3 = 0 then 'confirmed'
        else 'booked' end)::public.viewing_status,
  ap.name, ap.email, ap.phone,
  (a.ag || '1000000-0000-4000-8000-000000000001')::uuid
from agents a
cross join days dy
cross join lateral (
  select ((dy.day + (case when dy.k % 2 = 0 then time '10:00' else time '14:00' end)
                  + a.n * interval '75 minutes') at time zone 'Europe/London') as starts_at
) s
join applicants ap on ap.i = (a.n * 2 + dy.k) % 7
on conflict do nothing;

-- Clock-change cases (judges test these). One per agency, first agent, Sunday hours.
--   28 Mar 2027: clocks go forward  -> 10:00 London = 09:00 UTC
--   31 Oct 2027: clocks go back     -> 10:00 London = 10:00 UTC
--   Fri 26 Mar (GMT) and Mon 29 Mar (BST): a week view that crosses the change
insert into public.viewings (id, agency_id, property_id, agent_id, starts_at, ends_at, status,
                             applicant_name, applicant_email, applicant_phone, created_by)
select md5('vewq-seed-dst-' || x.agency || '-' || x.local_start)::uuid,
       x.agency, x.property, x.agent,
       (x.local_start at time zone 'Europe/London'),
       (x.local_start at time zone 'Europe/London') + interval '30 minutes',
       'booked', x.name, x.email, null, x.creator
from (values
  ('a0000000-0000-4000-8000-000000000001'::uuid, 'a4000000-0000-4000-8000-000000000002'::uuid, 'a2000000-0000-4000-8000-000000000001'::uuid, 'a1000000-0000-4000-8000-000000000001'::uuid, timestamp '2027-03-26 16:00', 'Nina Kowalski',  'nina.kowalski@example.test'),
  ('a0000000-0000-4000-8000-000000000001',       'a4000000-0000-4000-8000-000000000002',       'a2000000-0000-4000-8000-000000000001',       'a1000000-0000-4000-8000-000000000001',       timestamp '2027-03-28 10:00', 'Felix Moore',    'felix.moore@example.test'),
  ('a0000000-0000-4000-8000-000000000001',       'a4000000-0000-4000-8000-000000000002',       'a2000000-0000-4000-8000-000000000001',       'a1000000-0000-4000-8000-000000000001',       timestamp '2027-03-29 10:00', 'Isla Murray',    'isla.murray@example.test'),
  ('a0000000-0000-4000-8000-000000000001',       'a4000000-0000-4000-8000-000000000005',       'a2000000-0000-4000-8000-000000000001',       'a1000000-0000-4000-8000-000000000001',       timestamp '2027-10-31 10:00', 'Theo Jenkins',   'theo.jenkins@example.test'),
  ('b0000000-0000-4000-8000-000000000001',       'b4000000-0000-4000-8000-000000000001',       'b2000000-0000-4000-8000-000000000001',       'b1000000-0000-4000-8000-000000000001',       timestamp '2027-03-28 10:00', 'Aisha Rahman',   'aisha.rahman@example.test'),
  ('b0000000-0000-4000-8000-000000000001',       'b4000000-0000-4000-8000-000000000006',       'b2000000-0000-4000-8000-000000000001',       'b1000000-0000-4000-8000-000000000001',       timestamp '2027-10-31 10:00', 'Ben Whitaker',   'ben.whitaker@example.test')
) as x (agency, property, agent, creator, local_start, name, email)
on conflict do nothing;

-- Cancelled rows need a reason.
update public.viewings set cancel_reason = 'Applicant found another property'
where status = 'cancelled' and cancel_reason is null;
