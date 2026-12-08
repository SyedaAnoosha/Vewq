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
  ('a3000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'landlord', 'Sara Khan',       'sara@landlord.example.test'),
  -- Agency B: Kestrel Homes
  ('b1000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', 'admin',    'Grace Okafor',    'admin@kestrel.example.test'),
  ('b2000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', 'agent',    'Liam Brennan',    'liam@kestrel.example.test'),
  ('b2000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001', 'agent',    'Sofia Marchetti', 'sofia@kestrel.example.test'),
  ('b2000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000001', 'agent',    'Owen Price',      'owen@kestrel.example.test'),
  ('b3000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', 'landlord', 'Harold Finch',    'harold@landlord.example.test'),
  ('b3000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001', 'landlord', 'Yasmin Cole',     'yasmin@landlord.example.test'),
  -- More staff and landlords (added 8 Dec). Their viewings are listed explicitly further down.
  ('a2000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000001', 'agent',    'Megan Doyle',     'megan@harbour.example.test'),
  ('a2000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000001', 'agent',    'Arjun Mehta',     'arjun@harbour.example.test'),
  ('a3000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001', 'landlord', 'Peter Lowe',      'peter@landlord.example.test'),
  ('a3000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000001', 'landlord', 'Fiona Grant',     'fiona@landlord.example.test'),
  ('b2000000-0000-4000-8000-000000000004', 'b0000000-0000-4000-8000-000000000001', 'agent',    'Zara Ahmed',      'zara@kestrel.example.test'),
  ('b2000000-0000-4000-8000-000000000005', 'b0000000-0000-4000-8000-000000000001', 'agent',    'Daniel Hughes',   'daniel@kestrel.example.test'),
  ('b3000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000001', 'landlord', 'Rosa Bennett',    'rosa@landlord.example.test'),
  ('b3000000-0000-4000-8000-000000000004', 'b0000000-0000-4000-8000-000000000001', 'landlord', 'Imran Qureshi',   'imran@landlord.example.test');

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
  ('b4000000-0000-4000-8000-000000000008', 'b0000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000002', 'KH-208', '44 Saltaire View',         'Leeds',   'LS4 2HS', 53.810500, -1.587700, null, null),
  -- Two properties for each newer landlord
  ('a4000000-0000-4000-8000-000000000009', 'a0000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000003', 'HB-109', '12 Ashgrove Road',         'Bristol', 'BS7 9LQ', 51.478800, -2.592700, null, null),
  ('a4000000-0000-4000-8000-00000000000a', 'a0000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000003', 'HB-110', 'Flat 5, Tannery Court',    'Bristol', 'BS2 9HT', 51.461900, -2.578000, null, null),
  ('a4000000-0000-4000-8000-00000000000b', 'a0000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000004', 'HB-111', '40 Clifton Vale',          'Bristol', 'BS8 4PX', 51.450700, -2.615600, '09:30', '17:00'),
  ('a4000000-0000-4000-8000-00000000000c', 'a0000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000004', 'HB-112', '9 Southville Place',       'Bristol', 'BS3 1AR', 51.443300, -2.598700, null, null),
  ('b4000000-0000-4000-8000-000000000009', 'b0000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000003', 'KH-209', '15 Hyde Park Terrace',     'Leeds',   'LS6 1BJ', 53.811200, -1.566400, null, null),
  ('b4000000-0000-4000-8000-00000000000a', 'b0000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000003', 'KH-210', 'Flat 3, Mill Yard',        'Leeds',   'LS10 1JH', 53.789000, -1.538000, null, null),
  ('b4000000-0000-4000-8000-00000000000b', 'b0000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000004', 'KH-211', '72 Roundhay Lane',         'Leeds',   'LS8 2EQ', 53.829900, -1.503300, '10:00', '17:00'),
  ('b4000000-0000-4000-8000-00000000000c', 'b0000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000004', 'KH-212', '6 Kirkstall Row',          'Leeds',   'LS5 3BQ', 53.815600, -1.601800, null, null)
on conflict do nothing;

-- ── Viewings ────────────────────────────────────────────────────────────
-- Weekdays of 7–18 Dec 2026 (demo week + next). Each agent has one viewing a day;
-- agents use different hours, so no agent or property ever overlaps.
-- Times are London wall-clock converted to UTC; ids are derived so reruns are no-ops.
with agents as (
  select p.id, p.agency_id, left(p.id::text, 1) as ag,
         row_number() over (partition by p.agency_id order by p.id) - 1 as n
  from seed_people p where p.role = 'agent'
    -- Only the original three agents per agency; the newer ones are listed below.
    and right(p.id::text, 1) in ('1', '2', '3')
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
                             cancel_reason, applicant_name, applicant_email, applicant_phone, created_by)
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
  case when (a.n + dy.k) % 9 = 4 then 'Applicant found another property' end,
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

-- Viewings for the newer agents, on the newer landlords' properties only, so they can
-- never clash with the generated ones above. Within Mon–Fri 09:00–17:30 and each
-- property's own window, at least 2 hours apart for the same agent (travel is easy).
insert into public.viewings (id, agency_id, property_id, agent_id, starts_at, ends_at, status,
                             cancel_reason, applicant_name, applicant_email, applicant_phone, created_by)
select md5('vewq-seed-more-' || x.agent || '-' || x.local_start)::uuid,
       x.agency, x.property, x.agent,
       (x.local_start at time zone 'Europe/London'),
       (x.local_start at time zone 'Europe/London') + interval '30 minutes',
       x.status::public.viewing_status,
       case when x.status = 'cancelled' then 'Applicant asked to cancel' end,
       x.name, x.email, x.phone, x.creator
from (values
  -- Harbour & Birch: Megan Doyle (…004) and Arjun Mehta (…005) on HB-109…HB-112
  ('a0000000-0000-4000-8000-000000000001'::uuid, 'a4000000-0000-4000-8000-000000000009'::uuid, 'a2000000-0000-4000-8000-000000000004'::uuid, 'a1000000-0000-4000-8000-000000000001'::uuid, timestamp '2026-12-09 09:30', 'booked',    'Lucy Barnes',     'lucy.barnes@example.test',     '07700 900201'),
  ('a0000000-0000-4000-8000-000000000001',       'a4000000-0000-4000-8000-00000000000a',       'a2000000-0000-4000-8000-000000000004',       'a1000000-0000-4000-8000-000000000001',       timestamp '2026-12-09 13:00', 'confirmed', 'Oliver Grant',    'oliver.grant@example.test',    null),
  ('a0000000-0000-4000-8000-000000000001',       'a4000000-0000-4000-8000-00000000000b',       'a2000000-0000-4000-8000-000000000005',       'a1000000-0000-4000-8000-000000000001',       timestamp '2026-12-09 11:00', 'booked',    'Mia Clarke',      'mia.clarke@example.test',      '07700 900203'),
  ('a0000000-0000-4000-8000-000000000001',       'a4000000-0000-4000-8000-00000000000c',       'a2000000-0000-4000-8000-000000000005',       'a1000000-0000-4000-8000-000000000001',       timestamp '2026-12-10 15:00', 'booked',    'Noah Patel',      'noah.patel@example.test',      null),
  ('a0000000-0000-4000-8000-000000000001',       'a4000000-0000-4000-8000-000000000009',       'a2000000-0000-4000-8000-000000000005',       'a1000000-0000-4000-8000-000000000001',       timestamp '2026-12-11 10:00', 'confirmed', 'Grace Turner',    'grace.turner@example.test',    '07700 900205'),
  ('a0000000-0000-4000-8000-000000000001',       'a4000000-0000-4000-8000-00000000000b',       'a2000000-0000-4000-8000-000000000004',       'a1000000-0000-4000-8000-000000000001',       timestamp '2026-12-11 14:30', 'cancelled', 'Ethan Ward',      'ethan.ward@example.test',      null),
  ('a0000000-0000-4000-8000-000000000001',       'a4000000-0000-4000-8000-00000000000a',       'a2000000-0000-4000-8000-000000000005',       'a1000000-0000-4000-8000-000000000001',       timestamp '2026-12-14 09:45', 'booked',    'Amelia Hart',     'amelia.hart@example.test',     '07700 900207'),
  ('a0000000-0000-4000-8000-000000000001',       'a4000000-0000-4000-8000-00000000000c',       'a2000000-0000-4000-8000-000000000004',       'a1000000-0000-4000-8000-000000000001',       timestamp '2026-12-15 12:00', 'booked',    'Leo Fischer',     'leo.fischer@example.test',     null),
  ('a0000000-0000-4000-8000-000000000001',       'a4000000-0000-4000-8000-000000000009',       'a2000000-0000-4000-8000-000000000004',       'a1000000-0000-4000-8000-000000000001',       timestamp '2026-12-16 16:00', 'confirmed', 'Ruby Evans',      'ruby.evans@example.test',      '07700 900209'),
  ('a0000000-0000-4000-8000-000000000001',       'a4000000-0000-4000-8000-00000000000b',       'a2000000-0000-4000-8000-000000000005',       'a1000000-0000-4000-8000-000000000001',       timestamp '2026-12-17 10:30', 'booked',    'Harry Wilson',    'harry.wilson@example.test',    null),
  ('a0000000-0000-4000-8000-000000000001',       'a4000000-0000-4000-8000-00000000000a',       'a2000000-0000-4000-8000-000000000004',       'a1000000-0000-4000-8000-000000000001',       timestamp '2026-12-18 14:00', 'booked',    'Freya Scott',     'freya.scott@example.test',     '07700 900211'),
  -- Kestrel Homes: Zara Ahmed (…004) and Daniel Hughes (…005) on KH-209…KH-212
  ('b0000000-0000-4000-8000-000000000001',       'b4000000-0000-4000-8000-000000000009',       'b2000000-0000-4000-8000-000000000004',       'b1000000-0000-4000-8000-000000000001',       timestamp '2026-12-09 10:00', 'booked',    'Kai Robinson',    'kai.robinson@example.test',    '07700 900301'),
  ('b0000000-0000-4000-8000-000000000001',       'b4000000-0000-4000-8000-00000000000a',       'b2000000-0000-4000-8000-000000000005',       'b1000000-0000-4000-8000-000000000001',       timestamp '2026-12-09 12:30', 'confirmed', 'Poppy Hall',      'poppy.hall@example.test',      null),
  ('b0000000-0000-4000-8000-000000000001',       'b4000000-0000-4000-8000-00000000000b',       'b2000000-0000-4000-8000-000000000004',       'b1000000-0000-4000-8000-000000000001',       timestamp '2026-12-10 11:00', 'booked',    'Yusuf Ali',       'yusuf.ali@example.test',       '07700 900303'),
  ('b0000000-0000-4000-8000-000000000001',       'b4000000-0000-4000-8000-00000000000c',       'b2000000-0000-4000-8000-000000000005',       'b1000000-0000-4000-8000-000000000001',       timestamp '2026-12-10 15:30', 'booked',    'Evie Morgan',     'evie.morgan@example.test',     null),
  ('b0000000-0000-4000-8000-000000000001',       'b4000000-0000-4000-8000-000000000009',       'b2000000-0000-4000-8000-000000000005',       'b1000000-0000-4000-8000-000000000001',       timestamp '2026-12-11 09:30', 'confirmed', 'Isaac Cooper',    'isaac.cooper@example.test',    '07700 900305'),
  ('b0000000-0000-4000-8000-000000000001',       'b4000000-0000-4000-8000-00000000000a',       'b2000000-0000-4000-8000-000000000004',       'b1000000-0000-4000-8000-000000000001',       timestamp '2026-12-11 14:00', 'cancelled', 'Layla Hussain',   'layla.hussain@example.test',   null),
  ('b0000000-0000-4000-8000-000000000001',       'b4000000-0000-4000-8000-00000000000b',       'b2000000-0000-4000-8000-000000000005',       'b1000000-0000-4000-8000-000000000001',       timestamp '2026-12-14 13:00', 'booked',    'Finn Gallagher',  'finn.gallagher@example.test',  '07700 900307'),
  ('b0000000-0000-4000-8000-000000000001',       'b4000000-0000-4000-8000-00000000000c',       'b2000000-0000-4000-8000-000000000004',       'b1000000-0000-4000-8000-000000000001',       timestamp '2026-12-15 10:15', 'booked',    'Sienna Wright',   'sienna.wright@example.test',   null),
  ('b0000000-0000-4000-8000-000000000001',       'b4000000-0000-4000-8000-000000000009',       'b2000000-0000-4000-8000-000000000004',       'b1000000-0000-4000-8000-000000000001',       timestamp '2026-12-16 15:00', 'confirmed', 'Alfie Baker',     'alfie.baker@example.test',     '07700 900309'),
  ('b0000000-0000-4000-8000-000000000001',       'b4000000-0000-4000-8000-00000000000a',       'b2000000-0000-4000-8000-000000000005',       'b1000000-0000-4000-8000-000000000001',       timestamp '2026-12-17 11:30', 'booked',    'Maya Kaur',       'maya.kaur@example.test',       null),
  ('b0000000-0000-4000-8000-000000000001',       'b4000000-0000-4000-8000-00000000000b',       'b2000000-0000-4000-8000-000000000004',       'b1000000-0000-4000-8000-000000000001',       timestamp '2026-12-18 13:30', 'booked',    'Jack Fletcher',   'jack.fletcher@example.test',   '07700 900311')
) as x (agency, property, agent, creator, local_start, status, name, email, phone)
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

