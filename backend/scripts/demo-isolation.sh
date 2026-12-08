#!/bin/sh
# Shows agency separation from outside the UI, as an attacker would try it.
# Signed in as the Harbour & Birch admin (agency A), we ask for a Kestrel Homes
# (agency B) property by its id: through the REST API, then straight in Postgres.
# Run from the repo root with the stack up:  sh backend/scripts/demo-isolation.sh
set -eu

API=http://localhost:8000
B_PROPERTY=b4000000-0000-4000-8000-000000000001   # KH-201, 19 Heron Street, Leeds
A_ADMIN=a1000000-0000-4000-8000-000000000001      # admin@harbour.example.test

ANON=$(docker compose exec -T web sh -c '. /secrets/env; printf %s "$ANON_KEY"')
TOKEN=$(curl -s -X POST "$API/auth/v1/token?grant_type=password" \
  -H "apikey: $ANON" -H "Content-Type: application/json" \
  -d '{"email":"admin@harbour.example.test","password":"Vewq-demo-2026"}' |
  sed -n 's/.*"access_token":"\([^"]*\)".*/\1/p')

get() { curl -s "$API/rest/v1/$1" -H "apikey: $ANON" -H "Authorization: Bearer $TOKEN"; echo; }

echo "1. API, own property HB-101 (expect 1 row):"
get "properties?select=ref_code,town&ref_code=eq.HB-101"

echo "2. API, agency B property by id (expect []):"
get "properties?select=ref_code,town&id=eq.$B_PROPERTY"

echo "3. API, try to cancel all of agency B's viewings (expect permission denied):"
curl -s -X PATCH "$API/rest/v1/viewings?agency_id=eq.b0000000-0000-4000-8000-000000000001" \
  -H "apikey: $ANON" -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{"status":"cancelled"}'
echo

echo "4. Direct SQL as the same user (expect own=12, other=0):"
docker compose exec -T db psql -U postgres -At -q <<SQL
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"$A_ADMIN","role":"authenticated"}', true) \g /dev/null
select 'own=' || count(*) from properties where ref_code like 'HB-%';
select 'other=' || count(*) from properties where id = '$B_PROPERTY';
rollback;
SQL
