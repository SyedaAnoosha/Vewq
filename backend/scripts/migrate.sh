#!/bin/sh
# Apply SQL migrations in order, then run the (idempotent) seed.
# Runs inside the `migrate` container on every `docker compose up`.
# A migration that already ran is skipped, so running twice is a no-op.
set -eu

# Secrets come from the `secrets` service volume.
. /secrets/env
export PGPASSWORD="$POSTGRES_PASSWORD"

export PGHOST="${PGHOST:-db}"
export PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}"
export PGDATABASE="${PGDATABASE:-postgres}"

MIGRATIONS_DIR="${MIGRATIONS_DIR:-/backend/supabase/migrations}"
SEED_DIR="${SEED_DIR:-/backend/supabase/seed}"

psql_run() {
  psql -v ON_ERROR_STOP=1 --no-psqlrc -q "$@"
}

echo "migrate: waiting for database at $PGHOST:$PGPORT"
until pg_isready -q; do sleep 1; done

# Bookkeeping lives in its own schema, never exposed through the REST API.
psql_run -c "
  create schema if not exists ops;
  revoke all on schema ops from public;
  create table if not exists ops.schema_migrations (
    version    text primary key,
    applied_at timestamptz not null default now()
  );"

applied=0
for file in "$MIGRATIONS_DIR"/*.sql; do
  [ -e "$file" ] || continue
  version="$(basename "$file" .sql)"
  done_already="$(psql_run -tA -c "select 1 from ops.schema_migrations where version = '$version'")"
  if [ "$done_already" = "1" ]; then
    continue
  fi
  echo "migrate: applying $version"
  # One transaction per file: the file and its bookkeeping row commit together or not at all.
  psql_run --single-transaction \
    -f "$file" \
    -c "insert into ops.schema_migrations (version) values ('$version')"
  applied=$((applied + 1))
done
echo "migrate: $applied new migration(s) applied"

# A running PostgREST caches the schema: tell it to reload so new functions show up.
if [ "$applied" -gt 0 ]; then
  psql_run -c "notify pgrst, 'reload schema'"
fi

for file in "$SEED_DIR"/*.sql; do
  [ -e "$file" ] || continue
  echo "seed: running $(basename "$file")"
  psql_run --single-transaction -f "$file"
done

# Fresh tables have no planner statistics until autovacuum gets round to them
# (minutes later). Without them the first bookings got slow plans and timed out.
psql_run <<'SQL'
select format('analyze %I.%I', schemaname, tablename) from pg_tables where schemaname = 'public' \gexec
SQL

echo "migrate: done"
