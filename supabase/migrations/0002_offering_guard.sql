-- 0002: a used offering still cannot be deleted on its own, but removing a whole temple
-- (which removes its offerings with it) is no longer blocked by that rule.
create or replace function app.offering_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.uses := 0; return new; end if;
  if tg_op = 'DELETE' and old.uses > 0 and exists (select 1 from public.temples t where t.id = old.temple_id) then
    raise exception 'This offering is on receipts. Switch it off instead.'; end if;
  if tg_op = 'UPDATE' and (new.temple_id <> old.temple_id or new.uses <> old.uses) and current_setting('app.trusted', true) is distinct from 'on' then
    raise exception 'Not allowed.'; end if;
  return coalesce(new, old);
end $$;
revoke all on function app.offering_guard() from public, anon, authenticated;
