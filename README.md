# Vewq

Viewing scheduler for estate agencies. Built for Propily Build Week (Full Stack track).

Several agencies share one app. Each agency books property viewings for its agents. Vewq makes sure that:

- **no agency ever sees another agency's data.** The database enforces this with Row Level Security, not the UI;
- **no slot is booked twice.** Bookings are atomic in the database: 20 requests at the same moment give exactly 1 booking;
- **each role does only what it may.** Admins manage the whole agency, agents manage their own diary, landlords only read their own properties;
- **applicants manage their viewing from an emailed link.** They can confirm, move or cancel with no account and no password;
- **UK time is always right,** including the days the clocks change.

## Features

| Feature                                                                                                    | Where                                   |
| ---------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Day and week diary with live updates (no refresh needed)                                                   | `/calendar`                             |
| Book, move and cancel viewings, with clear error messages                                                  | `/viewings/new`, `/viewings/[id]`       |
| Smart suggestions: best 3 agent + time options for a property and day, with travel time between properties | "Find best times" on the booking form   |
| Applicant magic link: confirm, move or cancel without an account                                           | `/v/[token]` (email arrives in Mailpit) |
| Audit log: who changed what and when, old and new values                                                   | `/audit` (admins) and the viewing page  |
| Landlord view: own properties and their viewings, read-only, no applicant details                          | `/properties`, `/properties/[id]`       |
| Phone layout: agenda list, large touch targets                                                             | any page at 360 px wide                 |

## Run it

Needs Docker Desktop only. No `.env` file, no cloud account, no other command.

```sh
docker compose up
```

The first start generates random local secrets inside a Docker volume. Nothing secret is stored in this repo.

| URL                              | What                                         |
| -------------------------------- | -------------------------------------------- |
| http://localhost:3000            | Vewq web app                                 |
| http://localhost:3000/api/health | Health check (`{"ok":true,"db":true}`)       |
| http://localhost:8000            | Supabase API gateway (auth, REST, realtime)  |
| http://localhost:8025            | Mailpit dev mailbox (every email lands here) |

Postgres listens on `127.0.0.1:54322` for local tools and DB tests.

## Demo data and logins

Every start loads two separate agencies, each with 1 admin, 5 agents, 4 landlords, 12 properties and about 45 viewings (7–18 Dec 2026, plus clock-change days in March and October 2027).

Password for every demo account: `Vewq-demo-2026` (synthetic accounts that exist only on your local stack).

| Agency                   | Role     | Email                                                                                                                                               |
| ------------------------ | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Harbour & Birch Lettings | Admin    | `admin@harbour.example.test`                                                                                                                        |
| Harbour & Birch Lettings | Agent    | `tom@harbour.example.test`, `priya@harbour.example.test`, `callum@harbour.example.test`, `megan@harbour.example.test`, `arjun@harbour.example.test` |
| Harbour & Birch Lettings | Landlord | `margaret@landlord.example.test`, `sara@landlord.example.test`, `peter@landlord.example.test`, `fiona@landlord.example.test`                        |
| Kestrel Homes            | Admin    | `admin@kestrel.example.test`                                                                                                                        |
| Kestrel Homes            | Agent    | `liam@kestrel.example.test`, `sofia@kestrel.example.test`, `owen@kestrel.example.test`, `zara@kestrel.example.test`, `daniel@kestrel.example.test`  |
| Kestrel Homes            | Landlord | `harold@landlord.example.test`, `yasmin@landlord.example.test`, `rosa@landlord.example.test`, `imran@landlord.example.test`                         |

## Architecture

```mermaid
flowchart LR
  B["Browser<br/>(staff, landlord, applicant)"]
  subgraph compose["docker compose up"]
    W["web · Next.js :3000<br/>pages + server actions"]
    G["gateway · Caddy :8000"]
    A["auth · GoTrue"]
    R["rest · PostgREST"]
    RT["realtime"]
    DB[("db · Postgres<br/>RLS + booking functions<br/>+ audit trigger")]
    M["mailpit :8025"]
    S["secrets<br/>(generated keys)"]
    MG["migrate<br/>(SQL + seed)"]
  end
  B -- "HTTP pages, forms" --> W
  B -- "live diary (websocket)" --> G
  W -- "user's JWT" --> G
  W -- "magic-link email (SMTP)" --> M
  G --> A & R & RT
  A & R & RT --> DB
  MG --> DB
  S -. keys .-> W & A & R & RT & DB
```

### How the parts fit together

