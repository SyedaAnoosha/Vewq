#!/bin/sh
# The judges' attacks, run from outside the UI against the running stack.
# Each line prints PASS (the attack failed) or FAIL (the attack worked).
#   sh backend/scripts/attack.sh          (from the repo root, stack up)
# Read-only except attack 5, which books on Fri 5 Feb 2027 and removes it again.
set -u

API=http://localhost:8000
APP=http://localhost:3000
PASSWORD=Vewq-demo-2026
B_PROPERTY=b4000000-0000-4000-8000-000000000001   # KH-201 (Kestrel Homes)
B_AGENCY=b0000000-0000-4000-8000-000000000001
A_PROPERTY=a4000000-0000-4000-8000-000000000001   # HB-101 (Harbour & Birch)
TOM=a2000000-0000-4000-8000-000000000001
PRIYA=a2000000-0000-4000-8000-000000000002
SLOT=2027-02-05T10:00:00Z

ANON=$(docker compose exec -T db sh -c '. /secrets/env; printf %s "$ANON_KEY"')
psql_q() { docker compose exec -T db psql -U postgres -At -q -c "$1"; }

token() {
  curl -s -X POST "$API/auth/v1/token?grant_type=password" \
    -H "apikey: $ANON" -H "Content-Type: application/json" \
    -d "{\"email\":\"$1\",\"password\":\"$PASSWORD\"}" |
    sed -n 's/.*"access_token":"\([^"]*\)".*/\1/p'
}
ADMIN_A=$(token admin@harbour.example.test)
TOM_T=$(token tom@harbour.example.test)
LANDLORD=$(token margaret@landlord.example.test)

# Without real tokens every attack is "refused" for the wrong reason, so stop here.
if [ -z "$ANON" ] || [ -z "$ADMIN_A" ] || [ -z "$TOM_T" ] || [ -z "$LANDLORD" ]; then
  echo "Could not sign in the demo users, so no attack was run."
  echo "Is the stack up and healthy (docker compose ps)? Sign-in answer for the admin:"
  curl -s -X POST "$API/auth/v1/token?grant_type=password"     -H "apikey: $ANON" -H "Content-Type: application/json"     -d "{\"email\":\"admin@harbour.example.test\",\"password\":\"$PASSWORD\"}"
  echo
  exit 1
fi

rest() { # rest TOKEN PATH [curl args...]
  t=$1; p=$2; shift 2
  curl -s "$API/rest/v1/$p" -H "apikey: $ANON" -H "Authorization: Bearer $t" "$@"
}
rpc() { # rpc TOKEN NAME JSON
  rest "$1" "rpc/$2" -X POST -H "Content-Type: application/json" -d "$3"
}

pass=0; fail=0
check() { # check NAME OUTPUT EXPECTED-REGEX
  if printf '%s' "$2" | grep -Eq "$3"; then
    pass=$((pass + 1)); printf 'PASS  %s\n' "$1"
  else
    fail=$((fail + 1)); printf 'FAIL  %s\n      got: %s\n' "$1" "$(printf '%s' "$2" | head -c 200)"
  fi
}

echo "== 1. The data peek (agency A asks for agency B's data) =="
check "API: read Kestrel property by id" "$(rest "$ADMIN_A" "properties?id=eq.$B_PROPERTY")" '^\[\]$'
check "API: read every Kestrel viewing" "$(rest "$ADMIN_A" "viewings?agency_id=eq.$B_AGENCY&select=id")" '^\[\]$'
check "API: cancel all Kestrel viewings" \
  "$(rest "$ADMIN_A" "viewings?agency_id=eq.$B_AGENCY" -X PATCH -H 'Content-Type: application/json' -d '{"status":"cancelled"}')" \
  '42501|permission denied'
check "RPC: book at a Kestrel property" \
  "$(rpc "$ADMIN_A" book_viewing "{\"p_property\":\"$B_PROPERTY\",\"p_agent\":\"$TOM\",\"p_starts_at\":\"$SLOT\",\"p_applicant_name\":\"Peek\",\"p_applicant_email\":\"peek@example.test\"}")" \
  '"code" *: *"NOT_FOUND"'
