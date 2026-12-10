#!/bin/sh
# Dumps the app's database to backups/ (git-ignored: it holds personal data).
set -eu

mkdir -p backups
FILE="backups/vewq-$(date +%Y%m%d-%H%M%S).sql.gz"

# Only the app's own schemas; Supabase's internal schemas are recreated by the stack.
docker compose exec -T db pg_dump -U postgres -d postgres \
  --schema=public --schema=app --schema=ops --no-owner --no-privileges --clean --if-exists |
  gzip > "$FILE"

echo "Backup written: $FILE ($(wc -c < "$FILE") bytes)"
