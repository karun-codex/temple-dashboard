-- Amount adjustment on a receipt: + (an earlier balance taken now) or - (a reduction), with a required reason.
-- Stored on the receipt (adjust in paise, adjust_note), included in the total and in the money totals, and shown
-- as its own "Adjustment" line in the offering report. Re-creates create_receipt, count_receipt, receipt_out and
-- report_staff from 0001/0004 with only these additions. Safe to run twice.
alter table public.receipts add column if not exists adjust int not null default 0;
alter table public.receipts add column if not exists adjust_note text check (adjust_note is null or length(adjust_note) <= 120);

create or replace function app.count_receipt(r public.receipts, sign int) returns void language plpgsql security definer set search_path = '' as $$
declare pe jsonb; it jsonb; k text; nm text; nml text; q int; amt bigint; cday date := (r.created_at at time zone 'Asia/Kolkata')::date; b char(1); d date;
begin
  for pe in select * from jsonb_array_elements(r.people) loop
    for it in select * from jsonb_array_elements(pe->'i') loop
      q := (it->>1)::int; amt := q::bigint * (it->>2)::int;
      if it->>0 is null then k := 'x:' || (it->>3); nm := it->>3; nml := '';
      else k := it->>0; select o.name, o.name_ml into nm, nml from public.offerings o where o.id = (it->>0)::bigint; end if;
      foreach b in array array['c', 'p'] loop
        d := case b when 'c' then cday else r.puja_date end;
        insert into public.day_counts as c (temple_id, basis, day, okey, name, name_ml, qty, n, amount)
          values (r.temple_id, b, d, k, nm, coalesce(nml, ''), sign * q, sign, sign * amt)
          on conflict (temple_id, basis, day, okey) do update set qty = c.qty + excluded.qty, n = c.n + excluded.n, amount = c.amount + excluded.amount;
      end loop;
    end loop;
  end loop;
  -- The adjustment is its own line in the offering report, so offerings + adjustment = money collected.
  if coalesce(r.adjust, 0) <> 0 then
    foreach b in array array['c', 'p'] loop
      d := case b when 'c' then cday else r.puja_date end;
      insert into public.day_counts as c (temple_id, basis, day, okey, name, name_ml, qty, n, amount)
        values (r.temple_id, b, d, 'adj', 'Adjustment', 'ക്രമീകരണം', sign, sign, sign * r.adjust)
        on conflict (temple_id, basis, day, okey) do update set qty = c.qty + excluded.qty, n = c.n + excluded.n, amount = c.amount + excluded.amount;
    end loop;
  end if;
  insert into public.day_money as m (temple_id, day, user_id, method, pay_status, n, amount, people)
    values (r.temple_id, cday, coalesce(r.created_by, '00000000-0000-0000-0000-000000000000'), r.method, r.pay_status, sign, sign * r.total, sign * jsonb_array_length(r.people))
    on conflict (temple_id, day, user_id, method, pay_status) do update set n = m.n + excluded.n, amount = m.amount + excluded.amount, people = m.people + excluded.people;
end $$;

create or replace function public.create_receipt(body jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me public.profiles; tid bigint; pd date; meth text; paid boolean; ph text; pe jsonb; it jsonb; o public.offerings;
  people jsonb := '[]'; items jsonb; total bigint := 0; q int; pr int; nm text; pos int := 0; f smallint; num int; r public.receipts; adj bigint := 0; anote text;
begin
  me := app.need('counter'); tid := me.temple_id;
  pd := coalesce(nullif(body->>'puja_date', '')::date, app.today());
  if pd < app.today() - 1 or pd > app.today() + 400 then raise exception 'Please pick a puja date from today.'; end if;
  meth := coalesce(nullif(body->>'method', ''), 'cash');
  if meth not in ('cash', 'upi', 'card', 'online') then meth := 'cash'; end if;
  paid := meth in ('cash', 'card') or (meth = 'upi' and coalesce((body->>'paid')::boolean, false));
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

create or replace function app.receipt_out(r public.receipts) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'code', app.receipt_code(r, t.settings #>> '{receipt,prefix}'), 'puja_date', r.puja_date,
    'created_at', to_char(r.created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS'),
    'total', r.total, 'adjust', coalesce(r.adjust, 0), 'adjust_note', coalesce(r.adjust_note, ''), 'method', r.method, 'pay_status', r.pay_status, 'status', r.status, 'phone', r.phone,
    'verified_at', r.verified_at, 'paid_at', r.paid_at, 'cancel_reason', coalesce(r.cancel_reason, ''), 'token', r.token,
    'by', (select p.name from public.profiles p where p.user_id = r.created_by),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('name', pe->>'n', 'star', (pe->>'s')::int, 'items',
        (select coalesce(jsonb_agg(case when it->>0 is null then
            jsonb_build_object('offering_id', null, 'name', it->>3, 'name_ml', '', 'deity', '', 'price', (it->>2)::int, 'qty', (it->>1)::int,
              'amount', (it->>1)::int * (it->>2)::int, 'print_mode', coalesce(it->>4, 'combined'))
          else jsonb_build_object('offering_id', (it->>0)::bigint, 'name', o.name, 'name_ml', o.name_ml, 'deity', coalesce(d.name, ''),
              'price', (it->>2)::int, 'qty', (it->>1)::int, 'amount', (it->>1)::int * (it->>2)::int, 'print_mode', o.print_mode) end order by k), '[]')
         from jsonb_array_elements(pe->'i') with ordinality as x(it, k)
         left join public.offerings o on o.id = (it->>0)::bigint
         left join public.deities d on d.id = o.deity_id)) order by pk), '[]')
      from jsonb_array_elements(r.people) with ordinality as y(pe, pk)))
  from public.temples t where t.id = r.temple_id
