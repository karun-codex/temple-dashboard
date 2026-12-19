-- Local test of 0001_init.sql (run by supabase/tests/run-local.sh). Any failed check raises.
\set ON_ERROR_STOP on
set client_min_messages = warning;
-- ---------- data, as the database owner
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000a001', '9000000001.mahadeva@staff.invalid'),
  ('00000000-0000-0000-0000-00000000a003', '9000000003.mahadeva@staff.invalid'),
  ('00000000-0000-0000-0000-00000000a0ff', 'support.mahadeva@staff.invalid'),
  ('00000000-0000-0000-0000-00000000b001', '9000000001.devi@staff.invalid'),
  ('00000000-0000-0000-0000-0000000000ad', 'admin@example.com');
insert into temples (slug, name, settings) values
  ('mahadeva', 'Sree Mahadeva Temple', '{"receipt":{"prefix":"SMT"},"name_ml":"ശ്രീ മഹാദേവ ക്ഷേത്രം","expense_categories":["Other"],"payments":{"upi_vpa":"x@upi"}}'),
  ('devi', 'Sree Bhagavathi Temple', '{}');
insert into temple_domains values ('mahadevatemple.com', 1);
insert into profiles (user_id, temple_id, name, phone, role, invited) values
  ('00000000-0000-0000-0000-00000000a001', 1, 'Custodian A', '9000000001', 'custodian', false),
  ('00000000-0000-0000-0000-00000000a003', 1, 'Counter A', '9000000003', 'counter', false),
  ('00000000-0000-0000-0000-00000000a0ff', 1, 'Platform support', 'support', 'custodian', false),
  ('00000000-0000-0000-0000-00000000b001', 2, 'Custodian B', '9000000001', 'custodian', false);
update profiles set is_support = true where phone = 'support';
insert into platform_admins values ('00000000-0000-0000-0000-0000000000ad', 'Owner', 'admin@example.com');
insert into offerings (temple_id, name, name_ml, price, print_mode) values
  (1, 'Archana', 'അർച്ചന', 2000, 'combined'), (1, 'Ganapathi Homam', 'ഗണപതി ഹോമം', 15000, 'separate'), (2, 'Pushpanjali', '', 3000, 'combined');

create temp table result (k text primary key, v text);
grant all on result to anon, authenticated;
create or replace function pg_temp.as_user(uid text) returns void language sql as
  $$ select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, false) $$;

-- ---------- anon key: no tables, only the public functions
set role anon;
do $$ begin
  begin perform * from receipts; raise exception 'FAIL anon read receipts'; exception when insufficient_privilege then null; end;
  begin perform * from profiles; raise exception 'FAIL anon read profiles'; exception when insufficient_privilege then null; end;
  begin perform create_receipt('{}'); raise exception 'FAIL anon create'; exception when insufficient_privilege then null; end;
  if (temple_by_host('mahadevatemple.com')->>'slug') <> 'mahadeva' then raise exception 'FAIL host lookup'; end if;
  if (temple_by_host('www.mahadevatemple.com')->>'slug') <> 'mahadeva' then raise exception 'FAIL www host'; end if;
  if (temple_by_host('devi.templecounter.in')->>'slug') <> 'devi' then raise exception 'FAIL sub-address'; end if;
  if temple_by_host('mahadevatemple.com')->'settings' ? 'expense_categories' then raise exception 'FAIL private settings shown'; end if;
end $$;
reset role;

