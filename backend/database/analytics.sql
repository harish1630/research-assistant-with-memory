-- Private, project-scoped activity metrics and answer feedback.
create table if not exists public.project_activity_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  started_at timestamptz not null default now(),
  last_active_at timestamptz not null default now(),
  active_seconds integer not null default 0 check (active_seconds >= 0),
  ended_at timestamptz
);

create table if not exists public.answer_feedback (
  id uuid primary key default gen_random_uuid(),
  history_id uuid not null unique references public.chat_history (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  is_helpful boolean not null,
  created_at timestamptz not null default now()
);

create table if not exists public.project_analytics_settings (
  project_id uuid primary key references public.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  reminder_enabled boolean not null default false,
  reminder_days smallint[] not null default array[1, 3, 5]::smallint[],
  reminder_time time not null default '18:00',
  timezone text not null default 'UTC',
  weekly_goal_days smallint not null default 3 check (weekly_goal_days between 1 and 7),
  updated_at timestamptz not null default now()
);

create index if not exists project_activity_sessions_user_project_started_idx
  on public.project_activity_sessions (user_id, project_id, started_at desc);
create index if not exists answer_feedback_user_project_idx
  on public.answer_feedback (user_id, project_id, created_at desc);

alter table public.project_activity_sessions enable row level security;
alter table public.answer_feedback enable row level security;
alter table public.project_analytics_settings enable row level security;

do $$
declare
  policy_row record;
begin
  for policy_row in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('project_activity_sessions', 'answer_feedback', 'project_analytics_settings')
  loop
    execute format('drop policy %I on %I.%I', policy_row.policyname, policy_row.schemaname, policy_row.tablename);
  end loop;
end;
$$;

revoke all on public.project_activity_sessions, public.answer_feedback, public.project_analytics_settings
  from public, anon, authenticated;
grant usage on schema public to authenticated, service_role;
grant select, insert, update on public.project_activity_sessions to authenticated;
grant select, insert, update on public.answer_feedback to authenticated;
grant select, insert, update on public.project_analytics_settings to authenticated;
grant all on public.project_activity_sessions, public.answer_feedback, public.project_analytics_settings to service_role;

create policy "Project owners can read activity sessions"
  on public.project_activity_sessions for select to authenticated
  using (
    user_id = (select auth.uid())
    and exists (select 1 from public.projects p where p.id = project_id and p.user_id = (select auth.uid()))
  );
create policy "Project owners can start activity sessions"
  on public.project_activity_sessions for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.projects p where p.id = project_id and p.user_id = (select auth.uid()))
  );
create policy "Project owners can update activity sessions"
  on public.project_activity_sessions for update to authenticated
  using (
    user_id = (select auth.uid())
    and exists (select 1 from public.projects p where p.id = project_id and p.user_id = (select auth.uid()))
  )
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.projects p where p.id = project_id and p.user_id = (select auth.uid()))
  );

create policy "Project owners can read answer feedback"
  on public.answer_feedback for select to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.chat_history h
      where h.id = answer_feedback.history_id
        and h.user_id = (select auth.uid())
        and h.project_id = answer_feedback.project_id
    )
  );
create policy "Project owners can rate their answers"
  on public.answer_feedback for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.chat_history h
      where h.id = answer_feedback.history_id
        and h.user_id = (select auth.uid())
        and h.project_id = answer_feedback.project_id
    )
  );
create policy "Project owners can change their answer rating"
  on public.answer_feedback for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.chat_history h
      where h.id = answer_feedback.history_id
        and h.user_id = (select auth.uid())
        and h.project_id = answer_feedback.project_id
    )
  );

create policy "Project owners can read analytics settings"
  on public.project_analytics_settings for select to authenticated
  using (
    user_id = (select auth.uid())
    and exists (select 1 from public.projects p where p.id = project_id and p.user_id = (select auth.uid()))
  );
create policy "Project owners can create analytics settings"
  on public.project_analytics_settings for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.projects p where p.id = project_id and p.user_id = (select auth.uid()))
  );
create policy "Project owners can update analytics settings"
  on public.project_analytics_settings for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.projects p where p.id = project_id and p.user_id = (select auth.uid()))
  );