$$;

create or replace function public.report_staff(d_from date, d_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles; res jsonb;
begin
  me := app.need('manager');
  if d_to < d_from or d_to - d_from > 366 then raise exception 'Please pick up to one year.'; end if;
  with m as (
    select user_id, sum(n)::int n, sum(amount)::bigint amount,
      coalesce(sum(amount) filter (where pay_status = 'paid'), 0)::bigint paid,
      coalesce(sum(amount) filter (where pay_status = 'pending'), 0)::bigint pending,
      coalesce(sum(n) filter (where pay_status = 'pending'), 0)::int pending_n,
      coalesce(sum(amount) filter (where pay_status = 'paid' and method = 'cash'), 0)::bigint cash,
      coalesce(sum(amount) filter (where pay_status = 'paid' and method = 'upi'), 0)::bigint upi,
      coalesce(sum(amount) filter (where pay_status = 'paid' and method in ('card', 'online')), 0)::bigint online,
      coalesce(sum(people), 0)::int people
    from public.day_money where temple_id = me.temple_id and day between d_from and d_to group by user_id),
  c as (
    select created_by user_id, count(*)::int cancelled, sum(total)::bigint cancelled_amount from public.receipts
    where temple_id = me.temple_id and status = 'cancelled'
      and created_at >= (d_from::timestamp at time zone 'Asia/Kolkata') and created_at < ((d_to + 1)::timestamp at time zone 'Asia/Kolkata')
    group by created_by),
  a as (
    select created_by user_id, sum(adjust)::bigint adjust, count(*)::int adjust_n from public.receipts
    where temple_id = me.temple_id and status = 'active' and adjust <> 0
      and created_at >= (d_from::timestamp at time zone 'Asia/Kolkata') and created_at < ((d_to + 1)::timestamp at time zone 'Asia/Kolkata')
    group by created_by),
  u as (select user_id from m where n <> 0 union select user_id from c)
  select jsonb_build_object('from', d_from, 'to', d_to, 'staff', coalesce(jsonb_agg(jsonb_build_object(
      'uid', u.user_id, 'name', coalesce(case when p.is_support then 'Platform support' else p.name end, 'Removed member'),
      'role', p.role, 'active', coalesce(p.active, false),
      'n', coalesce(m.n, 0), 'amount', coalesce(m.amount, 0), 'paid', coalesce(m.paid, 0), 'pending', coalesce(m.pending, 0),
      'pending_n', coalesce(m.pending_n, 0), 'cash', coalesce(m.cash, 0), 'upi', coalesce(m.upi, 0), 'online', coalesce(m.online, 0),
      'people', coalesce(m.people, 0), 'adjust', coalesce(a.adjust, 0), 'adjust_n', coalesce(a.adjust_n, 0), 'cancelled', coalesce(c.cancelled, 0), 'cancelled_amount', coalesce(c.cancelled_amount, 0))
      order by coalesce(m.amount, 0) desc), '[]'))
  into res
  from u left join m on m.user_id is not distinct from u.user_id left join c on c.user_id is not distinct from u.user_id left join a on a.user_id is not distinct from u.user_id
  left join public.profiles p on p.user_id = u.user_id and p.temple_id = me.temple_id;
  return res;
end $$;

revoke all on function app.receipt_out(public.receipts), app.count_receipt(public.receipts, int) from public, anon, authenticated;
revoke all on function public.create_receipt(jsonb), public.report_staff(date, date) from public, anon;
grant execute on function public.create_receipt(jsonb), public.report_staff(date, date) to authenticated;
