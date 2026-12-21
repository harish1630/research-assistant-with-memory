create table if not exists public.chat_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  question text not null,
  answer text not null,
  sources jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists chat_history_user_created_at_idx
  on public.chat_history (user_id, created_at desc);

alter table public.chat_history enable row level security;

do $$
declare
  existing_policy record;
begin
  for existing_policy in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'chat_history'
  loop
    execute format('drop policy %I on public.chat_history', existing_policy.policyname);
  end loop;
end;
$$;

revoke all on public.chat_history from public, anon, authenticated;
grant usage on schema public to authenticated, service_role;
grant select, insert on public.chat_history to authenticated;
grant select, insert, delete on public.chat_history to service_role;

drop policy if exists "Users can read their own chat history" on public.chat_history;
create policy "Users can read their own chat history"
  on public.chat_history
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can add to their own chat history" on public.chat_history;
create policy "Users can add to their own chat history"
  on public.chat_history
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);
