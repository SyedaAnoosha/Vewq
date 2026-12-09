#!/bin/sh
# Backup of the Vewq database. Run from the repo root with the stack up:
#   sh backend/scripts/backup.sh
# Writes backups/vewq-YYYYMMDD-HHMMSS.sql.gz (git-ignored: it holds personal data).
# Restore into a fresh stack:
#   gunzip -c backups/<file>.sql.gz | docker compose exec -T db psql -U postgres -d postgres
set -eu

mkdir -p backups
FILE="backups/vewq-$(date +%Y%m%d-%H%M%S).sql.gz"

# Only the app's own schemas; Supabase's internal schemas are recreated by the stack.
docker compose exec -T db pg_dump -U postgres -d postgres \
  --schema=public --schema=app --schema=ops --no-owner --no-privileges --clean --if-exists |
  gzip > "$FILE"

echo "Backup written: $FILE ($(wc -c < "$FILE") bytes)"
