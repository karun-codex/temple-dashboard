-- Offline counter: a receipt saved on the device while the internet is down is sent later with its own
-- client_ref (made on the device). Sending the same one twice (a retry after a timeout, two tabs) gives back
-- the first receipt instead of a second one. One short nullable column; safe to run twice.
alter table public.receipts add column if not exists client_ref text
  check (client_ref is null or client_ref ~ '^[A-Za-z0-9_-]{8,40}$');
create unique index if not exists receipts_client_ref on public.receipts (temple_id, client_ref) where client_ref is not null;

create or replace function public.create_receipt_once(body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.profiles; ref text := nullif(body->>'client_ref', ''); r public.receipts; res jsonb;
begin
  me := app.need('counter');
  if ref is not null then
    if ref !~ '^[A-Za-z0-9_-]{8,40}$' then raise exception 'Bad receipt reference.'; end if;
    select * into r from public.receipts where temple_id = me.temple_id and client_ref = ref;
    if r.id is not null then return app.receipt_out(r) || jsonb_build_object('repeat', true); end if;
  end if;
  res := public.create_receipt(body);
  -- A second copy sent at the same moment fails here on the unique index, and its whole receipt is rolled back.
  if ref is not null then update public.receipts set client_ref = ref where id = (res->>'id')::bigint; end if;
  return res;
end $$;
revoke all on function public.create_receipt_once(jsonb) from public, anon;
grant execute on function public.create_receipt_once(jsonb) to authenticated;
