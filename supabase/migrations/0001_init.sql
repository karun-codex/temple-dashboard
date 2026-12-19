-- Temple Counter on Supabase: tables, security rules and the trusted functions.
-- Plan: docs/SUPABASE-PLAN.md. Money is in paise (integers). Dates are Asia/Kolkata.
--
-- Security model
-- * Every table has Row Level Security. The anon key can read NO table; it can only call
--   temple_by_host(), receipt_public() and receipt_verify(), which return one temple's public
--   look or one receipt for a valid token.
-- * A signed-in staff member belongs to exactly one temple (one Auth user per temple, see the plan
--   §3). app.my_temple() reads it from profiles, so switching a person off works at once.
-- * Receipts are only written through create_receipt / cancel_receipt / mark_paid, which check
--   the role, number the receipt and keep the daily totals right in one transaction.
-- * Tables with server-only data (invites, payment secrets) have RLS and no policies: only the
--   service_role key (kept in Vercel, never in the browser) can touch them.

create schema if not exists app;
grant usage on schema app to authenticated, anon, service_role;

-- ---------------------------------------------------------------- tables
create table public.temples (
  id bigint generated always as identity primary key,
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  name text not null check (length(name) between 1 and 160),
  status text not null default 'active' check (status in ('active', 'paused')),
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create table public.temple_domains (
  host text primary key check (host ~ '^([a-z0-9-]+\.)+[a-z]{2,}$'),
  temple_id bigint not null references public.temples on delete cascade
);
create index on public.temple_domains (temple_id);

create table public.profiles (
  user_id uuid primary key references auth.users on delete cascade,
  temple_id bigint not null references public.temples on delete cascade,
  name text not null,
  phone text not null,                         -- 10 digits, or 'support' for the hidden support member
  role text not null check (role in ('custodian', 'manager', 'counter')),
  active boolean not null default true,
  is_support boolean not null default false,
  invited boolean not null default true,       -- true until the invite link is used
  last_login timestamptz,
  created_at timestamptz not null default now(),
  unique (temple_id, phone)
);
create table public.platform_admins (
  user_id uuid primary key references auth.users on delete cascade,
  name text not null, email text not null unique
);

create table public.deities (
  id bigint generated always as identity primary key,
  temple_id bigint not null references public.temples on delete cascade,
  name text not null, name_ml text not null default '', sort int not null default 0, active boolean not null default true
);
create index on public.deities (temple_id);

create table public.offerings (
  id bigint generated always as identity primary key,
  temple_id bigint not null references public.temples on delete cascade,
  name text not null check (length(name) between 1 and 160),
  name_ml text not null default '',
  price int not null default 0 check (price >= 0),
  print_mode text not null default 'combined' check (print_mode in ('combined', 'separate')),
  deity_id bigint references public.deities on delete set null,
  category text not null default '',
  needs_star boolean not null default true,
  active boolean not null default true,
  sort int not null default 0,
  uses int not null default 0,
  created_at timestamptz not null default now()
);
create index on public.offerings (temple_id, active);

create table public.counters (
  temple_id bigint not null references public.temples on delete cascade,
  fy smallint not null, last int not null default 0,
  primary key (temple_id, fy)
);

-- One row per receipt. people = [{"n": name, "s": star, "i": [[offering_id, qty, price], ...]}]
-- A one-off offering is [null, qty, price, name, print_mode].
create table public.receipts (
  id bigint generated always as identity primary key,
  temple_id bigint not null references public.temples on delete cascade,
  fy smallint not null, no int not null,
  puja_date date not null,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users on delete set null,
  method text not null check (method in ('cash', 'upi', 'card', 'online')),
  pay_status text not null check (pay_status in ('paid', 'pending')),
  status text not null default 'active' check (status in ('active', 'cancelled')),
  total int not null,
  phone text not null default '',
  token text not null unique,
  verified_at timestamptz, paid_at timestamptz, cancel_reason text,
  people jsonb not null,
  unique (temple_id, fy, no)
);
create index receipts_created on public.receipts (temple_id, created_at);
create index receipts_puja on public.receipts (temple_id, puja_date);
create index receipts_phone on public.receipts (temple_id, phone) where phone <> '';

-- Small daily totals, kept forever (reports never scan old receipts).
-- basis 'c' = day the money was collected, 'p' = puja day. okey = offering id, or 'x:' || name.
create table public.day_counts (
  temple_id bigint not null references public.temples on delete cascade,
  basis char(1) not null check (basis in ('c', 'p')),
  day date not null, okey text not null,
  name text not null, name_ml text not null default '',
  qty int not null default 0, n int not null default 0, amount bigint not null default 0,
  primary key (temple_id, basis, day, okey)
);
-- Money by collected day, staff member, method and paid/pending.
create table public.day_money (
  temple_id bigint not null references public.temples on delete cascade,
  day date not null, user_id uuid not null, method text not null, pay_status text not null,
  n int not null default 0, amount bigint not null default 0, people int not null default 0,
  primary key (temple_id, day, user_id, method, pay_status)
);

create table public.expenses (
  id bigint generated always as identity primary key,
  temple_id bigint not null references public.temples on delete cascade,
  date date not null, category text not null, description text not null default '',
  amount int not null check (amount > 0), method text not null default 'cash', paid_to text not null default '',
  created_by uuid references auth.users on delete set null, created_at timestamptz not null default now()
);
create index on public.expenses (temple_id, date);

create table public.payments (
  id bigint generated always as identity primary key,
  temple_id bigint not null references public.temples on delete cascade,
  receipt_id bigint not null references public.receipts on delete cascade,
  provider text not null, order_id text, payment_id text, amount int not null, status text not null,
  created_at timestamptz not null default now(), updated_at timestamptz
);
create index on public.payments (order_id);

create table public.audit (
  id bigint generated always as identity primary key,
  temple_id bigint references public.temples on delete cascade,
  user_id uuid, action text not null, ref text not null default '', at timestamptz not null default now()
);
create index on public.audit (temple_id, at);

-- Months moved out of the database into gzip files (private bucket "archives").
create table public.archive_months (
  temple_id bigint not null references public.temples on delete cascade,
  month date not null, path text not null, rows int not null, bytes int not null,
  created_at timestamptz not null default now(),
  primary key (temple_id, month)
);

-- Server only (no policies).
create table public.invite_tokens (
  token_hash text primary key, user_id uuid not null references auth.users on delete cascade,
  temple_id bigint not null references public.temples on delete cascade, expires_at timestamptz not null
);
create table public.temple_secrets (
  temple_id bigint primary key references public.temples on delete cascade, sealed text not null
);

-- ---------------------------------------------------------------- helpers
create or replace function app.today() returns date language sql stable as
  $$ select (now() at time zone 'Asia/Kolkata')::date $$;
create or replace function app.fy_of(d date) returns smallint language sql immutable as
  $$ select (case when extract(month from d) >= 4 then extract(year from d) else extract(year from d) - 1 end)::smallint $$;

-- The signed-in person's profile, only if active. security definer: reads profiles without RLS.
create or replace function app.me() returns public.profiles language sql stable security definer set search_path = '' as
  $$ select p.* from public.profiles p where p.user_id = auth.uid() and p.active $$;
create or replace function app.my_temple() returns bigint language sql stable security definer set search_path = '' as
  $$ select p.temple_id from public.profiles p join public.temples t on t.id = p.temple_id
     where p.user_id = auth.uid() and p.active and (t.status = 'active' or p.is_support) $$;
create or replace function app.rank(r text) returns int language sql immutable as
  $$ select case r when 'custodian' then 3 when 'manager' then 2 when 'counter' then 1 else 0 end $$;
create or replace function app.my_rank() returns int language sql stable security definer set search_path = '' as
  $$ select coalesce(app.rank(p.role), 0) from public.profiles p join public.temples t on t.id = p.temple_id
     where p.user_id = auth.uid() and p.active and (t.status = 'active' or p.is_support) $$;
create or replace function app.is_platform() returns boolean language sql stable security definer set search_path = '' as
  $$ select exists (select 1 from public.platform_admins a where a.user_id = auth.uid()) $$;

-- Raises unless the caller is staff (of at least this role) of an active temple. Returns the profile.
create or replace function app.need(min_role text default 'counter') returns public.profiles
language plpgsql stable security definer set search_path = '' as $$
declare p public.profiles;
begin
  select * into p from app.me();
  if p.user_id is null or app.my_temple() is null then raise exception 'Please sign in.' using errcode = '28000'; end if;
  if app.rank(p.role) < app.rank(min_role) then raise exception 'You do not have permission for this.' using errcode = '42501'; end if;
  return p;
end $$;

-- ---------------------------------------------------------------- row level security
alter table public.temples enable row level security;
alter table public.temple_domains enable row level security;
alter table public.profiles enable row level security;
alter table public.platform_admins enable row level security;
alter table public.deities enable row level security;
alter table public.offerings enable row level security;
alter table public.counters enable row level security;
alter table public.receipts enable row level security;
alter table public.day_counts enable row level security;
alter table public.day_money enable row level security;
alter table public.expenses enable row level security;
alter table public.payments enable row level security;
alter table public.audit enable row level security;
alter table public.archive_months enable row level security;
alter table public.invite_tokens enable row level security;
alter table public.temple_secrets enable row level security;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated, public;
revoke all on all functions in schema app from anon, authenticated, public;
grant execute on all functions in schema app to authenticated;

-- Read: own temple only.
grant select on public.temples, public.temple_domains, public.profiles, public.deities, public.offerings,
  public.receipts, public.day_counts, public.day_money, public.expenses, public.audit, public.archive_months to authenticated;
create policy own_temple on public.temples for select to authenticated using (id = app.my_temple() or app.is_platform());
create policy own_domains on public.temple_domains for select to authenticated using (temple_id = app.my_temple() or app.is_platform());
create policy own_team on public.profiles for select to authenticated using (temple_id = app.my_temple() or app.is_platform());
create policy own_deities on public.deities for select to authenticated using (temple_id = app.my_temple());
create policy own_offerings on public.offerings for select to authenticated using (temple_id = app.my_temple());
create policy own_receipts on public.receipts for select to authenticated using (temple_id = app.my_temple());
create policy own_counts on public.day_counts for select to authenticated using (temple_id = app.my_temple() and app.my_rank() >= 2);
create policy own_money on public.day_money for select to authenticated using (temple_id = app.my_temple() and (app.my_rank() >= 2 or user_id = auth.uid()));
create policy own_expenses on public.expenses for select to authenticated using (temple_id = app.my_temple() and app.my_rank() >= 2);
create policy own_audit on public.audit for select to authenticated using (temple_id = app.my_temple() and app.my_rank() >= 3);
create policy own_archives on public.archive_months for select to authenticated using (temple_id = app.my_temple() and app.my_rank() >= 2);

-- Write: managers keep the offerings, deities and expenses of their own temple.
grant insert, update, delete on public.offerings, public.deities, public.expenses to authenticated;
create policy mgr_offerings on public.offerings for all to authenticated
  using (temple_id = app.my_temple() and app.my_rank() >= 2) with check (temple_id = app.my_temple() and app.my_rank() >= 2);
create policy mgr_deities on public.deities for all to authenticated
  using (temple_id = app.my_temple() and app.my_rank() >= 2) with check (temple_id = app.my_temple() and app.my_rank() >= 2);
create policy mgr_expenses on public.expenses for all to authenticated
  using (temple_id = app.my_temple() and app.my_rank() >= 2) with check (temple_id = app.my_temple() and app.my_rank() >= 2);
-- An offering that was used is switched off, not deleted, so old receipts keep its name.
create or replace function app.offering_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then new.uses := 0; return new; end if;
  if tg_op = 'DELETE' and old.uses > 0 then raise exception 'This offering is on receipts. Switch it off instead.'; end if;
  if tg_op = 'UPDATE' and (new.temple_id <> old.temple_id or new.uses <> old.uses) and current_setting('app.trusted', true) is distinct from 'on' then
    raise exception 'Not allowed.'; end if;
  return coalesce(new, old);
end $$;
create trigger offering_guard before insert or update or delete on public.offerings for each row execute function app.offering_guard();

-- ---------------------------------------------------------------- receipts
create or replace function app.receipt_code(fy int, no int, prefix text) returns text language sql immutable as
  $$ select coalesce(nullif(prefix, '') || '-', '') || lpad((fy % 100)::text, 2, '0') || lpad(((fy + 1) % 100)::text, 2, '0') || '-' || no $$;
create or replace function app.receipt_code(r public.receipts, prefix text) returns text language sql immutable as
  $$ select app.receipt_code(r.fy, r.no, prefix) $$;

-- The receipt as the app uses it (names, stars, items with names and print mode).
create or replace function app.receipt_out(r public.receipts) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'code', app.receipt_code(r, t.settings #>> '{receipt,prefix}'), 'puja_date', r.puja_date,
    'created_at', to_char(r.created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS'),
    'total', r.total, 'method', r.method, 'pay_status', r.pay_status, 'status', r.status, 'phone', r.phone,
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

-- Adds (sign 1) or removes (sign -1) a receipt from the daily totals.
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
  insert into public.day_money as m (temple_id, day, user_id, method, pay_status, n, amount, people)
    values (r.temple_id, cday, coalesce(r.created_by, '00000000-0000-0000-0000-000000000000'), r.method, r.pay_status, sign, sign * r.total, sign * jsonb_array_length(r.people))
    on conflict (temple_id, day, user_id, method, pay_status) do update set n = m.n + excluded.n, amount = m.amount + excluded.amount, people = m.people + excluded.people;
end $$;

-- body: {puja_date, method, paid, phone, people: [{name, star, items: [{offering_id, qty} | {name, price (rupees), qty, print_mode}]}]}
create or replace function public.create_receipt(body jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me public.profiles; tid bigint; pd date; meth text; paid boolean; ph text; pe jsonb; it jsonb; o public.offerings;
  people jsonb := '[]'; items jsonb; total bigint := 0; q int; pr int; nm text; pos int := 0; f smallint; num int; r public.receipts;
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
  f := app.fy_of(app.today());
  insert into public.counters (temple_id, fy, last) values (tid, f, 0) on conflict do nothing;
  update public.counters set last = last + 1 where temple_id = tid and fy = f returning last into num;
  insert into public.receipts (temple_id, fy, no, puja_date, created_by, method, pay_status, total, phone, token, paid_at, people)
    values (tid, f, num, pd, me.user_id, meth, case when paid then 'paid' else 'pending' end, total, ph,
            replace(gen_random_uuid()::text, '-', ''), case when paid then now() end, people)
    returning * into r;
  perform app.count_receipt(r, 1);
  return app.receipt_out(r);
end $$;

create or replace function public.cancel_receipt(rid bigint, reason text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me public.profiles; r public.receipts;
begin
  me := app.need('manager');
  if btrim(coalesce(reason, '')) = '' then raise exception 'Please give a short reason.'; end if;
  select * into r from public.receipts where id = rid and temple_id = me.temple_id for update;
  if r.id is null then raise exception 'Receipt not found.'; end if;
  if r.status = 'cancelled' then return app.receipt_out(r); end if;
  perform app.count_receipt(r, -1);
  update public.receipts set status = 'cancelled', cancel_reason = left(reason, 200) where id = rid returning * into r;
  insert into public.audit (temple_id, user_id, action, ref) values (r.temple_id, me.user_id, 'receipt_cancel', r.id::text);
  return app.receipt_out(r);
end $$;

create or replace function public.mark_paid(rid bigint, pay_method text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me public.profiles; r public.receipts;
begin
  me := app.need('counter');
  select * into r from public.receipts where id = rid and temple_id = me.temple_id for update;
  if r.id is null then raise exception 'Receipt not found.'; end if;
  if r.pay_status = 'paid' or r.status <> 'active' then return app.receipt_out(r); end if;
  perform app.count_receipt(r, -1);
  update public.receipts set pay_status = 'paid', paid_at = now(),
    method = case when pay_method in ('cash', 'upi', 'card', 'online') then pay_method else method end
    where id = rid returning * into r;
  perform app.count_receipt(r, 1);
  return app.receipt_out(r);
end $$;

-- Search and lists.
create or replace function public.receipts_list(q text default '', on_date date default null, basis text default 'c',
  only_pending boolean default false, page int default 1) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles; d date := coalesce(on_date, app.today()); qq text := btrim(coalesce(q, '')); digits text; res jsonb; per int := 50;
begin
  me := app.need('counter');
  digits := regexp_replace(qq, '\D', '', 'g');
  with hit as (
    select r.* from public.receipts r where r.temple_id = me.temple_id and (
      case when qq = '' then (case when basis = 'p' then r.puja_date = d else r.created_at >= (d::timestamp at time zone 'Asia/Kolkata') and r.created_at < ((d + 1)::timestamp at time zone 'Asia/Kolkata') end)
      when length(digits) >= 6 then r.phone like '%' || right(digits, 10) || '%'
      when qq ~ '\d+\s*$' and length(digits) < 6 then r.no = (substring(qq from '(\d+)\s*$'))::int
      else exists (select 1 from jsonb_array_elements(r.people) pe where pe->>'n' ilike '%' || qq || '%') end)
      and (not only_pending or (r.pay_status = 'pending' and r.status = 'active'))
    order by r.id desc limit per + 1 offset (greatest(page, 1) - 1) * per)
  select jsonb_build_object('receipts', coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'code', app.receipt_code(h.fy, h.no, t.settings #>> '{receipt,prefix}'),
      'puja_date', h.puja_date, 'created_at', to_char(h.created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS'), 'total', h.total,
      'method', h.method, 'pay_status', h.pay_status, 'status', h.status, 'phone', h.phone, 'verified_at', h.verified_at,
      'names', (select jsonb_agg(pe->>'n') from jsonb_array_elements(h.people) pe)) order by h.id desc) filter (where h.rn <= per), '[]'),
    'more', count(*) > per, 'page', greatest(page, 1))
  into res
  from (select hit.*, row_number() over (order by hit.id desc) rn from hit) h, public.temples t where t.id = me.temple_id;
  return coalesce(res, jsonb_build_object('receipts', '[]'::jsonb, 'more', false, 'page', greatest(page, 1)));
end $$;

create or replace function public.receipt_get(rid bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles; r public.receipts;
begin
  me := app.need('counter');
  select * into r from public.receipts where id = rid and temple_id = me.temple_id;
  if r.id is null then raise exception 'Receipt not found.'; end if;
  return app.receipt_out(r);
end $$;

-- Earlier names and stars for a phone number (counter recall).
create or replace function public.people_recall(phone text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles; ph text := right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 10);
begin
  me := app.need('counter');
  if length(ph) < 10 then return '[]'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('name', x.n, 'star', x.s)), '[]') from (
    select distinct on (lower(pe->>'n')) pe->>'n' n, (pe->>'s')::int s, r.id
    from public.receipts r, jsonb_array_elements(r.people) pe
    where r.temple_id = me.temple_id and r.phone = ph order by lower(pe->>'n'), r.id desc limit 12) x);
end $$;

-- ---------------------------------------------------------------- reports
create or replace function public.report_summary(d_from date, d_to date, basis text default 'c') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles; b char(1) := case when basis = 'p' then 'p' else 'c' end; mine boolean; res jsonb;
begin
  me := app.need('counter');
  if d_to < d_from or d_to - d_from > 366 then raise exception 'Please pick up to one year.'; end if;
  mine := app.rank(me.role) < 2;
  if not mine then
    select jsonb_build_object('from', d_from, 'to', d_to, 'basis', case b when 'p' then 'puja' else 'collected' end, 'only_mine', false,
      'offerings', (select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'name_ml', x.name_ml, 'qty', x.qty, 'n', x.n, 'amount', x.amount) order by x.qty desc), '[]')
        from (select max(name) name, max(name_ml) name_ml, sum(qty)::int qty, sum(n)::int n, sum(amount)::bigint amount from public.day_counts
              where temple_id = me.temple_id and day_counts.basis = b and day between d_from and d_to group by okey having sum(qty) <> 0) x),
      'methods', (select coalesce(jsonb_agg(jsonb_build_object('method', method, 'pay_status', pay_status, 'n', n, 'amount', amount)), '[]')
        from (select method, pay_status, sum(n)::int n, sum(amount)::bigint amount from public.day_money
              where temple_id = me.temple_id and day between d_from and d_to group by 1, 2 having sum(n) <> 0) m),
      'staff', (select coalesce(jsonb_agg(jsonb_build_object('uid', s.user_id, 'name', p.name, 'method', s.method, 'n', s.n, 'amount', s.amount)), '[]')
        from (select user_id, method, sum(n)::int n, sum(amount)::bigint amount from public.day_money
              where temple_id = me.temple_id and day between d_from and d_to and pay_status = 'paid' group by 1, 2 having sum(n) <> 0) s
        left join public.profiles p on p.user_id = s.user_id),
      'totals', (select jsonb_build_object('receipts', coalesce(sum(n), 0), 'amount', coalesce(sum(amount), 0),
          'pending', coalesce(sum(amount) filter (where pay_status = 'pending'), 0), 'people', coalesce(sum(people), 0), 'cancelled', 0,
          'expenses', (select coalesce(sum(amount), 0) from public.expenses where temple_id = me.temple_id and date between d_from and d_to))
        from public.day_money where temple_id = me.temple_id and day between d_from and d_to))
    into res;
    return res;
  end if;
  -- Counter staff: only their own receipts, from the receipts themselves (one person, small).
  with rs as (select * from public.receipts r where r.temple_id = me.temple_id and r.created_by = me.user_id and r.status = 'active'
      and (case when b = 'p' then r.puja_date between d_from and d_to
           else r.created_at >= (d_from::timestamp at time zone 'Asia/Kolkata') and r.created_at < ((d_to + 1)::timestamp at time zone 'Asia/Kolkata') end)),
    items as (select coalesce(o.name, it->>3) name, coalesce(o.name_ml, '') name_ml, (it->>1)::int qty, (it->>1)::int * (it->>2)::int amount
      from rs, jsonb_array_elements(rs.people) pe, jsonb_array_elements(pe->'i') it left join public.offerings o on o.id = (it->>0)::bigint)
  select jsonb_build_object('from', d_from, 'to', d_to, 'basis', case b when 'p' then 'puja' else 'collected' end, 'only_mine', true,
    'offerings', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'name_ml', name_ml, 'qty', qty, 'n', n, 'amount', amount) order by qty desc), '[]')
       from (select name, max(name_ml) name_ml, sum(qty)::int qty, count(*)::int n, sum(amount)::bigint amount from items group by name) g),
    'methods', (select coalesce(jsonb_agg(jsonb_build_object('method', method, 'pay_status', pay_status, 'n', n, 'amount', amount)), '[]')
       from (select method, pay_status, count(*)::int n, sum(total)::bigint amount from rs group by 1, 2) m),
    'staff', (select coalesce(jsonb_agg(jsonb_build_object('uid', me.user_id, 'name', me.name, 'method', method, 'n', n, 'amount', amount)), '[]')
       from (select method, count(*)::int n, sum(total)::bigint amount from rs where pay_status = 'paid' group by 1) s),
    'totals', jsonb_build_object('receipts', (select count(*) from rs), 'amount', (select coalesce(sum(total), 0) from rs),
       'pending', (select coalesce(sum(total), 0) from rs where pay_status = 'pending'),
       'people', (select coalesce(sum(jsonb_array_length(people)), 0) from rs), 'cancelled', 0, 'expenses', null))
  into res;
  return res;
