# Research Assistant With Memory

Google sign-in gives each account a private workspace with multiple research projects. Each project has its own sources, retrieved context, chat memory, history, and PDF exports.

## Architecture

- `frontend/` contains the Next.js UI, Google OAuth, session-aware API routes, and user-scoped history and exports.
- `backend/` contains the Python API, URL ingestion, embedding and answer generation, plus Supabase access.
- Supabase PostgreSQL and pgvector store source chunks and chat history.
- Project ownership is checked against the signed-in Supabase user for every source, chat, history, and export request.
- The Analytics page tracks approximate active app time, active days, project activity, and explicit answer ratings. Reminder preferences are stored per project.
- Cloudflare Workers AI creates 768-dimensional source embeddings. Chat generation uses the configured provider in root `.env`.
- The Next.js server verifies the Supabase session and forwards its access token to the backend. The backend verifies it again and derives the owner ID from the verified token; it never trusts a browser-supplied owner ID.

## User isolation

The owner ID is the Supabase user ID associated with the Google sign-in. Project listing, source listing, duplicate checks, ingestion writes, vector retrieval, chat memory, history, and PDF export are scoped to that owner and their selected project. Supabase RLS also limits direct authenticated access to the owner's own project rows.

Existing `document_chunks` rows remain ownerless after migration and are hidden from user accounts. Assign legacy rows to an owner only after confirming that owner is entitled to the data. The old Streamlit screen and shared-token Make/n8n ingestion path are disabled because they cannot safely establish a user's identity.

## Setup

### Backend

From the project root:

```powershell
python -m venv venv
.\venv\Scripts\activate
pip install -r backend\requirements.txt
```

Copy `.env.example` to `.env` and configure the backend Supabase URL/service key, Cloudflare account ID/token, and desired AI provider credentials. Keep this file private and out of Git.

### Frontend

Copy `frontend/.env.example` to `frontend/.env.local` and set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Configure Google as an OAuth provider in Supabase and allow the app's `/auth/callback` URL in the provider redirect settings.

Start from the project root:

```powershell
npm run dev
```

Open `http://localhost:3000`.

## Supabase database setup

Enable the PostgreSQL `vector` extension. `document_chunks` must have `url`, `title`, `content`, and `embedding_cloudflare vector(768)` columns. In the Supabase SQL Editor, run:

1. `backend/database/chat_history.sql`
2. `backend/database/user_isolation.sql`
3. `backend/database/project_workspaces.sql`
4. `backend/database/analytics.sql`
5. `backend/database/public_profiles.sql`
6. `backend/database/project_messages.sql`

The second migration adds nullable `user_id` ownership to source chunks and creates the owner-filtered vector search RPC. The third migration creates per-account projects, adds project ownership to chunks and history, and moves existing owned rows into each account's starter project. The fourth migration creates private activity sessions, answer ratings, and project reminder settings. The fifth migration enables opt-in public profiles that expose only the display name and username. The sixth adds a project-specific system message used to guide AI answers. Existing ownerless chunks remain hidden.
