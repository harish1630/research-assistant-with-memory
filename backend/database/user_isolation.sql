-- Per-user ownership for source chunks. Existing rows stay NULL-owned and are
-- intentionally hidden until an administrator explicitly assigns an owner.
alter table public.document_chunks
  add column if not exists user_id uuid references auth.users (id) on delete cascade;

create index if not exists document_chunks_user_url_idx
  on public.document_chunks (user_id, url);

alter table public.document_chunks enable row level security;

do $$
declare
  existing_policy record;
begin
  for existing_policy in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'document_chunks'
  loop
    execute format('drop policy %I on public.document_chunks', existing_policy.policyname);
  end loop;
end;
$$;

revoke all on public.document_chunks from public, anon, authenticated;
grant select, insert on public.document_chunks to authenticated;
grant usage on schema public to authenticated, service_role;
grant select, insert on public.document_chunks to service_role;

create policy "Users can read their own document chunks"
  on public.document_chunks
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can add their own document chunks" on public.document_chunks;
create policy "Users can add their own document chunks"
  on public.document_chunks
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

-- The backend uses a service key only after verifying the caller's Supabase
-- access token. This RPC still requires the verified user ID as a filter.
create or replace function public.match_document_chunks_for_user(
  query_embedding vector(768),
  match_count integer,
  owner_id uuid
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
  order by chunks.embedding_cloudflare <=> query_embedding
  limit greatest(1, least(match_count, 15));
$$;

revoke all on function public.match_document_chunks_for_user(vector, integer, uuid) from public, anon, authenticated;
grant execute on function public.match_document_chunks_for_user(vector, integer, uuid) to service_role;
