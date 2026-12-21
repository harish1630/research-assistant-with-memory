# Research Assistant With Memory

Google sign-in gives each account a private workspace. Sources, retrieved context, chat memory, history, and PDF exports are scoped to the authenticated Supabase user ID.

## Architecture

- `frontend/` contains the Next.js UI, Google OAuth, session-aware API routes, and user-scoped history and exports.
- `backend/` contains the Python API, URL ingestion, embedding and answer generation, plus Supabase access.
- Supabase PostgreSQL and pgvector store source chunks and chat history.
- Cloudflare Workers AI creates 768-dimensional source embeddings. Chat generation uses the configured provider in root `.env`.
- The Next.js server verifies the Supabase session and forwards its access token to the backend. The backend verifies it again and derives the owner ID from the verified token; it never trusts a browser-supplied owner ID.

## User isolation

The owner ID is the Supabase user ID associated with the Google sign-in. Source listing, duplicate checks, ingestion writes, vector retrieval, chat memory, history, and PDF export are all scoped to that ID. Supabase RLS also limits direct authenticated access to a user's own rows.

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

The second migration adds nullable `user_id` ownership to source chunks, replaces existing chunk policies with per-user RLS policies, and creates the owner-filtered vector search RPC used by the backend. Existing unowned chunks remain hidden.
