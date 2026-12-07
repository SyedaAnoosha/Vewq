# Vewq

Viewing scheduler for estate agencies. Built for Propily Build Week (Full Stack track).

> Work in progress. Full README (architecture diagram, demo logins, test commands) comes later in the week.

## Run it

Needs Docker Desktop only. No `.env` file, no cloud account, no other command.

```sh
docker compose up
```

The first start generates random local secrets inside a Docker volume. Nothing secret is stored in this repo.

| URL | What |
|---|---|
| http://localhost:3000 | Vewq web app |
| http://localhost:3000/api/health | Health check (`{"ok":true,"db":true}`) |
| http://localhost:8000 | Supabase API gateway (auth, REST, realtime) |
| http://localhost:8025 | Mailpit dev mailbox (every email lands here) |

Postgres listens on `127.0.0.1:54322` for local tools and DB tests.

## Demo data and logins

Every start loads two separate agencies with agents, landlords, 8 properties each and about 30 viewings each (7–18 Dec 2026, plus clock-change days in March and October 2027).

Password for every demo account: `Vewq-demo-2026` (synthetic accounts that exist only on your local stack).

| Agency | Role | Email |
|---|---|---|
| Harbour & Birch Lettings | Admin | admin@harbour.example.test |
| Harbour & Birch Lettings | Agent | tom@harbour.example.test, priya@harbour.example.test, callum@harbour.example.test |
| Harbour & Birch Lettings | Landlord | margaret@landlord.example.test, dev@landlord.example.test |
| Kestrel Homes | Admin | admin@kestrel.example.test |
| Kestrel Homes | Agent | liam@kestrel.example.test, sofia@kestrel.example.test, owen@kestrel.example.test |
| Kestrel Homes | Landlord | harold@landlord.example.test, yasmin@landlord.example.test |

## Layout

```
frontend/   Next.js app: pages, server actions, proxy.ts (session), lib/ (auth, Supabase client, UK time)
backend/    Supabase: SQL migrations, demo seed, DB tests, gateway + DB init config, scripts
docker-compose.yml   Runs both: secrets, db, migrate, auth, rest, realtime, gateway, mailpit, web
```

## Access control

The database decides who sees what (Postgres Row Level Security), not the UI:

| | Admin | Agent | Landlord |
|---|---|---|---|
| Viewings | whole agency | own diary only | none directly; own properties' viewings via `landlord_viewings()` without applicant details |
| Properties | agency | agency | own only |
| Audit log | agency | no | no |
| Other agency's data | never | never | never |

Role and agency come from the `profiles` table, never from the browser. No app role can insert, update or delete any table directly.

## Tests

With the stack running (`docker compose up`):

```sh
cd backend  && npm install && npm run test:db     # RLS: isolation + roles (20 tests)
cd frontend && npm install && npm run test:unit   # UK time / clock change
cd frontend && npx playwright install chromium && npm run test:e2e   # login + roles, desktop and 360 px phone
```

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