-- ---------- counter staff of temple A
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000a003');
do $$ declare r jsonb; r2 jsonb; s jsonb;
begin
  r := create_receipt('{"method":"cash","phone":"9847012345","people":[{"name":"Anil","star":1,"items":[{"offering_id":1,"qty":2},{"offering_id":2}]},{"name":"Bindu","star":4,"items":[{"offering_id":1},{"name":"Thulabharam","price":"501","print_mode":"separate"}]}]}');
  if r->>'code' not like 'SMT-____-1' then raise exception 'FAIL code %', r->>'code'; end if;
  if (r->>'total')::int <> 2000*2 + 15000 + 2000 + 50100 then raise exception 'FAIL total %', r->>'total'; end if;
  if r #>> '{people,1,items,1,name}' <> 'Thulabharam' then raise exception 'FAIL custom name'; end if;
  if r #>> '{people,0,items,1,print_mode}' <> 'separate' then raise exception 'FAIL print mode'; end if;
  insert into result values ('token', r->>'token');
  r2 := create_receipt('{"method":"upi","paid":false,"people":[{"name":"Chandran","items":[{"offering_id":1}]}]}');
  if r2->>'code' not like '%-2' or r2->>'pay_status' <> 'pending' then raise exception 'FAIL second %', r2; end if;
  insert into result values ('r2', r2->>'id');
  -- another temple's offering is refused
  begin perform create_receipt('{"people":[{"name":"X","items":[{"offering_id":3}]}]}'); raise exception 'FAIL used temple B offering';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  -- sees only own temple
  if (select count(*) from offerings) <> 2 then raise exception 'FAIL offerings visible %', (select count(*) from offerings); end if;
  if (select count(*) from temples) <> 1 then raise exception 'FAIL temples visible'; end if;
  if (select count(*) from receipts) <> 2 then raise exception 'FAIL receipts visible'; end if;
  -- counter cannot change offerings, cancel, see expenses or day_counts
  begin insert into offerings (temple_id, name, price) values (1, 'Hack', 1); raise exception 'FAIL counter added offering';
  exception when insufficient_privilege then null; end;
  begin perform cancel_receipt((r->>'id')::bigint, 'x'); raise exception 'FAIL counter cancelled';
  exception when insufficient_privilege then null; end;
  if (select count(*) from day_counts) <> 0 then raise exception 'FAIL counter sees day_counts'; end if;
  -- direct writes to receipts are impossible
  begin update receipts set total = 1; raise exception 'FAIL direct update'; exception when insufficient_privilege then null; end;
  s := report_summary(app.today(), app.today());
  if (s->>'only_mine')::boolean is not true or (s #>> '{totals,receipts}')::int <> 2 then raise exception 'FAIL counter summary %', s; end if;
  if jsonb_array_length(people_recall('9847012345')) <> 2 then raise exception 'FAIL recall'; end if;
  if jsonb_array_length(receipts_list('anil')->'receipts') <> 1 then raise exception 'FAIL search by name'; end if;
  if jsonb_array_length(receipts_list()->'receipts') <> 2 then raise exception 'FAIL today list'; end if;
  perform mark_paid((r2->>'id')::bigint, 'upi');
end $$;

-- ---------- custodian of temple A
select pg_temp.as_user('00000000-0000-0000-0000-00000000a001');
do $$ declare s jsonb; p jsonb; rid bigint;
begin
  s := report_summary(app.today(), app.today());
  if (s #>> '{totals,receipts}')::int <> 2 or (s #>> '{totals,amount}')::int <> 71100 + 2000 or (s #>> '{totals,pending}')::int <> 0 then raise exception 'FAIL summary %', s; end if;
  if (select (x->>'qty')::int from jsonb_array_elements(s->'offerings') x where x->>'name' = 'Archana') <> 4 then raise exception 'FAIL archana count'; end if;
  p := priest_list(app.today());
  if jsonb_array_length(p->'groups') <> 3 then raise exception 'FAIL priest groups %', p; end if;
  select r.id into rid from receipts r where r.no = 1;
  perform cancel_receipt(rid, 'Wrong name');
  s := report_summary(app.today(), app.today());
  if (s #>> '{totals,receipts}')::int <> 1 or (s #>> '{totals,amount}')::int <> 2000 then raise exception 'FAIL after cancel %', s; end if;
  insert into offerings (temple_id, name, price, uses) values (1, 'Neyvilakku', 2000, 999);
  if (select uses from offerings where name = 'Neyvilakku') <> 0 then raise exception 'FAIL uses set by client'; end if;
  begin insert into offerings (temple_id, name, price) values (2, 'Into B', 1); raise exception 'FAIL wrote to temple B';
  exception when insufficient_privilege then null; end;
  begin delete from offerings where name = 'Archana'; raise exception 'FAIL deleted used offering';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  insert into expenses (temple_id, date, category, amount) values (1, app.today(), 'Other', 50000);
  if (report_month(app.today())->'categories'->0->>'amount')::int <> 50000 then raise exception 'FAIL month'; end if;
  perform save_settings('{"caption":"Hello","payments":{"upi_vpa":"new@upi","razorpay_secret":"never"}}');
  if (select settings #>> '{payments,razorpay_secret}' from temples where id = 1) is not null then raise exception 'FAIL secret stored in settings'; end if;
  if (select count(*) from profiles) <> 3 then raise exception 'FAIL team visible'; end if;
  begin perform team_update('00000000-0000-0000-0000-00000000a001', 'X', 'manager', true); raise exception 'FAIL removed last custodian';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform team_update('00000000-0000-0000-0000-00000000a0ff', 'X', 'counter', true); raise exception 'FAIL edited support';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform archive_done(1, app.today(), 'x', 0, 0); raise exception 'FAIL archive allowed for staff';
  exception when insufficient_privilege then null; end;
end $$;

-- ---------- same phone, other temple: sees nothing of A
select pg_temp.as_user('00000000-0000-0000-0000-00000000b001');
do $$ begin
  if (select count(*) from receipts) <> 0 or (select count(*) from offerings) <> 1 then raise exception 'FAIL temple B sees A'; end if;
  reset role; insert into result select 'maxid', max(id)::text from receipts; set role authenticated;
  begin perform receipt_get((select v::bigint from result where k = 'maxid')); raise exception 'FAIL B opened A receipt';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  if (receipts_list('anil')->'receipts') <> '[]'::jsonb then raise exception 'FAIL B searched A'; end if;
end $$;

-- ---------- devotee link (anon)
reset role;
select set_config('request.jwt.claims', '', false);
set role anon;
do $$ declare tok text := (select v from result where k = 'token'); p jsonb;
begin
  p := receipt_public(tok);
  if p is null or p->'receipt' ? 'phone' or p->'receipt' ? 'by' then raise exception 'FAIL public receipt %', p; end if;
  if receipt_public('nope-nope-nope-nope-nope') is not null then raise exception 'FAIL bad token'; end if;
  if receipt_verify(tok) then raise exception 'FAIL cancelled receipt verified'; end if;
end $$;
reset role;

-- ---------- paused temple: staff stopped, support still works
update temples set status = 'paused' where id = 1;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000a003');
do $$ begin
  begin perform create_receipt('{"people":[{"name":"P","items":[{"offering_id":1}]}]}'); raise exception 'FAIL paused temple booked';
  exception when invalid_authorization_specification then null; end;
  if (select count(*) from receipts) <> 0 then raise exception 'FAIL paused temple readable'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000a0ff');
do $$ begin
  if (create_receipt('{"people":[{"name":"S","items":[{"offering_id":1}]}]}')->>'code') not like '%-3' then raise exception 'FAIL support numbering'; end if;
end $$;
reset role;
update temples set status = 'active' where id = 1;

-- ---------- archive: refuses the hot window, deletes only when counts match
set role service_role;
do $$ declare n int; begin
  begin perform archive_done(1, app.today(), 'x', 3, 1); raise exception 'FAIL archived hot month';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  update receipts set created_at = created_at - interval '5 months' where temple_id = 1;
  begin perform archive_done(1, (app.today() - interval '5 months')::date, 'x', 99, 1); raise exception 'FAIL archived wrong count';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  n := (select count(*) from archive_rows(1, (app.today() - interval '5 months')::date));
  if archive_done(1, (app.today() - interval '5 months')::date, '1/old.jsonl.gz', n, 100) <> n then raise exception 'FAIL archive'; end if;
  if (select count(*) from receipts where temple_id = 1) <> 0 then raise exception 'FAIL rows left'; end if;
  if (select count(*) from day_counts where temple_id = 1) = 0 then raise exception 'FAIL day_counts lost'; end if;
end $$;
reset role;
select 'ALL CHECKS PASSED' as result;
-- 0002: a used offering cannot be deleted alone, but a whole temple can be removed.
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000b001');
do $$ begin
  perform create_receipt('{"people":[{"name":"Q","items":[{"offering_id":3}]}]}');
  begin delete from offerings where id = 3; raise exception 'FAIL deleted used offering (0002)';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
reset role;
delete from temples where id = 2;
do $$ begin if exists (select 1 from offerings where temple_id = 2) then raise exception 'FAIL temple delete left offerings'; end if; end $$;
select 'ALL CHECKS PASSED (with 0002)' as result;
