-- Give each account separate project containers for sources and chat history.
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.document_chunks
  add column if not exists project_id uuid references public.projects (id) on delete cascade;

alter table public.chat_history
  add column if not exists project_id uuid references public.projects (id) on delete cascade;

-- Existing owned rows are moved into one starter project for their owner.
-- Ownerless legacy rows stay ownerless and inaccessible to user workspaces.
insert into public.projects (user_id, name)
select owners.user_id, 'My first project'
from (
  select user_id from public.document_chunks where user_id is not null
  union
  select user_id from public.chat_history where user_id is not null
) as owners
where not exists (
  select 1 from public.projects as p where p.user_id = owners.user_id
);

update public.document_chunks as chunks
set project_id = (
  select p.id from public.projects as p
  where p.user_id = chunks.user_id
  order by p.created_at asc, p.id asc
  limit 1
)
where chunks.user_id is not null and chunks.project_id is null;

update public.chat_history as history
set project_id = (
  select p.id from public.projects as p
  where p.user_id = history.user_id
  order by p.created_at asc, p.id asc
  limit 1
)
where history.user_id is not null and history.project_id is null;

create index if not exists projects_user_created_idx
  on public.projects (user_id, created_at);
create index if not exists document_chunks_user_project_url_idx
  on public.document_chunks (user_id, project_id, url);
create index if not exists chat_history_user_project_created_idx
  on public.chat_history (user_id, project_id, created_at desc);

alter table public.projects enable row level security;
alter table public.document_chunks enable row level security;
alter table public.chat_history enable row level security;

do $$
declare
  policy_row record;
begin
  for policy_row in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('projects', 'document_chunks', 'chat_history')
  loop
    execute format('drop policy %I on %I.%I', policy_row.policyname, policy_row.schemaname, policy_row.tablename);
  end loop;
end;
$$;

revoke all on public.projects, public.document_chunks, public.chat_history from public, anon, authenticated;
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on public.projects to authenticated;
grant select, insert on public.document_chunks, public.chat_history to authenticated;
grant all on public.projects, public.document_chunks, public.chat_history to service_role;

create policy "Project owners can read projects"
  on public.projects for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Project owners can create projects"
  on public.projects for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Project owners can update projects"
  on public.projects for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Project owners can delete projects"
  on public.projects for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can read chunks in their own projects"
  on public.document_chunks for select to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = (select auth.uid())
    )
  );
create policy "Users can add chunks to their own projects"
  on public.document_chunks for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = (select auth.uid())
    )
  );

create policy "Users can read history in their own projects"
  on public.chat_history for select to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = (select auth.uid())
    )
  );
create policy "Users can add history in their own projects"
  on public.chat_history for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = (select auth.uid())
    )
  );

create or replace function public.match_project_document_chunks(
  query_embedding vector(768),
  match_count integer,
  owner_id uuid,
  target_project_id uuid
)
returns table (
  url text,
  title text,
  content text,
  similarity double precision
)
language sql
stable
set search_path = public, extensions
as $$
  select
    chunks.url::text,
    chunks.title::text,
    chunks.content::text,
    (1 - (chunks.embedding_cloudflare <=> query_embedding))::double precision as similarity
  from public.document_chunks as chunks
  where chunks.user_id = owner_id
    and chunks.project_id = target_project_id
    and exists (
      select 1 from public.projects as p
      where p.id = target_project_id and p.user_id = owner_id
    )
  order by chunks.embedding_cloudflare <=> query_embedding
  limit greatest(1, least(match_count, 15));
$$;

revoke all on function public.match_project_document_chunks(vector, integer, uuid, uuid) from public, anon, authenticated;
grant execute on function public.match_project_document_chunks(vector, integer, uuid, uuid) to service_role;

drop function if exists public.match_document_chunks_for_user(vector, integer, uuid);