1. **Sign-in.** The login form posts to a Next.js server action, which signs in through GoTrue. The session lives in a cookie (the browser realtime client reads it too). `proxy.ts` refreshes it on every request and sends signed-out users to `/login`.
2. **Reading data.** Server components call PostgREST _with the user's own JWT_. Postgres reads the user's role and agency from `profiles` and applies Row Level Security. A row from another agency is never returned, whatever the request asks for. The app never filters by agency itself.
3. **Writing data.** Forms call server actions, which call one of three database functions: `book_viewing`, `reschedule_viewing` or `cancel_viewing`. Each one checks permission, locks, validates and writes in a single transaction (see _Booking safety_). No app role can write to a table directly.
4. **Audit.** A trigger on `viewings` writes one `audit_log` row for every change: who, when, old and new values. Only admins can read it, and nobody can edit it.
5. **Live diary.** The browser subscribes to `viewings` through Supabase Realtime. Realtime checks the same RLS policies before it sends a change. On any change the page fetches itself again from the server, so a second window updates within about a second. If the websocket drops, the page refreshes every 10 s instead.
6. **Suggestions.** `suggest_slots(property, date)` tries every 15-minute start in each agent's working hours. Each candidate goes through the same `check_slot` rules as a real booking (hours, overlaps, travel gap). It returns the best 3: earliest first, then least travel, then the least busy agent. "Book this" sends the choice to `book_viewing`, which checks it again under its locks.
7. **Magic links.** On booking, the server creates 32 random bytes, emails the link to the applicant (Mailpit locally) and stores only the SHA-256 hash. Applicant pages look up the hash with a server-only key and call `applicant_*` functions that can touch only that one viewing. A link expires after 72 h or at the viewing start, whichever is first. It dies when the viewing is moved or cancelled. Every bad link (edited, expired, used up, malformed) gets the same "link no longer valid" page.
8. **Time.** The database stores `timestamptz` (UTC). Every conversion to and from UK time uses the `Europe/London` zone, in SQL (`at time zone`) and in `lib/time.ts` (`Intl`). Times that do not exist (01:30 on the spring-forward day) are refused with a clear message. A viewing is always 30 real minutes long, even across a clock change.

## Layout

```
frontend/   Next.js app: pages, server actions, proxy.ts (session), lib/ (auth, Supabase client, UK time)
backend/    Supabase: SQL migrations, demo seed, DB tests, gateway + DB init config, scripts
docker-compose.yml   Runs both: secrets, db, migrate, auth, rest, realtime, gateway, mailpit, web
```

## Access control

The database decides who sees what (Postgres Row Level Security), not the UI:

|                     | Admin        | Agent          | Landlord                                                                                    |
| ------------------- | ------------ | -------------- | ------------------------------------------------------------------------------------------- |
| Viewings            | whole agency | own diary only | none directly; own properties' viewings via `landlord_viewings()` without applicant details |
| Properties          | agency       | agency         | own only                                                                                    |
| Audit log           | agency       | no             | no                                                                                          |
| Other agency's data | never        | never          | never                                                                                       |

Role and agency come from the `profiles` table, never from the browser. No app role can insert, update or delete any table directly.

## Booking safety

Viewings are only written by three database functions: `book_viewing`, `reschedule_viewing` and `cancel_viewing`. Each one:

1. reads the caller's role and agency from `profiles` (admins book any agent, agents only themselves, landlords never);
2. treats anything from another agency as not found;
3. takes a lock on the agent, then the property, so two bookings for the same agent or property run one after the other;
4. re-checks every rule under that lock: 15-minute grid, not in the past, agent working hours and property hours in UK time, no overlap, and travel time between properties (straight-line distance at 30 km/h + 5 min, rounded up to 5 min);
5. returns `{ok: true, id}` or `{ok: false, code}` (e.g. `SLOT_TAKEN_AGENT`, `TRAVEL_GAP`).

Two exclusion constraints in the table still refuse any overlap that skips the functions. Every change writes an audit row (who, when, old and new values, applicant email and phone masked).

The race test sends 20 booking requests for one slot at the same moment, 10 times in a row: every run gives exactly 1 booking and 19 `SLOT_TAKEN_AGENT`.

## Tests

With the stack running (`docker compose up`):

```sh
cd backend  && npm install && npm run test:db     # isolation, roles, booking rules, audit, 20-request race x10
cd frontend && npm install && npm run test:unit   # UK time / clock change, error messages
cd frontend && npx playwright install chromium && npm run test:e2e   # browser flows, desktop and 360 px phone
```