check "Not signed in: read viewings" "$(curl -s "$API/rest/v1/viewings?select=id" -H "apikey: $ANON")" '^\[\]$|42501|permission denied'
check "Page: open the Kestrel property URL (signed out -> login)" \
  "$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "$APP/properties/$B_PROPERTY")" 'login'

echo "== 2. Wrong role =="
check "Landlord books a viewing" \
  "$(rpc "$LANDLORD" book_viewing "{\"p_property\":\"$A_PROPERTY\",\"p_agent\":\"$TOM\",\"p_starts_at\":\"$SLOT\",\"p_applicant_name\":\"Role\",\"p_applicant_email\":\"role@example.test\"}")" \
  '"code" *: *"FORBIDDEN"'
check "Landlord reads the viewings table" "$(rest "$LANDLORD" "viewings?select=id,applicant_name")" '^\[\]$'
check "Agent books in a colleague's diary" \
  "$(rpc "$TOM_T" book_viewing "{\"p_property\":\"$A_PROPERTY\",\"p_agent\":\"$PRIYA\",\"p_starts_at\":\"$SLOT\",\"p_applicant_name\":\"Role\",\"p_applicant_email\":\"role@example.test\"}")" \
  '"code" *: *"FORBIDDEN"'
check "Agent reads a colleague's viewings" "$(rest "$TOM_T" "viewings?agent_id=eq.$PRIYA&select=id")" '^\[\]$'
check "Agent makes themselves admin" \
  "$(rest "$TOM_T" "profiles?id=eq.$TOM" -X PATCH -H 'Content-Type: application/json' -d '{"role":"admin"}')" \
  '42501|permission denied'
# Aimed at a row id that does not exist, so even a broken setup would remove nothing.
check "Admin deletes from the audit log" "$(rest "$ADMIN_A" "audit_log?id=eq.-1" -X DELETE)" '42501|permission denied'

echo "== 3. The double click (2 bookings for one slot at the same instant) =="
psql_q "delete from public.viewings where starts_at = '$SLOT' and agent_id = '$TOM'" >/dev/null
body="{\"p_property\":\"$A_PROPERTY\",\"p_agent\":\"$TOM\",\"p_starts_at\":\"$SLOT\",\"p_applicant_name\":\"Double Click\",\"p_applicant_email\":\"double@example.test\"}"
r1=$(mktemp); r2=$(mktemp)
rpc "$ADMIN_A" book_viewing "$body" > "$r1" &
rpc "$ADMIN_A" book_viewing "$body" > "$r2" &
wait
wins=$(cat "$r1" "$r2" | grep -c '"ok" *: *true')
check "Exactly one of two simultaneous bookings wins" "wins=$wins $(cat "$r1" "$r2")" '^wins=1 .*SLOT_TAKEN'
rm -f "$r1" "$r2"
psql_q "with g as (delete from public.viewings where starts_at = '$SLOT' and agent_id = '$TOM' returning id)
        delete from public.audit_log where viewing_id in (select id from g)" >/dev/null
echo "      (the 20-request version: cd backend && npx vitest run tests/concurrency.test.ts)"

echo "== 4. The stolen or edited link =="
for t in "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" "not-a-token"; do
  check "Applicant link /v/$t" "$(curl -s "$APP/v/$t")" 'This link is not valid'
done
echo "      (real links: expired, edited, reused after cancel -> backend/tests/magic-link.test.ts)"

echo "== 5. The clock change =="
check "Seeded 28 Mar 2027 viewing is 10:00 London = 09:00 UTC" \
  "$(psql_q "select to_char(starts_at at time zone 'UTC','HH24:MI') || ' ' || to_char(starts_at at time zone 'Europe/London','HH24:MI') from public.viewings where applicant_name = 'Felix Moore'")" \
  '^09:00 10:00$'
check "01:30 on 28 Mar 2027 does not exist in London" \
  "$(psql_q "select (timestamp '2027-03-28 01:30' at time zone 'Europe/London') at time zone 'Europe/London'")" \
  '02:30'

echo
echo "$pass passed, $fail failed"
[ "$fail" -eq 0 ]
