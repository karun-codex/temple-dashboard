-- 0003: an optional email for each team member, for signing in with email and for
-- "Forgot password" links. Readable only inside the member's own temple (same rule as profiles).
alter table public.profiles add column if not exists email text
  check (email is null or (length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'));
create unique index if not exists profiles_temple_email on public.profiles (temple_id, lower(email)) where email is not null;
-- When a link was last emailed (stops repeated "forgot password" emails).
alter table public.invite_tokens add column if not exists created_at timestamptz not null default now();
