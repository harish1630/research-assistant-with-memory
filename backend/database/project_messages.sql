-- Store a per-project system message. User questions and assistant answers
-- already live in chat_history with that same project_id.
alter table public.projects
  add column if not exists system_message text not null default ''
  check (char_length(system_message) <= 4000);
