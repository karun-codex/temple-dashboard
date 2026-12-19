#!/usr/bin/env bash
# Runs the migration and the security checks on a throw-away local Postgres database.
# Needs a local Postgres you can reach as the postgres user. Never point this at Supabase.
set -euo pipefail
cd "$(dirname "$0")/.."
DB=tc_test_$$
run() { su postgres -c "psql -q -X -v ON_ERROR_STOP=1 -d $DB $*"; }
su postgres -c "createdb $DB"
trap 'su postgres -c "dropdb --if-exists $DB"' EXIT
run "-f tests/00_local_shim.sql"
run "-f migrations/0001_init.sql"
run "-f migrations/0002_offering_guard.sql"
run "-f tests/10_security.sql"
