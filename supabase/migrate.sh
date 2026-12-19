#!/usr/bin/env bash
# Applies new files in supabase/migrations/ to the database in DB_URL, each once, in name order, each in one
# transaction (all or nothing). Applied names are kept in app.migrations. Used by the GitHub Action
# .github/workflows/database.yml (DB_URL = the repo secret SUPABASE_DB_URL) and by tests/run-local.sh.
# Rule for new migration files: safe to run twice (if not exists / create or replace).
set -euo pipefail
cd "$(dirname "$0")"
: "${DB_URL:?DB_URL is not set}"
# Accept a password with any characters (@ : / # ? …): split at the LAST @ and %-encode the password.
# Prints only the shape (user, host, port, password length), never the password or any part of it.
DB_URL=$(python3 -c '
import os, sys, urllib.parse as u
s = os.environ["DB_URL"].strip()
try:
    scheme, rest = s.split("://", 1)
    if "@" not in rest: print(s); sys.exit(0)  # local socket address, no password
    cred, hostpart = rest.rsplit("@", 1)
    user, pw = cred.split(":", 1) if ":" in cred else (cred, "")
    if "%" in pw: pw = u.unquote(pw)
    enc = u.quote(pw, safe=str())
    print(f"{scheme}://{user}:{enc}@{hostpart}")
    host = hostpart.split("/")[0]
    print(f"connection: user {user} | host {host} | password {len(pw)} characters" + (" (still has [ ])" if pw.startswith("[") else ""), file=sys.stderr)
except Exception:
    print("The connection string is not in the form postgresql://user:password@host:port/postgres", file=sys.stderr); sys.exit(1)
')
q() { PGOPTIONS="-c client_min_messages=warning" psql -X -q -v ON_ERROR_STOP=1 "$DB_URL" "$@"; }
# First time: create the list. If the app's tables already exist, 0001 and 0002 were run by hand
# in the SQL Editor (2026-12-19), so they are marked as done instead of being run again.
q <<'SQL'
create schema if not exists app;
do $$ begin
  if to_regclass('app.migrations') is null then
    create table app.migrations (name text primary key, applied_at timestamptz not null default now());
    revoke all on app.migrations from public;
    if to_regclass('public.temples') is not null then
      insert into app.migrations (name) values ('0001_init.sql'), ('0002_offering_guard.sql');
    end if;
  end if;
end $$;
SQL
done_list=$(q -At -c "select name from app.migrations")
n=0
for f in migrations/*.sql; do
  name=$(basename "$f")
  grep -qxF "$name" <<<"$done_list" && continue
  echo "Applying $name"
  { cat "$f"; printf "\ninsert into app.migrations (name) values ('%s');\n" "$name"; } | q --single-transaction
  n=$((n+1))
done
[ $n -eq 0 ] && echo "Nothing new: the database is up to date." || echo "Applied $n file(s)."