Where each required test lives:

| Required test                                           | File                                                                                                         |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Agency A cannot read Agency B's records (DB)            | `backend/tests/isolation.test.ts`                                                                            |
| Cross-agency requests rejected (API / functions)        | `backend/tests/isolation.test.ts`, `backend/tests/booking.test.ts` ("another agency's admin gets NOT_FOUND") |
| Cross-agency viewing page returns 404 (browser)         | `frontend/tests/e2e/calendar.spec.ts` (TEST-003: Kestrel admin opens a Harbour viewing URL)                  |
| Double booking: only one succeeds                       | `backend/tests/booking.test.ts` (agent, property and travel clashes)                                         |
| 20 concurrent requests: exactly 1 succeeds, 19 rejected | `backend/tests/concurrency.test.ts` (run 10 times in a row)                                                  |
| Agent cannot access another agent's diary               | `backend/tests/roles.test.ts`, `frontend/tests/e2e/calendar.spec.ts` (TEST-003)                              |
| Landlord cannot modify viewings                         | `backend/tests/roles.test.ts`, `backend/tests/booking.test.ts`                                               |
| Expired magic link rejected                             | `backend/tests/magic-link.test.ts`                                                                           |
| Edited magic link rejected                              | `backend/tests/magic-link.test.ts`, `frontend/tests/e2e/applicant.spec.ts`                                   |
| UK clock change: times stay correct                     | `frontend/tests/unit/time.test.ts` and `backend/tests/dst.test.ts` (book on 28 Mar and 31 Oct 2027: hours, 30 real minutes, suggestions) |
| Real-time: second window updates without refresh        | `frontend/tests/e2e/realtime.spec.ts`                                                                        |
| Mobile: usable at 360 px                                | every e2e test also runs in the `phone` project (360 × 740); `frontend/tests/e2e/a11y.spec.ts` runs axe (WCAG 2.2 AA) at both sizes |

CI (`.github/workflows/ci.yml`) runs all of these on every push, against the same `docker compose up` stack.

## Frontend dev without Docker for the web app

```sh
docker compose up -d db migrate auth rest realtime gateway mailpit
docker compose run --rm -T secrets node /gen-secrets.mjs /secrets --frontend-env > frontend/.env.local
cd frontend
npm install
npm run dev
```

## Secrets

The `secrets` service creates the JWT secret, API keys and DB password on first start and stores them in the `secrets` Docker volume. Other services read them from there at runtime. `docker compose down -v` deletes them together with the database; the next `docker compose up` makes new ones.

## What broke and why

**1. The database came up half-built, then sign-in crashed in a loop.** We copied Supabase's self-host role script. It sets passwords for roles of services we don't run, so it failed part-way through. Postgres runs its first-time setup only once, so every restart kept the broken database. _Fix:_ trimmed the script to the two roles we use and wiped the volume. _Lesson:_ always test from an empty volume.

**2. Secrets nearly went into a public repo.** To make `docker compose up` work with no setup, the first compose file held the JWT secret, API keys and DB password. Moving them to `.env` broke the rule that judges run one command and nothing else. _Fix:_ a `secrets` service generates random keys into a Docker volume on first start, and every service reads them at runtime. That broke two more things. PostgREST has no shell to load them, so it now reads them from files with its `@file` syntax. Next.js copies `NEXT_PUBLIC_*` values into the build, so the browser key is now read at runtime instead. The editor also saved the old file back over the fix once, so we now scan for secrets before every commit.

**3. Two of our own rules clashed with the clock-change demo.** Bookings were limited to 90 days ahead, but the clock-change days (28 Mar and 31 Oct 2027) are further away than that. The seed also set cancel reasons with a second `UPDATE`, which the new audit trigger would have logged as fake edits on every start. _Fix:_ the booking horizon is now a setting (default 366 days), and the seed writes each viewing in one `INSERT`. A clean start gives 66 viewings and 66 `created` audit rows, nothing else.

**4. Test failures that were the tests' fault.** Next.js adds its own hidden `role="alert"` element, a hidden label inside `<summary>` intercepted a click, and one test query gave the same SQL parameter two types. _Fix:_ we corrected the tests, not the app, and only after confirming the app was right.

**Known limits.** The applicant rate limit is held in memory, which is fine for one web container but not for several. Travel time uses straight-line distance (30 km/h + 5 min), not real roads. The security policy allows inline scripts, because Next.js needs them unless every page renders per request.
