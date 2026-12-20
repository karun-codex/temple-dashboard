#!/usr/bin/env bash
# LOCAL TESTS ONLY. Starts a throwaway copy of Supabase on this machine: Postgres 16 database
# "sbtest", GoTrue (auth) on :9999, PostgREST on :3000 (Docker), runs every migration, makes a
# test platform owner (owner@example.com / owner-pass-123, local only), builds the app against it
# and starts supabase/tests/local-server.js on :8080. Then: node supabase/tests/e2e-local.js
# Stop with: supabase/tests/local-stack.sh stop
set -e
cd "$(dirname "$0")/../.."
SECRET=local-jwt-secret-for-tests-only-0123456789abcdef
LOG=${TMPDIR:-/tmp}
if [ "$1" = stop ]; then
  pkill -f supabase/tests/local-server.js || true
  docker rm -f gotrue postgrest >/dev/null 2>&1 || true
  su postgres -c "dropdb --if-exists sbtest"; echo stopped; exit 0
fi
service postgresql start >/dev/null 2>&1 || true
docker info >/dev/null 2>&1 || { setsid nohup dockerd > "$LOG/dockerd.log" 2>&1 < /dev/null & for i in $(seq 1 30); do docker info >/dev/null 2>&1 && break; sleep 1; done; }
su postgres -c "psql -q" <<'SQL'
do $$ begin
 if not exists (select from pg_roles where rolname='anon') then create role anon nologin noinherit; end if;
 if not exists (select from pg_roles where rolname='authenticated') then create role authenticated nologin noinherit; end if;
 if not exists (select from pg_roles where rolname='service_role') then create role service_role nologin noinherit bypassrls; end if;
 if not exists (select from pg_roles where rolname='authenticator') then create role authenticator login noinherit; end if;
 if not exists (select from pg_roles where rolname='supabase_auth_admin') then create role supabase_auth_admin login createrole; end if;
end $$;
alter role authenticator password 'localpw'; alter role supabase_auth_admin password 'localpw';
grant anon, authenticated, service_role to authenticator;
SQL
docker rm -f gotrue postgrest >/dev/null 2>&1 || true
su postgres -c "dropdb --if-exists sbtest && createdb sbtest"
su postgres -c "psql -d sbtest -q" <<'SQL'
create schema auth authorization supabase_auth_admin;
grant usage on schema auth to anon, authenticated, service_role;
grant create on database sbtest to supabase_auth_admin;
alter role supabase_auth_admin set search_path = auth;
SQL
docker run -d --name gotrue --network host -e GOTRUE_API_HOST=127.0.0.1 -e PORT=9999 -e API_EXTERNAL_URL=http://localhost:9999 -e GOTRUE_SITE_URL=http://localhost:8080 \
 -e GOTRUE_DB_DRIVER=postgres -e GOTRUE_DB_DATABASE_URL="postgres://supabase_auth_admin:localpw@127.0.0.1:5432/sbtest?search_path=auth" \
 -e GOTRUE_JWT_SECRET=$SECRET -e GOTRUE_JWT_EXP=3600 -e GOTRUE_JWT_AUD=authenticated -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated -e GOTRUE_JWT_ADMIN_ROLES=service_role \
 -e GOTRUE_DISABLE_SIGNUP=true -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true -e GOTRUE_MAILER_AUTOCONFIRM=true supabase/gotrue:v2.170.0 >/dev/null
for i in $(seq 1 30); do curl -sf localhost:9999/health >/dev/null && break; sleep 1; done
for f in supabase/migrations/*.sql; do su postgres -c "psql -d sbtest -q -v ON_ERROR_STOP=1" < "$f"; done
docker run -d --name postgrest --network host -e PGRST_DB_URI="postgres://authenticator:localpw@127.0.0.1:5432/sbtest" -e PGRST_DB_SCHEMAS=public -e PGRST_DB_ANON_ROLE=anon \
 -e PGRST_JWT_SECRET=$SECRET -e PGRST_SERVER_PORT=3000 -e PGRST_SERVER_HOST=127.0.0.1 postgrest/postgrest:v12.2.3 >/dev/null
SB_URL=http://localhost:8080 SB_KEY=sb_publishable_local bash tools/build-demo.sh >/dev/null
pkill -f supabase/tests/local-server.js || true
setsid nohup node supabase/tests/local-server.js > "$LOG/local-server.log" 2>&1 &
sleep 3
SVC=$(node -e "const c=require('crypto'),b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');const h=b({alg:'HS256',typ:'JWT'}),p=b({role:'service_role',iss:'local',iat:1700000000,exp:2000000000});console.log(h+'.'+p+'.'+c.createHmac('sha256','$SECRET').update(h+'.'+p).digest('base64url'))")
UID_=$(curl -s localhost:9999/admin/users -H "Authorization: Bearer $SVC" -H 'Content-Type: application/json' -d '{"email":"owner@example.com","password":"owner-pass-123","email_confirm":true}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).id')
su postgres -c "psql -d sbtest -qc \"insert into public.platform_admins (user_id, name, email) values ('$UID_', 'Local owner', 'owner@example.com')\""
echo "local stack ready on http://localhost:8080"
