# Vewq

**A viewing scheduler for estate agencies.** Many agencies share one app. Each one books property viewings for its own agents, and none can ever see another's data.

Built solo for Propily Build Week 2026, Full Stack track (The Viewing Scheduler).

```sh
docker compose up        # then open http://localhost:3000
```

Vewq makes five promises, and the database keeps every one of them, not the screen:

- **No agency sees another agency's data.** Postgres Row Level Security filters every read.
- **No slot is booked twice.** 20 booking requests at the same moment give exactly 1 booking.
- **Each role does only what it may.** Admins run the agency, agents run their own diary, landlords only read their own properties.
- **Applicants need no account.** An emailed link lets them confirm, move or cancel one viewing, and nothing else.
- **UK time is always right,** including the two days a year the clocks change.

## Contents

1. [Quick start](#quick-start)
2. [Demo logins](#demo-logins)
3. [Features](#features)
4. [How it fits together](#how-it-fits-together)
5. [Try to break it](#try-to-break-it)
6. [Security in detail](#security-in-detail)
7. [Tests](#tests)
8. [Project layout](#project-layout)
9. [Local development](#local-development)
10. [What broke and why](#what-broke-and-why)

## Quick start

**You need:** Docker Desktop. Nothing else: no `.env` file, no cloud account, no extra command.

```sh
git clone <this repo>
cd <repo folder>
docker compose up
```

Wait until the `web` service is healthy, then open:

| URL                              | What                                           |
| -------------------------------- | ---------------------------------------------- |
| http://localhost:3000            | Vewq web app (sign in here)                    |
| http://localhost:3000/api/health | Health check, returns `{"ok":true,"db":true}`  |
| http://localhost:8025            | Mailpit, the dev mailbox (all emails land here)|
| http://localhost:8000            | Supabase API gateway (auth, REST, realtime)    |

Postgres listens on `127.0.0.1:54322` for local tools and the DB tests.

On first start a `secrets` service generates random keys into a Docker volume. **No secret is stored in this repo.** To start again from scratch:

```sh
docker compose down -v && docker compose up
```

That wipes the database and the keys; the next start makes new ones and reloads the demo data.

## Demo logins

Password for every account: **`Vewq-demo-2026`**

These are synthetic accounts that exist only on your local stack. All names, emails and phone numbers are made up (`example.test`).

| Agency                   | Role     | Email                                                                                                                                               |
| ------------------------ | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Harbour & Birch Lettings | Admin    | `admin@harbour.example.test`                                                                                                                        |
| Harbour & Birch Lettings | Agent    | `tom@harbour.example.test`, `priya@harbour.example.test`, `callum@harbour.example.test`, `megan@harbour.example.test`, `arjun@harbour.example.test` |
| Harbour & Birch Lettings | Landlord | `margaret@landlord.example.test`, `sara@landlord.example.test`, `peter@landlord.example.test`, `fiona@landlord.example.test`                        |
| Kestrel Homes            | Admin    | `admin@kestrel.example.test`                                                                                                                        |
| Kestrel Homes            | Agent    | `liam@kestrel.example.test`, `sofia@kestrel.example.test`, `owen@kestrel.example.test`, `zara@kestrel.example.test`, `daniel@kestrel.example.test`  |
| Kestrel Homes            | Landlord | `harold@landlord.example.test`, `yasmin@landlord.example.test`, `rosa@landlord.example.test`, `imran@landlord.example.test`                         |

**What the demo data holds.** Two agencies, each with 1 admin, 5 agents, 4 landlords, 12 properties and about 45 viewings. Most fall on weekdays 7–18 Dec 2026. A few sit on the UK clock-change days, 28 Mar and 31 Oct 2027, so you can check those too (try `/calendar?view=day&date=2027-03-28`).

**Applicant emails.** Book a viewing, then open Mailpit at http://localhost:8025 to find the applicant's magic link.

## Features

Each of the eight parts of the brief, and where to find it:

| #   | Brief                          | In Vewq                                                                                                                                                                                         | Where                                    |
| --- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| 1   | Three roles                    | Admin sees the whole agency. Agent sees their own diary. Landlord sees their own properties and those viewings, read-only, with no applicant details.                                             | everywhere; `/properties` for landlords  |
| 2   | Agencies fully separated       | Row Level Security on every table. The app never filters by agency itself.                                                                                                                       | database                                 |
| 3   | Calendar, live                 | Day and week view, with create, move and cancel. A change in one window shows in another within about a second, with no refresh. Admins can filter by agent.                                     | `/calendar`, `/viewings/new`, `/viewings/[id]` |
| 4   | Smart suggestions              | Pick a property and a day; get the best 3 agent and time options. Each respects working hours, the 30-minute viewing and travel time, and shows a short reason.                                   | "Find best times" on the booking form    |
| 5   | Zero double bookings           | Bookings lock and re-check inside one database transaction. Tested with 20 requests at once, 10 rounds.                                                                                          | database                                 |
| 6   | Applicant magic link           | Confirm, move or cancel with no account. The link expires and works for one viewing only.                                                                                                        | `/v/[token]` (link arrives in Mailpit)   |
| 7   | Audit log                      | Who changed what and when, old and new values. Filter by action, agent and date.                                                                                                                 | `/audit` (admins), and each viewing page |
| 8   | One command to run             | `docker compose up` starts everything, with demo data for two agencies.                                                                                                                          | `docker-compose.yml`                     |

Also included:

- **Agents overview** for admins: each agent's working hours and next 14 days. A name opens that agent's week. (`/agents`)
- **Phone layout:** an agenda list and large touch targets, usable at 360 px wide.
- **Clear error messages:** for example "This agent already has a viewing at that time. Pick another time." rather than a raw error code.

## How it fits together

**Stack:** Next.js 16 (App Router, TypeScript) in front. Supabase, self-hosted inside Docker, behind it: Postgres, GoTrue for auth, PostgREST for the API and Realtime for live updates.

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

### Life of a Viewing

```mermaid
flowchart LR
  A["Applicant asks<br/>to see a flat"] --> B["Agent or admin<br/>picks a time<br/>(or clicks 'Find best times')"]
  B --> C{"Is the slot free,<br/>in working hours,<br/>with time to travel?"}
  C -- "No" --> D["❌ Clear message:<br/>pick another time"]
  D --> B
  C -- "Yes" --> E["✅ Viewing booked"]
  E --> F["Every open calendar<br/>updates at once"]
  E --> G["Applicant gets<br/>an email link"]
  G --> H["Confirm · Move · Cancel<br/>(no password)"]
  H --> F
  E --> I["Change saved<br/>in the history log"]
  H --> I
```

### Who sees what

```mermaid
flowchart LR
  subgraph A["Agency A"]
    AA["Admin<br/>sees and books<br/>for whole agency"]
    AG["Agent<br/>sees and books<br/>own diary only"]
    AL["Landlord<br/>reads own properties<br/>(no changes)"]
  end
  subgraph B["Agency B"]
    BA["Admin"]
    BG["Agent"]
    BL["Landlord"]
  end
  A x--x|"Never see each other"| B
```

**The one idea behind the design: the database is the security boundary.** RLS guards every read, three functions handle every write, and a trigger writes every audit row. The UI only hides buttons for convenience.

1. **Sign-in.** The login form posts to a Next.js server action, which signs in through GoTrue. The session lives in a cookie. `proxy.ts` refreshes it on every request and sends signed-out users to `/login`.
2. **Reading.** Server components call PostgREST **with the user's own JWT**. Postgres reads the user's role and agency from `profiles` and applies RLS. A row from another agency is never returned, whatever the request asks for.
3. **Writing.** Forms call server actions, which call one of three database functions: `book_viewing`, `reschedule_viewing` or `cancel_viewing`. No app role can write to a table directly.
4. **Audit.** A trigger on `viewings` writes one `audit_log` row per change. Only admins can read it, and nobody can edit it.
5. **Live diary.** The browser subscribes to `viewings` through Supabase Realtime, which checks the same RLS policies before it sends a change. On a change the page fetches itself again from the server. If the websocket drops, the page refreshes every 10 s instead.
6. **Suggestions.** `suggest_slots(property, date)` tries every 15-minute start in each agent's working hours. Each candidate runs through the same `check_slot` rules as a real booking. Every candidate that passes gets a score you can check by hand:

   ```
   score = 100
         - 3   × hours after 09:00
         - 1.5 × travel minutes (before + after)
         - 4   × agent's viewings that day
         + 8   if the previous viewing is under 15 min away
   ```

   It returns the best 3: one per agent first, never two at the same time. Each comes with a reason, such as "10 min from HB-104 · light day (1 booked) · morning". If fewer than 3 fit, it says "Only N times fit". **Book this** sends the choice to `book_viewing`, which checks it again under its locks.

7. **Magic links.** See [Security in detail](#magic-links).
8. **Time.** See [Security in detail](#uk-time-and-clock-changes).

## Try to break it

The brief lists the attacks the judges will try. Here is each one, what stops it, and the test that proves it.

| Attack                                                         | What stops it                                                                                                                                                                                  | Proof                                                                                    |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| **Data peek:** Agency B's id in the URL, or a direct API call   | RLS returns 0 rows, so the page shows "Page not found". Functions treat another agency's ids as `NOT_FOUND`, not "forbidden", so they never confirm a record exists.                           | `backend/tests/isolation.test.ts`, `sh backend/scripts/attack.sh`                        |
| **Double click:** many bookings on one slot at once             | Locks on the agent, then the property, and every rule re-checked inside one transaction. Two exclusion constraints back it up.                                                                | `backend/tests/concurrency.test.ts`: 20 requests, exactly 1 wins, 10 rounds in a row      |
| **Clock change:** a viewing on the day UK clocks move           | Stored as UTC; every conversion uses `Europe/London`. Times that do not exist are refused. A viewing is always 30 real minutes.                                                               | `backend/tests/dst.test.ts`, `frontend/tests/unit/time.test.ts`, `frontend/tests/e2e/dst.spec.ts` |
| **Stolen link:** an old, edited or reused magic link            | Only the SHA-256 hash is stored. The link expires, dies when the viewing changes and works for one viewing only. Every bad link gets the same "link no longer valid" page.                       | `backend/tests/magic-link.test.ts`, `frontend/tests/e2e/applicant.spec.ts`                |
| **Wrong role:** a landlord moves a viewing, an agent opens a colleague's diary | Role comes from `profiles`, never from the browser. Functions refuse it; RLS hides colleagues' viewings, so their URLs give 404.                                             | `backend/tests/roles.test.ts`, `frontend/tests/e2e/auth-and-roles.spec.ts`               |
| **Small screen:** an agent on a phone                           | Agenda layout at 360 px, controls at least 44 px, no sideways scroll. axe checks WCAG 2.2 AA.                                                                                                  | every e2e test also runs at 360 × 740; `frontend/tests/e2e/a11y.spec.ts`                  |

To attack the running stack yourself, from outside the UI, with real tokens:

```sh
sh backend/scripts/attack.sh            # prints PASS for every attack that failed
sh backend/scripts/demo-isolation.sh    # agency A asks for agency B's property by id: 0 rows
```

## Security in detail

### Who sees what

Enforced by Postgres Row Level Security:

|                       | Admin        | Agent          | Landlord                                                                              |
| --------------------- | ------------ | -------------- | ------------------------------------------------------------------------------------- |
| Viewings              | whole agency | own diary only | own properties' viewings only, through `landlord_viewings()`, with no applicant details |
| Properties            | agency       | agency         | own only                                                                              |
| Audit log             | agency       | no             | no                                                                                    |
| Another agency's data | never        | never          | never                                                                                 |

No role writes to a table directly. Every write goes through the booking functions below.

### Booking safety

Viewings are written only by `book_viewing`, `reschedule_viewing` and `cancel_viewing` (`backend/supabase/migrations/0008_booking_functions.sql`). Each one:

1. reads the caller's role and agency from `profiles` (admins book any agent, agents only themselves, landlords never);
2. treats anything from another agency as not found;
3. takes transaction-level advisory locks, agent first, then property, so two bookings for the same agent or property run one after the other (the fixed order avoids deadlocks);
4. re-checks every rule under that lock: 15-minute grid, not in the past, agent and property hours in UK time, no overlap, and enough travel time from the previous viewing and to the next one;
5. returns `{ok: true, id}` or `{ok: false, code}`, for example `SLOT_TAKEN_AGENT` or `TRAVEL_GAP`. The UI turns each code into a plain message.

**Travel time** is the straight-line (haversine) distance at 28 km/h, plus 8 minutes to park and walk to the door, rounded up to the minute.

**Why locks and not only a constraint?** An exclusion constraint can stop two viewings overlapping. It cannot check the travel gap, which depends on the viewings either side. So the rules run under a lock, and the constraints stay as a backstop for anything that skips the functions.

### Magic links

- On booking, the server makes 32 random bytes, emails the link to the applicant and stores only the SHA-256 hash.
- Applicant pages look the hash up with a server-only key, then call `applicant_*` functions that can touch only that one viewing.
- A link expires after 72 hours or at the viewing start, whichever comes first. It dies when the viewing is moved or cancelled.
- Every bad link (edited, expired, used up, malformed) gets the same "link no longer valid" page, so an attacker learns nothing.
- Applicant actions are rate limited.

### UK time and clock changes

- The database stores `timestamptz` (UTC).
- Every conversion to and from UK time uses the `Europe/London` zone: `at time zone` in SQL, `Intl` in `frontend/lib/time.ts`. A browser set to New York still sees UK times.
- 01:30 on the spring-forward day does not exist, so the form refuses it with a clear message.
- 01:30 on the autumn day happens twice; Vewq takes the first one (BST).
- A viewing is always 30 real minutes long, even across a clock change.

### Secrets and headers

- The `secrets` service creates the JWT secret, API keys and DB password on first start, inside the `secrets` Docker volume. Services read them at runtime. Nothing secret is in git, and nothing is baked into the build.
- The browser gets only the public anon key. Every request still runs as the signed-in user, under RLS. The service key is server-only (`import "server-only"`).
- Security headers include a Content Security Policy and `Referrer-Policy: same-origin`, so magic-link tokens never leak to other sites. The session cookie is `SameSite=Lax`, so other sites cannot post forms with it.

## Tests

Start the stack first (`docker compose up`). The tests need Node 24.

```sh
cd backend  && npm install && npm run test:db      # isolation, roles, booking rules, audit, 20-request race ×10
cd frontend && npm install && npm run test:unit    # UK time, clock change, error messages, links
cd frontend && npx playwright install chromium && npm run test:e2e   # browser flows, desktop and 360 px phone
```

CI (`.github/workflows/ci.yml`) runs all three on every push, against the same `docker compose up` stack.

### Tests the brief asks for

| Required test                                           | File                                                                                                         |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Agency A cannot read Agency B's records (DB)            | `backend/tests/isolation.test.ts`                                                                            |
| Cross-agency requests rejected (API and functions)      | `backend/tests/isolation.test.ts`, `backend/tests/booking.test.ts` ("another agency's admin gets NOT_FOUND") |
| Cross-agency viewing page returns 404 (browser)         | `frontend/tests/e2e/calendar.spec.ts` (Kestrel admin opens a Harbour viewing URL)                            |
| Double booking: only one succeeds                       | `backend/tests/booking.test.ts` (agent, property and travel clashes)                                         |
| 20 concurrent requests: exactly 1 succeeds, 19 rejected | `backend/tests/concurrency.test.ts` (run 10 times in a row)                                                  |
| Agent cannot open another agent's diary                 | `backend/tests/roles.test.ts`, `frontend/tests/e2e/calendar.spec.ts`                                         |
| Landlord cannot change viewings                         | `backend/tests/roles.test.ts`, `backend/tests/booking.test.ts`                                               |
| Expired magic link rejected                             | `backend/tests/magic-link.test.ts`                                                                           |
| Edited magic link rejected                              | `backend/tests/magic-link.test.ts`, `frontend/tests/e2e/applicant.spec.ts`                                   |
| UK clock change: times stay correct                     | `frontend/tests/unit/time.test.ts`, `backend/tests/dst.test.ts` (book on 28 Mar and 31 Oct 2027)             |
| Real-time: second window updates without refresh        | `frontend/tests/e2e/realtime.spec.ts`                                                                        |
| Mobile: usable at 360 px                                | every e2e test also runs in the `phone` project (360 × 740); `frontend/tests/e2e/a11y.spec.ts`               |

### Extra checks

| Check                                                                              | File                                                                               |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Realtime never sends another agency's or another agent's rows                      | `backend/tests/realtime.test.ts`                                                   |
| Suggestion score and reason match the formula                                      | `backend/tests/suggestions.test.ts`                                                |
| Seed: two agencies, right counts, no cross-agency links, only made-up contacts     | `backend/tests/seed.test.ts`                                                       |
| Cross-agency and colleague URLs give 404; `/agents` is admin-only                  | `frontend/tests/e2e/auth-and-roles.spec.ts`                                        |
| Landlord gets no booking form, no move page, no action buttons                     | `frontend/tests/e2e/auth-and-roles.spec.ts`                                        |
| Clock-change days show UK time in a browser set to New York                        | `frontend/tests/e2e/dst.spec.ts`                                                   |
| Security headers, cookie flags, stored XSS, no server secret in the browser bundle | `frontend/tests/e2e/security.spec.ts`                                              |
| Booking with the keyboard alone; no sideways scroll on a phone                     | `frontend/tests/e2e/a11y.spec.ts`                                                  |
| Magic-link tokens and the applicant rate limit                                     | `frontend/tests/unit/links-and-limits.test.ts`                                     |
| Empty states; diary filter by agent; audit filter by action                        | `frontend/tests/e2e/calendar.spec.ts`, `frontend/tests/e2e/auth-and-roles.spec.ts` |

## Project layout

```
.
├── docker-compose.yml        # the whole stack: secrets, db, migrate, auth, rest, realtime, gateway, mailpit, web
├── frontend/                 # Next.js app
│   ├── app/                  #   pages and server actions
│   │   ├── (staff)/          #     calendar, viewings, agents, audit, properties
│   │   ├── login/            #     sign-in
│   │   └── v/[token]/        #     applicant magic-link pages
│   ├── components/           #   shared UI
│   ├── lib/                  #   auth, Supabase clients, UK time (time.ts)
│   ├── proxy.ts              #   session refresh and sign-in redirect
│   └── tests/                #   unit (Vitest) and e2e (Playwright)
├── backend/                  # Supabase side
│   ├── supabase/migrations/  #   schema, RLS, booking functions, audit trigger, suggestions, magic links
│   ├── supabase/seed/        #   demo data for two agencies
│   ├── docker/               #   gateway and DB init config
│   ├── scripts/              #   gen-secrets, migrate, attack, demo-isolation, backup
│   └── tests/                #   database tests (Vitest)
└── .github/workflows/ci.yml  # runs every test suite on each push
```

**Migrations, in order:** `0001` extensions and types · `0002` core tables · `0003` viewings · `0004` links and audit tables · `0005` lockdown (no direct writes) · `0006` roles and RLS · `0007` booking rules · `0008` booking functions · `0009` audit trigger · `0010` suggestions · `0011` magic links · `0012` realtime · `0013` suggestion scoring · `0014` travel time.

## Local development

**Run the web app outside Docker** (fast reload), with the rest of the stack in Docker:

```sh
docker compose up -d db migrate auth rest realtime gateway mailpit
docker compose run --rm -T secrets node /gen-secrets.mjs /secrets --frontend-env > frontend/.env.local
cd frontend
npm install
npm run dev
```

`frontend/.env.local` is git-ignored. It holds keys for your local stack only.

**Back up the database:** `sh backend/scripts/backup.sh` writes a gzipped dump of the app's schemas to `backups/` (git-ignored). The restore command is in the script.

## What broke and why

**Secrets nearly went into a public repo.** The first compose file held the JWT secret, API keys and DB password. Moving them to a `.env` file would break "one command, nothing else". _Fix:_ a `secrets` service generates random keys into a Docker volume on first start, and every service reads them at runtime. PostgREST reads them from files (`@file`), and the browser key is read at runtime rather than baked into the build. We scan for secrets before every commit.

**The race test was right but too slow on a fresh stack.** Warm, each round of 20 took 40–300 ms with exactly 1 winner. Straight after `down -v` it hit the 20 s timeout. Freshly seeded tables had no planner statistics, and 20 slow plans in a row under the lock added up. _Fix:_ run `analyze` after the seed. _Lesson:_ test from the state the judges start in.

**A security header broke our own forms.** `Referrer-Policy: no-referrer` (meant to keep magic-link tokens out of the Referer header) made Chromium send `Origin: null`, and Next.js rejected those Server Actions. _Fix:_ `same-origin`. Other sites still get no Referer.

**Realtime looked dead on a cold stack.** Changes only start to flow a few seconds after "subscribed". _Fix:_ the isolation test sends warm-up changes first, then checks that no other agency's or agent's rows ever arrive.

**Our own rules clashed with the clock-change demo.** A 90-day booking limit blocked the 2027 clock-change days, and a seed `UPDATE` would have written fake audit rows on every start. _Fix:_ the booking horizon is now a setting (366 days), and the seed writes each viewing once.

**Smaller ones.** A copied Supabase role script half-built the database, so we now always test from an empty volume. Tabs left open across a rebuild failed on stale action ids, so **Try again** now reloads the page. Some test failures were the tests' fault (one even deleted the seeded demo viewings); we fixed a test only after proving the app was right.

**Known limits.**

- The applicant rate limit lives in memory. Fine for one web container, not for several.
- Travel is straight-line at 28 km/h + 8 min, not real roads.
- The Content Security Policy allows inline scripts, which Next.js needs.

**With more time:** road travel times cached per property pair; a home base per agent, so the first viewing of the day counts travel; the rate limit in Postgres; a nonce-based CSP; holding a slot while the applicant's details are typed.
