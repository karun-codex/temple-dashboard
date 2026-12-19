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
