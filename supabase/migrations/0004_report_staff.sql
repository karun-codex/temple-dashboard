-- Reports → By staff: for the custodian and managers, per staff member over a period (by the day the money
-- was collected): receipts made, total, paid, not paid, cash / UPI / card / online, and receipts later cancelled.
-- Reads the small daily totals (day_money) plus cancelled receipts in the period. Safe to run twice.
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
  u as (select user_id from m where n <> 0 union select user_id from c)
  select jsonb_build_object('from', d_from, 'to', d_to, 'staff', coalesce(jsonb_agg(jsonb_build_object(
      'uid', u.user_id, 'name', coalesce(case when p.is_support then 'Platform support' else p.name end, 'Removed member'),
      'role', p.role, 'active', coalesce(p.active, false),
      'n', coalesce(m.n, 0), 'amount', coalesce(m.amount, 0), 'paid', coalesce(m.paid, 0), 'pending', coalesce(m.pending, 0),
      'pending_n', coalesce(m.pending_n, 0), 'cash', coalesce(m.cash, 0), 'upi', coalesce(m.upi, 0), 'online', coalesce(m.online, 0),
      'people', coalesce(m.people, 0), 'cancelled', coalesce(c.cancelled, 0), 'cancelled_amount', coalesce(c.cancelled_amount, 0))
      order by coalesce(m.amount, 0) desc), '[]'))
  into res
  from u left join m on m.user_id is not distinct from u.user_id left join c on c.user_id is not distinct from u.user_id
  left join public.profiles p on p.user_id = u.user_id and p.temple_id = me.temple_id;
  return res;
end $$;
revoke all on function public.report_staff(date, date) from public, anon;
grant execute on function public.report_staff(date, date) to authenticated;
