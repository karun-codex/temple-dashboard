-- 0007: counter clean-up and data safety. Safe to run twice.
-- 1. create_receipt (copied from 0006): only a manager or custodian may adjust the amount; a cash/card receipt can be
--    saved as not paid ('paid': false) when it is sent on WhatsApp to confirm before the money is taken.
-- 2. receipt_counter: see and set the next receipt number (to continue an existing receipt book).
-- 3. data_export / data_import: a backup file of the temple's data, and putting it back (nothing is overwritten).
-- 4. temple_reset: removes test data. Server only (api/sb.js checks the custodian's password and typed confirmation).

create or replace function public.create_receipt(body jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me public.profiles; tid bigint; pd date; meth text; paid boolean; ph text; pe jsonb; it jsonb; o public.offerings;
  people jsonb := '[]'; items jsonb; total bigint := 0; q int; pr int; nm text; pos int := 0; f smallint; num int; r public.receipts; adj bigint := 0; anote text;
begin
  me := app.need('counter'); tid := me.temple_id;
  pd := coalesce(nullif(body->>'puja_date', '')::date, app.today());
  if pd < app.today() - 1 or pd > app.today() + 400 then raise exception 'Please pick a puja date from today.'; end if;
  meth := coalesce(nullif(body->>'method', ''), 'cash');
  if meth not in ('cash', 'upi', 'card', 'online') then meth := 'cash'; end if;
  -- 'paid': false keeps a cash/card receipt as not paid (sent on WhatsApp to confirm first, money later).
  paid := meth <> 'online' and coalesce((body->>'paid')::boolean, meth in ('cash', 'card'));
  ph := right(regexp_replace(coalesce(body->>'phone', ''), '\D', '', 'g'), 10);
  if meth = 'online' and length(ph) < 10 then raise exception 'Add a phone number to send the payment link.'; end if;
  if jsonb_typeof(body->'people') <> 'array' or jsonb_array_length(body->'people') = 0 then raise exception 'Add at least one name.'; end if;
  if jsonb_array_length(body->'people') > 60 then raise exception 'Too many names on one receipt.'; end if;
  perform set_config('app.trusted', 'on', true);
  for pe in select * from jsonb_array_elements(body->'people') loop
    pos := pos + 1;
    if jsonb_array_length(coalesce(pe->'items', '[]')) = 0 then continue; end if;
    nm := left(btrim(coalesce(pe->>'name', '')), 120);
    if nm = '' then raise exception 'Name % is empty.', pos; end if;
    items := '[]';
    for it in select * from jsonb_array_elements(pe->'items') loop
      q := greatest(1, least(999, coalesce((it->>'qty')::int, 1)));
      if it ? 'offering_id' and it->>'offering_id' is not null then
        select * into o from public.offerings where id = (it->>'offering_id')::bigint and temple_id = tid and active;
        if o.id is null then raise exception 'One of the offerings is no longer on the list.'; end if;
        items := items || jsonb_build_array(jsonb_build_array(o.id, q, o.price));
        update public.offerings set uses = uses + q where id = o.id;
        pr := o.price;
      else
        pr := round(coalesce((it->>'price')::numeric, 0) * 100);
        if pr < 0 or pr > 100000000 then raise exception 'Please check the amount.'; end if;
        items := items || jsonb_build_array(jsonb_build_array(null, q, pr, left(btrim(coalesce(it->>'name', 'Offering')), 160),
          case when it->>'print_mode' = 'separate' then 'separate' else 'combined' end));
      end if;
      total := total + q::bigint * pr;
    end loop;
    people := people || jsonb_build_array(jsonb_build_object('n', nm, 's', greatest(0, least(27, coalesce((pe->>'star')::int, 0))), 'i', items));
  end loop;
  if jsonb_array_length(people) = 0 then raise exception 'Add at least one offering.'; end if;
  -- Adjustment (rupees, + or -): an earlier balance taken now, or a reduction. A reason is required.
  adj := round(coalesce(nullif(body->>'adjust', '')::numeric, 0) * 100);
  if adj <> 0 then
    if app.rank(me.role) < 2 then raise exception 'Only the manager or custodian can adjust the amount.'; end if;
    if abs(adj) > 10000000 then raise exception 'The adjustment is too large.'; end if;
    anote := left(btrim(coalesce(body->>'adjust_note', '')), 120);
    if anote = '' then raise exception 'Please write why the amount is adjusted.'; end if;
    if total + adj < 0 then raise exception 'The reduction cannot be more than the total.'; end if;
    total := total + adj;
  end if;
  f := app.fy_of(app.today());
  insert into public.counters (temple_id, fy, last) values (tid, f, 0) on conflict do nothing;
  update public.counters set last = last + 1 where temple_id = tid and fy = f returning last into num;
  insert into public.receipts (temple_id, fy, no, puja_date, created_by, method, pay_status, total, phone, token, paid_at, people, adjust, adjust_note)
    values (tid, f, num, pd, me.user_id, meth, case when paid then 'paid' else 'pending' end, total, ph,
            replace(gen_random_uuid()::text, '-', ''), case when paid then now() end, people, adj, anote)
    returning * into r;
  perform app.count_receipt(r, 1);
  return app.receipt_out(r);
end $$;


create or replace function public.receipt_counter(set_next int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.profiles; f smallint := app.fy_of(app.today()); cur int; mx int; pre text;
begin
  me := app.need('manager');
  select last into cur from public.counters where temple_id = me.temple_id and fy = f;
  select coalesce(max(no), 0) into mx from public.receipts where temple_id = me.temple_id and fy = f;
  if set_next is not null then
    perform app.need('custodian');
    if set_next < 1 or set_next > 99999999 then raise exception 'Please check the number.'; end if;
    if set_next <= mx then raise exception 'Receipt number % is already used this year. Use % or more.', set_next, mx + 1; end if;
    insert into public.counters (temple_id, fy, last) values (me.temple_id, f, set_next - 1)
      on conflict (temple_id, fy) do update set last = excluded.last;
    cur := set_next - 1;
    insert into public.audit (temple_id, user_id, action, ref) values (me.temple_id, me.user_id, 'receipt_start', set_next::text);
  end if;
  select settings #>> '{receipt,prefix}' into pre from public.temples where id = me.temple_id;
  return jsonb_build_object('fy', f, 'next', coalesce(cur, 0) + 1, 'min', mx + 1, 'sample', app.receipt_code(f, coalesce(cur, 0) + 1, pre));
end $$;

-- Backup: called again with the last receipt id until 'next' is null (1000 receipts a call).
create or replace function public.data_export(after_id bigint default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles; rs jsonb; n int; last_id bigint; res jsonb;
begin
  me := app.need('manager');
  select coalesce(jsonb_agg(to_jsonb(x) - 'temple_id' order by x.id), '[]'), count(*), max(x.id) into rs, n, last_id
    from (select * from public.receipts where temple_id = me.temple_id and id > coalesce(after_id, 0) order by id limit 1000) x;
  res := jsonb_build_object('receipts', rs, 'next', case when n = 1000 then last_id end);
  if coalesce(after_id, 0) = 0 then
    res := res || (select jsonb_build_object('format', 'temple-counter-backup', 'version', 1,
      'made_at', to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI'), 'temple', jsonb_build_object('slug', t.slug, 'name', t.name),
      'settings', t.settings,
      'deities', (select coalesce(jsonb_agg(to_jsonb(d) - 'temple_id' order by d.id), '[]') from public.deities d where d.temple_id = t.id),
      'offerings', (select coalesce(jsonb_agg(to_jsonb(o) - 'temple_id' order by o.id), '[]') from public.offerings o where o.temple_id = t.id),
      'expenses', (select coalesce(jsonb_agg(to_jsonb(e) - 'temple_id' order by e.id), '[]') from public.expenses e where e.temple_id = t.id),
      'counters', (select coalesce(jsonb_agg(jsonb_build_object('fy', c.fy, 'last', c.last)), '[]') from public.counters c where c.temple_id = t.id))
      from public.temples t where t.id = me.temple_id);
  end if;
  return res;
end $$;

-- Restore: adds what is missing and never overwrites. Offerings and gods are matched by name; a receipt whose
-- number (year + no) is already there is skipped, and so is an expense that is already there. Receipts come in
-- parts (the app sends 300 at a time, each call with the offerings and gods lists so their ids can be matched).
create or replace function public.data_import(body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.profiles; tid bigint; x jsonb; dmap jsonb := '{}'; omap jsonb := '{}'; nid bigint; r public.receipts;
  pe jsonb; it jsonb; ppl jsonb; items jsonb; added int := 0; skipped int := 0; eadded int := 0; tok text; ref text; cb uuid;
begin
  me := app.need('custodian'); tid := me.temple_id;
  if body->>'format' is distinct from 'temple-counter-backup' then raise exception 'This is not a backup file of this app.'; end if;
  if jsonb_array_length(coalesce(body->'receipts', '[]')) > 500 then raise exception 'Too many receipts in one part.'; end if;
  perform set_config('app.trusted', 'on', true);
  for x in select * from jsonb_array_elements(coalesce(body->'deities', '[]')) loop
    nid := null;
    select id into nid from public.deities where temple_id = tid and lower(name) = lower(x->>'name') order by id limit 1;
    if nid is null then
      insert into public.deities (temple_id, name, name_ml, sort, active)
        values (tid, left(coalesce(x->>'name', 'God'), 160), coalesce(x->>'name_ml', ''), coalesce((x->>'sort')::int, 0), coalesce((x->>'active')::boolean, true))
        returning id into nid;
    end if;
    dmap := dmap || jsonb_build_object(x->>'id', nid);
  end loop;
  for x in select * from jsonb_array_elements(coalesce(body->'offerings', '[]')) loop
    nid := null;
    select id into nid from public.offerings where temple_id = tid and lower(name) = lower(x->>'name') order by active desc, id limit 1;
    if nid is null then
      insert into public.offerings (temple_id, name, name_ml, price, print_mode, deity_id, category, needs_star, active, sort)
        values (tid, left(coalesce(x->>'name', 'Offering'), 160), coalesce(x->>'name_ml', ''), greatest(0, coalesce((x->>'price')::int, 0)),
          case when x->>'print_mode' = 'separate' then 'separate' else 'combined' end, (dmap->>(x->>'deity_id'))::bigint,
          coalesce(x->>'category', ''), coalesce((x->>'needs_star')::boolean, true), coalesce((x->>'active')::boolean, true), coalesce((x->>'sort')::int, 0))
        returning id into nid;
    end if;
    omap := omap || jsonb_build_object(x->>'id', nid);
  end loop;
  if jsonb_typeof(body->'settings') = 'object' then
    update public.temples set settings = settings || (body->'settings') where id = tid;
  end if;
  for x in select * from jsonb_array_elements(coalesce(body->'expenses', '[]')) loop
    if not exists (select 1 from public.expenses e where e.temple_id = tid and e.date = (x->>'date')::date and e.category = x->>'category'
                   and e.amount = (x->>'amount')::int and e.description = coalesce(x->>'description', '')) then
      insert into public.expenses (temple_id, date, category, description, amount, method, paid_to, created_by, created_at)
        values (tid, (x->>'date')::date, left(coalesce(x->>'category', 'Other'), 80), left(coalesce(x->>'description', ''), 300), (x->>'amount')::int,
          coalesce(x->>'method', 'cash'), left(coalesce(x->>'paid_to', ''), 120),
          (select p.user_id from public.profiles p where p.temple_id = tid and p.user_id::text = x->>'created_by'), coalesce((x->>'created_at')::timestamptz, now()));
      eadded := eadded + 1;
    end if;
  end loop;
  for x in select * from jsonb_array_elements(coalesce(body->'receipts', '[]')) loop
    if exists (select 1 from public.receipts where temple_id = tid and fy = (x->>'fy')::smallint and no = (x->>'no')::int) then
      skipped := skipped + 1; continue;
    end if;
    ppl := '[]';
    for pe in select * from jsonb_array_elements(x->'people') loop
      items := '[]';
      for it in select * from jsonb_array_elements(pe->'i') loop
        if it->>0 is null then items := items || jsonb_build_array(it);
        else
          nid := (omap->>(it->>0))::bigint;
          if nid is null then items := items || jsonb_build_array(jsonb_build_array(null, it->1, it->2, 'Offering', 'combined'));
          else
            items := items || jsonb_build_array(jsonb_build_array(nid, it->1, it->2));
            update public.offerings set uses = uses + (it->>1)::int where id = nid;
          end if;
        end if;
      end loop;
      ppl := ppl || jsonb_build_array(jsonb_set(pe, '{i}', items));
    end loop;
    tok := x->>'token';
    if tok is null or exists (select 1 from public.receipts where token = tok) then tok := replace(gen_random_uuid()::text, '-', ''); end if;
    ref := x->>'client_ref';
    if ref is not null and exists (select 1 from public.receipts where temple_id = tid and client_ref = ref) then ref := null; end if;
    cb := (select p.user_id from public.profiles p where p.temple_id = tid and p.user_id::text = x->>'created_by');
    insert into public.receipts (temple_id, fy, no, puja_date, created_at, created_by, method, pay_status, status, total, phone, token,
        verified_at, paid_at, cancel_reason, people, adjust, adjust_note, client_ref)
      values (tid, (x->>'fy')::smallint, (x->>'no')::int, (x->>'puja_date')::date, coalesce((x->>'created_at')::timestamptz, now()), cb,
        x->>'method', x->>'pay_status', coalesce(x->>'status', 'active'), (x->>'total')::int, coalesce(x->>'phone', ''), tok,
        (x->>'verified_at')::timestamptz, (x->>'paid_at')::timestamptz, x->>'cancel_reason', ppl, coalesce((x->>'adjust')::int, 0), x->>'adjust_note', ref)
      returning * into r;
    if r.status = 'active' then perform app.count_receipt(r, 1); end if;
    insert into public.counters (temple_id, fy, last) values (tid, r.fy, r.no)
      on conflict (temple_id, fy) do update set last = greatest(public.counters.last, excluded.last);
    added := added + 1;
  end loop;
  for x in select * from jsonb_array_elements(coalesce(body->'counters', '[]')) loop
    insert into public.counters (temple_id, fy, last) values (tid, (x->>'fy')::smallint, (x->>'last')::int)
      on conflict (temple_id, fy) do update set last = greatest(public.counters.last, excluded.last);
  end loop;
  if added + eadded > 0 then
    insert into public.audit (temple_id, user_id, action, ref) values (tid, me.user_id, 'data_import', added || ' receipts, ' || eadded || ' expenses');
  end if;
  return jsonb_build_object('added', added, 'skipped', skipped, 'expenses', eadded);
end $$;

-- Test data removal. Only the server calls this (service role), after checking the custodian's password.
create or replace function public.temple_reset(tid bigint, del_receipts boolean, del_expenses boolean, del_offerings boolean, by_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n_r int := 0; n_e int := 0; n_o int := 0;
begin
  if del_offerings and not del_receipts and exists (select 1 from public.receipts where temple_id = tid) then
    raise exception 'The offerings are on receipts. Remove the receipts too, or switch offerings off instead.';
  end if;
  perform set_config('app.trusted', 'on', true);
  if del_receipts then
    delete from public.payments where temple_id = tid;
    delete from public.receipts where temple_id = tid;
    get diagnostics n_r = row_count;
    delete from public.day_counts where temple_id = tid;
    delete from public.day_money where temple_id = tid;
    delete from public.counters where temple_id = tid;
    update public.offerings set uses = 0 where temple_id = tid;
  end if;
  if del_expenses then delete from public.expenses where temple_id = tid; get diagnostics n_e = row_count; end if;
  if del_offerings then
    update public.offerings set uses = 0 where temple_id = tid;
    delete from public.offerings where temple_id = tid; get diagnostics n_o = row_count;
    delete from public.deities where temple_id = tid;
  end if;
  insert into public.audit (temple_id, user_id, action, ref)
    values (tid, by_user, 'data_reset', n_r || ' receipts, ' || n_e || ' expenses, ' || n_o || ' offerings');
  return jsonb_build_object('receipts', n_r, 'expenses', n_e, 'offerings', n_o);
end $$;

revoke all on function public.create_receipt(jsonb), public.receipt_counter(int), public.data_export(bigint), public.data_import(jsonb) from public, anon;
grant execute on function public.create_receipt(jsonb), public.receipt_counter(int), public.data_export(bigint), public.data_import(jsonb) to authenticated;
revoke all on function public.temple_reset(bigint, boolean, boolean, boolean, uuid) from public, anon, authenticated;
grant execute on function public.temple_reset(bigint, boolean, boolean, boolean, uuid) to service_role;
