-- Only the fields explicitly entered on the profile page are exposed publicly.
create table if not exists public.public_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,30}$'),
  display_name text not null check (char_length(trim(display_name)) between 1 and 80),
  is_public boolean not null default false,
  updated_at timestamptz not null default now()
);

insert into public.public_profiles (user_id, username, display_name, is_public)
select
  users.id,
  lower(users.raw_user_meta_data ->> 'username'),
  coalesce(
    nullif(trim(users.raw_user_meta_data ->> 'profile_name'), ''),
    nullif(trim(users.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(users.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(users.email, 'researcher'), '@', 1)
  ),
  coalesce(users.raw_user_meta_data ->> 'profile_public', 'false') = 'true'
from auth.users as users
where lower(users.raw_user_meta_data ->> 'username') ~ '^[a-z0-9_]{3,30}$'
on conflict do nothing;

alter table public.public_profiles enable row level security;
revoke all on public.public_profiles from public, anon, authenticated;
grant select on public.public_profiles to anon, authenticated;
grant insert, update on public.public_profiles to authenticated;
grant all on public.public_profiles to service_role;

drop policy if exists "Anyone can view public profiles" on public.public_profiles;
create policy "Anyone can view public profiles"
  on public.public_profiles for select to anon, authenticated
  using (is_public or user_id = (select auth.uid()));

drop policy if exists "Users can create their own public profile" on public.public_profiles;
create policy "Users can create their own public profile"
  on public.public_profiles for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "Users can update their own public profile" on public.public_profiles;
create policy "Users can update their own public profile"
  on public.public_profiles for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
