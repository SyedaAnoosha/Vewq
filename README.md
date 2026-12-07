# Vewq

Viewing scheduler for estate agencies. Built for Propily Build Week (Full Stack track).

> Work in progress. Full README (architecture diagram, demo logins, test commands) comes later in the week.

## Run it

Needs Docker Desktop. No `.env` file and no cloud account needed.

```sh
docker compose up
```

| URL | What |
|---|---|
| http://localhost:3000 | Vewq web app |
| http://localhost:3000/api/health | Health check (`{"ok":true,"db":true}`) |
| http://localhost:8000 | Supabase API gateway (auth, REST, realtime) |
| http://localhost:8025 | Mailpit dev mailbox (every email lands here) |

Postgres listens on `127.0.0.1:54322` for local tools and DB tests.

## Layout

```
frontend/   Next.js app (UI, server actions, route handlers)
backend/    Supabase: SQL migrations, seed, gateway + DB init config, migrate script
docker-compose.yml   Runs both: db, migrate, auth, rest, realtime, gateway, mailpit, web
```

## Frontend dev without Docker for the web app

```sh
docker compose up -d db migrate auth rest realtime gateway mailpit
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

## Secrets

`docker-compose.yml` and `.env.example` hold **local demo** keys only. To change them, copy `.env.example` to `.env` and edit. Never deploy the defaults.
