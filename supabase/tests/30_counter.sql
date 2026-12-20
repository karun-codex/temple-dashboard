-- Checks for 0007_counter_safety.sql (run after 20_email.sql, as the database owner).
do $$
declare t1 bigint; cu uuid; co uuid := gen_random_uuid(); o1 bigint; a jsonb; c jsonb; mx int; nr0 int; nr1 int; ex jsonb; part jsonb; imp jsonb;
begin
  select id into t1 from public.temples order by id limit 1;
  select p.user_id into cu from public.profiles p where p.temple_id = t1 and p.role = 'custodian' and p.active limit 1;
  insert into auth.users (id, email) values (co, co || '@staff.invalid');
  insert into public.profiles (user_id, temple_id, name, phone, role) values (co, t1, 'Counter 7', '9811100077', 'counter');
  select id into o1 from public.offerings where temple_id = t1 and active limit 1;

  -- Counter staff: no adjustment; cash can be saved as not paid.
  perform set_config('request.jwt.claims', json_build_object('sub', co, 'role', 'authenticated')::text, true);
  begin perform public.create_receipt(jsonb_build_object('adjust', '5', 'adjust_note', 'x', 'people', jsonb_build_array(jsonb_build_object('name', 'A', 'items', jsonb_build_array(jsonb_build_object('offering_id', o1)))))); raise exception 'FAIL counter staff adjusted';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  a := public.create_receipt(jsonb_build_object('method', 'cash', 'paid', false, 'people', jsonb_build_array(jsonb_build_object('name', 'A', 'items', jsonb_build_array(jsonb_build_object('offering_id', o1))))));
  if a->>'pay_status' <> 'pending' then raise exception 'FAIL cash not-paid'; end if;
  a := public.create_receipt(jsonb_build_object('method', 'cash', 'people', jsonb_build_array(jsonb_build_object('name', 'A', 'items', jsonb_build_array(jsonb_build_object('offering_id', o1))))));
  if a->>'pay_status' <> 'paid' then raise exception 'FAIL cash default paid'; end if;
  begin perform public.receipt_counter(5000); raise exception 'FAIL counter staff set the number';
  exception when raise_exception or insufficient_privilege then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.data_export(0); raise exception 'FAIL counter staff exported';
  exception when raise_exception or insufficient_privilege then if sqlerrm like 'FAIL%' then raise; end if; end;

  -- Custodian: next receipt number.
  perform set_config('request.jwt.claims', json_build_object('sub', cu, 'role', 'authenticated')::text, true);
  c := public.receipt_counter(null); mx := (c->>'min')::int;
  begin perform public.receipt_counter(mx - 1); raise exception 'FAIL used number accepted';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  c := public.receipt_counter(mx + 4520);
  a := public.create_receipt(jsonb_build_object('people', jsonb_build_array(jsonb_build_object('name', 'Book', 'items', jsonb_build_array(jsonb_build_object('offering_id', o1))))));
  if (select no from public.receipts where id = (a->>'id')::bigint) <> mx + 4520 then raise exception 'FAIL next number not used'; end if;

  -- Backup, remove, restore.
  ex := public.data_export(0);
  if ex->>'format' <> 'temple-counter-backup' or jsonb_array_length(ex->'receipts') = 0 then raise exception 'FAIL export'; end if;
  select count(*) into nr0 from public.receipts where temple_id = t1;
  perform set_config('request.jwt.claims', '', true);
  perform public.temple_reset(t1, true, true, false, cu);
  if exists (select 1 from public.receipts where temple_id = t1) or exists (select 1 from public.day_money where temple_id = t1) then raise exception 'FAIL reset left receipts'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', cu, 'role', 'authenticated')::text, true);
  part := ex - 'receipts' || jsonb_build_object('receipts', ex->'receipts');
  imp := public.data_import(part);
  select count(*) into nr1 from public.receipts where temple_id = t1;
  if nr1 <> nr0 or (imp->>'added')::int <> nr0 then raise exception 'FAIL restore % of %', nr1, nr0; end if;
  imp := public.data_import(part);
  if (imp->>'added')::int <> 0 or (imp->>'skipped')::int <> nr0 then raise exception 'FAIL restore twice added again'; end if;
  if (select sum(n) from public.day_money where temple_id = t1) <> (select count(*) from public.receipts where temple_id = t1 and status = 'active') then raise exception 'FAIL totals after restore'; end if;
  c := public.receipt_counter(null);
  if (c->>'next')::int <> mx + 4521 then raise exception 'FAIL counter after restore %', c; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', co, 'role', 'authenticated')::text, true);
  begin perform public.data_import(part); raise exception 'FAIL counter staff imported';
  exception when raise_exception or insufficient_privilege then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', '', true);
  delete from public.profiles where user_id = co; delete from auth.users where id = co;
end $$;
-- Only the server may remove data.
do $$ begin
  if has_function_privilege('authenticated', 'public.temple_reset(bigint, boolean, boolean, boolean, uuid)', 'execute') then raise exception 'FAIL temple_reset open to staff'; end if;
  if has_function_privilege('anon', 'public.data_export(bigint)', 'execute') then raise exception 'FAIL export open to anon'; end if;
end $$;
select 'ALL CHECKS PASSED (with 0007)' as result;