end $$;

-- What the priest needs for a puja day: each offering with the names and stars.
create or replace function public.priest_list(on_date date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles;
begin
  me := app.need('counter');
  return jsonb_build_object('date', on_date, 'groups', (select coalesce(jsonb_agg(g order by g->>'name'), '[]') from (
    select jsonb_build_object('name', name, 'name_ml', max(name_ml), 'qty', sum(qty),
      'entries', jsonb_agg(jsonb_build_object('person', person, 'star', star, 'qty', qty, 'deity', deity, 'no', code) order by rid, pk)) g, name
    from (select coalesce(o.name, it->>3) name, coalesce(o.name_ml, '') name_ml, (it->>1)::int qty, pe->>'n' person, (pe->>'s')::int star,
            coalesce(d.name, '') deity, app.receipt_code(r, t.settings #>> '{receipt,prefix}') code, r.id rid, pk
          from public.receipts r join public.temples t on t.id = r.temple_id,
            jsonb_array_elements(r.people) with ordinality y(pe, pk), jsonb_array_elements(pe->'i') it
            left join public.offerings o on o.id = (it->>0)::bigint left join public.deities d on d.id = o.deity_id
          where r.temple_id = me.temple_id and r.puja_date = on_date and r.status = 'active') e
    group by name) x));
end $$;

create or replace function public.report_month(month_start date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles; m0 date := date_trunc('month', month_start)::date; m1 date := (date_trunc('month', month_start) + interval '1 month')::date;
begin
  me := app.need('manager');
  return jsonb_build_object('month', to_char(m0, 'YYYY-MM'),
    'income', (select coalesce(jsonb_agg(jsonb_build_object('d', day, 'amount', amount, 'n', n) order by day), '[]') from (
      select day, sum(amount)::bigint amount, sum(n)::int n from public.day_money where temple_id = me.temple_id and pay_status = 'paid' and day >= m0 and day < m1 group by day having sum(n) <> 0) i),
    'expenses', (select coalesce(jsonb_agg(jsonb_build_object('d', date, 'amount', amount) order by date), '[]') from (
      select date, sum(amount)::bigint amount from public.expenses where temple_id = me.temple_id and date >= m0 and date < m1 group by date) e),
    'categories', (select coalesce(jsonb_agg(jsonb_build_object('category', category, 'amount', amount, 'n', n) order by amount desc), '[]') from (
      select category, sum(amount)::bigint amount, count(*)::int n from public.expenses where temple_id = me.temple_id and date >= m0 and date < m1 group by category) c));
end $$;

-- ---------------------------------------------------------------- public (anon key)
-- The look of the temple at this address: no staff, no money, no secrets.
create or replace function public.temple_by_host(host text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', t.id, 'slug', t.slug, 'name', t.name, 'status', t.status,
    'settings', t.settings - 'expense_categories')
  from public.temples t
  where t.id = coalesce((select d.temple_id from public.temple_domains d where d.host = lower(regexp_replace(temple_by_host.host, '^www\.', ''))),
                        (select x.id from public.temples x where x.slug = split_part(lower(temple_by_host.host), '.', 1)))
$$;

-- One receipt for its link token (devotee page). Only receipts still in the database (3 months).
create or replace function public.receipt_public(tok text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('receipt', app.receipt_out(r) - 'by' - 'token' - 'phone', 'temple',
      jsonb_build_object('name', t.name, 'settings', jsonb_build_object('name_ml', t.settings->>'name_ml', 'place', t.settings->>'place',
        'logo', t.settings->>'logo', 'phone', t.settings->>'phone', 'theme', t.settings->'theme', 'payments',
        jsonb_build_object('upi_vpa', t.settings #>> '{payments,upi_vpa}', 'upi_name', t.settings #>> '{payments,upi_name}',
                           'razorpay_on', coalesce((t.settings #>> '{payments,razorpay_on}')::boolean, false)))))
  from public.receipts r join public.temples t on t.id = r.temple_id
  where length(tok) between 20 and 64 and r.token = tok
$$;
create or replace function public.receipt_verify(tok text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.receipts set verified_at = now() where token = tok and verified_at is null and status = 'active' and length(tok) between 20 and 64;
  return found or exists (select 1 from public.receipts where token = tok and verified_at is not null);
end $$;

-- ---------------------------------------------------------------- settings and team (signed in)
create or replace function public.save_settings(body jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me public.profiles; s jsonb; allowed text[] := array['name_ml','short','caption','caption_ml','phone','address','place','logo','hero','ui_lang','theme','receipt','expense_categories'];
  k text;
begin
  me := app.need('manager');
  select settings into s from public.temples where id = me.temple_id for update;
  foreach k in array allowed loop if body ? k then s := jsonb_set(s, array[k], body->k, true); end if; end loop;
  if body ? 'name' then
    if btrim(body->>'name') = '' then raise exception 'The temple name cannot be empty.'; end if;
    update public.temples set name = left(btrim(body->>'name'), 160) where id = me.temple_id;
  end if;
  if body ? 'payments' then
    perform app.need('custodian');
    s := jsonb_set(s, '{payments}', coalesce(s->'payments', '{}') || ((body->'payments') - 'razorpay_secret' - 'webhook_secret'), true);
  end if;
  update public.temples set settings = s where id = me.temple_id;
  insert into public.audit (temple_id, user_id, action, ref) values (me.temple_id, me.user_id, 'settings', '');
  return (select jsonb_build_object('temple', jsonb_build_object('id', id, 'slug', slug, 'name', name, 'status', status, 'settings', settings)) from public.temples where id = me.temple_id);
end $$;

create or replace function public.team_update(uid uuid, new_name text, new_role text, is_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.profiles; u public.profiles; custodians int;
begin
  me := app.need('custodian');
  select * into u from public.profiles where user_id = uid and temple_id = me.temple_id and not is_support;
  if u.user_id is null then raise exception 'Not found.'; end if;
  if new_role not in ('custodian', 'manager', 'counter') then raise exception 'Unknown role.'; end if;
  select count(*) into custodians from public.profiles where temple_id = me.temple_id and role = 'custodian' and active and not is_support;
  if u.role = 'custodian' and (new_role <> 'custodian' or not is_active) and custodians <= 1 then raise exception 'The temple needs at least one active custodian.'; end if;
  if u.user_id = me.user_id and not is_active then raise exception 'You cannot switch off your own login.'; end if;
  update public.profiles set name = coalesce(nullif(btrim(new_name), ''), name), role = new_role, active = is_active where user_id = uid;
  insert into public.audit (temple_id, user_id, action, ref) values (me.temple_id, me.user_id, 'team_edit', u.phone);
end $$;

-- ---------------------------------------------------------------- archive (service_role only)
-- Rows of one month as the app shows them, for the monthly gzip file.
create or replace function public.archive_rows(tid bigint, month_start date) returns setof jsonb language sql stable security definer set search_path = '' as $$
  select app.receipt_out(r) || jsonb_build_object('phone', r.phone) from public.receipts r
  where r.temple_id = tid and r.created_at >= (date_trunc('month', month_start)::timestamp at time zone 'Asia/Kolkata')
    and r.created_at < ((date_trunc('month', month_start) + interval '1 month')::timestamp at time zone 'Asia/Kolkata') order by r.id
$$;
-- Deletes the month only if the file holds exactly as many rows (day_counts and day_money stay).
create or replace function public.archive_done(tid bigint, month_start date, file_path text, file_rows int, file_bytes int) returns int
language plpgsql security definer set search_path = '' as $$
declare n int; m0 timestamptz := date_trunc('month', month_start)::timestamp at time zone 'Asia/Kolkata';
  m1 timestamptz := (date_trunc('month', month_start) + interval '1 month')::timestamp at time zone 'Asia/Kolkata';
begin
  if month_start >= (date_trunc('month', app.today()) - interval '3 months')::date then raise exception 'This month is still in the 3-month window.'; end if;
  select count(*) into n from public.receipts where temple_id = tid and created_at >= m0 and created_at < m1;
  if n <> file_rows then raise exception 'Row count does not match the file (% in database, % in file).', n, file_rows; end if;
  insert into public.archive_months (temple_id, month, path, rows, bytes) values (tid, date_trunc('month', month_start)::date, file_path, file_rows, file_bytes)
    on conflict (temple_id, month) do update set path = excluded.path, rows = excluded.rows, bytes = excluded.bytes, created_at = now();
  delete from public.payments p using public.receipts r where p.receipt_id = r.id and r.temple_id = tid and r.created_at >= m0 and r.created_at < m1;
  delete from public.receipts where temple_id = tid and created_at >= m0 and created_at < m1;
  return n;
end $$;

-- ---------------------------------------------------------------- grants for functions
revoke all on all functions in schema public from anon, authenticated, public;
grant execute on function public.temple_by_host(text), public.receipt_public(text), public.receipt_verify(text) to anon, authenticated;
grant execute on function public.create_receipt(jsonb), public.cancel_receipt(bigint, text), public.mark_paid(bigint, text),
  public.receipts_list(text, date, text, boolean, int), public.receipt_get(bigint), public.people_recall(text),
  public.report_summary(date, date, text), public.priest_list(date), public.report_month(date),
  public.save_settings(jsonb), public.team_update(uuid, text, text, boolean) to authenticated;
grant execute on function public.archive_rows(bigint, date), public.archive_done(bigint, date, text, int, int) to service_role;
revoke all on function app.receipt_out(public.receipts), app.count_receipt(public.receipts, int), app.offering_guard() from public, anon, authenticated;
grant execute on function app.today(), app.fy_of(date) to service_role;
grant all on all tables in schema public to service_role;
grant usage on all sequences in schema public to authenticated, service_role;
