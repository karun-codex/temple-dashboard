#!/usr/bin/env bash
# Runs every migration, the migration runner and the security checks on a throw-away Postgres database.
# Local: needs a Postgres you can reach as the postgres user. CI: set TEST_DB_URL (a throw-away database).
# Never point this at Supabase.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -n "${TEST_DB_URL:-}" ]; then
  URL=$TEST_DB_URL
  run() { psql -q -X -v ON_ERROR_STOP=1 "$URL" "$@"; }
else
  DB=tc_test_$$
  su postgres -c "createdb $DB"
  trap 'su postgres -c "dropdb --if-exists $DB"' EXIT
  URL="postgresql:///$DB?host=/var/run/postgresql&user=postgres"
  run() { su postgres -c "psql -q -X -v ON_ERROR_STOP=1 -d $DB $(printf '%q ' "$@")"; }
fi
run -f tests/00_local_shim.sql
# Same runner that updates Supabase: applies every migration once, in order.
if [ -n "${TEST_DB_URL:-}" ]; then DB_URL=$URL bash migrate.sh; DB_URL=$URL bash migrate.sh | grep -q "Nothing new" || { echo "FAIL second run applied something"; exit 1; }
else su postgres -c "DB_URL='$URL' bash $(pwd)/migrate.sh" && su postgres -c "DB_URL='$URL' bash $(pwd)/migrate.sh" | grep -q "Nothing new" || { echo "FAIL second run applied something"; exit 1; }; fi
run -f tests/10_security.sql
run -f tests/20_email.sql
run -f tests/30_counter.sql
