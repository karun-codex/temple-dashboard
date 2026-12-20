-- Checks for 0003_staff_email.sql (run after 10_security.sql, as the database owner).
do $$
declare t1 bigint; u1 uuid := gen_random_uuid(); u2 uuid := gen_random_uuid();
begin
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='email') then raise exception 'FAIL profiles.email missing'; end if;
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='invite_tokens' and column_name='created_at') then raise exception 'FAIL invite_tokens.created_at missing'; end if;
  if (select count(*) from app.migrations) <> (select count(*) from app.migrations where name ~ '^\d{4}_') then raise exception 'FAIL migration list'; end if;
  select id into t1 from public.temples order by id limit 1;
  insert into auth.users (id, email) values (u1, u1 || '@staff.invalid'), (u2, u2 || '@staff.invalid');
  insert into public.profiles (user_id, temple_id, name, phone, role, email) values (u1, t1, 'Mail One', '9811100001', 'counter', 'One@Example.com');
  begin
    insert into public.profiles (user_id, temple_id, name, phone, role, email) values (u2, t1, 'Mail Two', '9811100002', 'counter', 'one@example.COM');
    raise exception 'FAIL same email twice in one temple';
  exception when unique_violation then null; end;
  begin
    update public.profiles set email = 'not an email' where user_id = u1;
    raise exception 'FAIL bad email accepted';
  exception when check_violation then null; end;
  update public.profiles set email = null where user_id = u1; -- email stays optional
  delete from public.profiles where user_id in (u1, u2); delete from auth.users where id in (u1, u2);
end $$;
select 'ALL CHECKS PASSED (with 0003)' as result;

-- 0005: the same client_ref twice gives the same receipt, never a second one.
do $$
declare t1 bigint; u1 uuid := gen_random_uuid(); o1 bigint; a jsonb; b jsonb; n0 int; n1 int;
begin
  select id into t1 from public.temples order by id limit 1;
  insert into auth.users (id, email) values (u1, u1 || '@staff.invalid');
  insert into public.profiles (user_id, temple_id, name, phone, role) values (u1, t1, 'Offline One', '9811100009', 'counter');
  select id into o1 from public.offerings where temple_id = t1 and active limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  select count(*) into n0 from public.receipts where temple_id = t1;
  a := public.create_receipt_once(jsonb_build_object('client_ref', 'dev1-abcdef12', 'people', jsonb_build_array(jsonb_build_object('name', 'Off', 'items', jsonb_build_array(jsonb_build_object('offering_id', o1))))));
  b := public.create_receipt_once(jsonb_build_object('client_ref', 'dev1-abcdef12', 'people', jsonb_build_array(jsonb_build_object('name', 'Off', 'items', jsonb_build_array(jsonb_build_object('offering_id', o1))))));
  select count(*) into n1 from public.receipts where temple_id = t1;
  if a->>'id' <> b->>'id' or n1 <> n0 + 1 or (b->>'repeat')::boolean is not true then raise exception 'FAIL client_ref made a second receipt'; end if;
  begin perform public.create_receipt_once(jsonb_build_object('client_ref', 'bad ref!', 'people', '[]'::jsonb)); raise exception 'FAIL bad ref accepted';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', '', true);
end $$;
select 'ALL CHECKS PASSED (with 0005)' as result;

-- 0006: adjustment + / - with a reason, in the total, in the money and offering totals, reversed on cancel.
do $$
declare t1 bigint; u1 uuid; o1 bigint; price int; a jsonb; m0 bigint; m1 bigint; c1 bigint;
begin
  select id into t1 from public.temples order by id limit 1;
  select p.user_id into u1 from public.profiles p where p.temple_id = t1 and p.role = 'custodian' and p.active limit 1;
  select id, offerings.price into o1, price from public.offerings where temple_id = t1 and active limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  select coalesce(sum(amount), 0) into m0 from public.day_money where temple_id = t1;
  a := public.create_receipt(jsonb_build_object('adjust', '50.5', 'adjust_note', 'Last balance', 'people', jsonb_build_array(jsonb_build_object('name', 'Adj', 'items', jsonb_build_array(jsonb_build_object('offering_id', o1))))));
  if (a->>'total')::int <> price + 5050 or (a->>'adjust')::int <> 5050 or a->>'adjust_note' <> 'Last balance' then raise exception 'FAIL adjustment total %', a; end if;
  select coalesce(sum(amount), 0) into m1 from public.day_money where temple_id = t1;
  if m1 - m0 <> price + 5050 then raise exception 'FAIL money totals miss the adjustment'; end if;
  select coalesce(sum(amount), 0) into c1 from public.day_counts where temple_id = t1 and okey = 'adj' and basis = 'c';
  if c1 <> 5050 then raise exception 'FAIL adjustment line in offering report: %', c1; end if;
  perform public.cancel_receipt((a->>'id')::bigint, 'test');
  select coalesce(sum(amount), 0) into c1 from public.day_counts where temple_id = t1 and okey = 'adj' and basis = 'c';
  if c1 <> 0 then raise exception 'FAIL cancel did not reverse the adjustment'; end if;
  begin perform public.create_receipt(jsonb_build_object('adjust', '-5', 'people', jsonb_build_array(jsonb_build_object('name', 'Adj', 'items', jsonb_build_array(jsonb_build_object('offering_id', o1)))))); raise exception 'FAIL no reason accepted';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.create_receipt(jsonb_build_object('adjust', (-(price / 100.0) - 1)::text, 'adjust_note', 'x', 'people', jsonb_build_array(jsonb_build_object('name', 'Adj', 'items', jsonb_build_array(jsonb_build_object('offering_id', o1)))))); raise exception 'FAIL reduction above total accepted';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  a := public.create_receipt(jsonb_build_object('adjust', (-(price / 100.0))::text, 'adjust_note', 'Free for priest family', 'people', jsonb_build_array(jsonb_build_object('name', 'Adj', 'items', jsonb_build_array(jsonb_build_object('offering_id', o1))))));
  if (a->>'total')::int <> 0 then raise exception 'FAIL full reduction to zero'; end if;
  perform set_config('request.jwt.claims', '', true);
end $$;
select 'ALL CHECKS PASSED (with 0006)' as result;
