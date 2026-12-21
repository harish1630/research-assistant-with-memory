# Research Assistant With Memory

Drop URLs, then ask questions across all saved sources as if they were one document. Answers use retrieved source text, include URL citations, and have an explicit fallback when the sources do not contain an answer.

## Architecture

- `frontend/` contains the Next.js user interface, Supabase sign-in, chat/history routes, and PDF download flow.
- `backend/` contains the Python API, ingestion and retrieval code, database access, and the legacy Streamlit interface.
- Supabase PostgreSQL with pgvector stores source chunks and embeddings. Supabase also stores signed-in users' Q&A history.
- Cloudflare Workers AI creates 768-dimensional embeddings.
- Claude Sonnet generates answers through the Anthropic API.
- Make.com receives URL submissions and calls the protected backend ingestion endpoint. The local frontend can call the backend directly when no Make webhook URL is configured.

## Request flows

### Ingestion

1. A signed-in user submits a URL in the frontend.
2. If `MAKE_INGEST_WEBHOOK_URL` is configured, the frontend server posts the URL to the Make custom webhook. Otherwise, local development sends it directly to the backend.
3. Make calls `POST {BACKEND_API_URL}/automation/ingest` with the URL and `Authorization: Bearer {MAKE_INGEST_TOKEN}`.
4. The backend checks for duplicates, scrapes the page, chunks its text, generates embeddings, and saves the chunks to Supabase.
5. Make returns the backend result through a Webhook response module.

### Questions and session export

The frontend sends questions to the Python backend. The backend embeds each question, retrieves relevant Supabase chunks, builds cited context, and returns the answer and source URLs. The frontend saves turns to Supabase chat history. Users can export saved history as a PDF.

## Make.com scenario

Create one scenario in Make:

1. **Webhooks → Custom webhook** receives a JSON object with a `url` string. Add an API key to the webhook and set the same value as `MAKE_WEBHOOK_API_KEY` in the frontend server environment. The frontend sends it in the `x-make-apikey` header.
2. **HTTP → Make a request** sends `POST {{BACKEND_API_URL}}/automation/ingest`, with `Content-Type: application/json`, `Authorization: Bearer {{MAKE_INGEST_TOKEN}}`, and the incoming `url` in the JSON body.
3. **Webhooks → Webhook response** returns the backend status and JSON response to the frontend. Map the HTTP module's status and response body.
4. Enable the scenario after setting the frontend webhook URL and backend public URL/token.

Make must be able to reach the backend over HTTPS. The local address `127.0.0.1` is only for local development and cannot be used as Make's backend URL. Keep the Make webhook URL and backend token in server-side environment variables; do not expose them as `NEXT_PUBLIC_*` values.

### n8n alternative

The root file `Research Assistant - URL Ingestion.json` is an n8n workflow export for the same ingestion endpoint. Import it into n8n, replace `https://YOUR_BACKEND_HOST` with the public HTTPS backend origin, replace `REPLACE_WITH_MAKE_INGEST_TOKEN` with the backend's `MAKE_INGEST_TOKEN`, then save and activate the workflow. Set the frontend's server-side `MAKE_INGEST_WEBHOOK_URL` to `https://onesun.app.n8n.cloud/webhook/add-url`. The workflow returns the backend's JSON body and HTTP status, including duplicate and validation errors. The incoming webhook has no API-key check, so leave `MAKE_WEBHOOK_API_KEY` unset for this n8n setup.

## Setup

### Backend

From the project root:

```powershell
python -m venv venv
.\venv\Scripts\activate
pip install -r backend\requirements.txt
```

Copy the root `.env.example` to `.env` and set:

```env
SUPABASE_URL=your_supabase_url
SUPABASE_KEY=your_supabase_secret_key
CLOUDFLARE_ACCOUNT_ID=your_cloudflare_account_id
CLOUDFLARE_API_TOKEN=your_cloudflare_api_token
ANTHROPIC_API_KEY=your_anthropic_api_key
ANTHROPIC_MODEL=claude-sonnet-5
MAKE_INGEST_TOKEN=a_long_random_secret
```

The backend uses the existing `document_chunks` table and `match_document_chunks_cloudflare` RPC. The table needs a 768-dimensional vector column named `embedding_cloudflare`.

### Frontend

Copy `frontend/.env.example` to `frontend/.env.local` and set:

```env
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
MAKE_INGEST_WEBHOOK_URL=your_make_custom_webhook_url
MAKE_WEBHOOK_API_KEY=your_make_webhook_api_key
```

Omit `MAKE_INGEST_WEBHOOK_URL` for local direct-to-backend development. Never put service-role keys or the Make webhook URL in a `NEXT_PUBLIC_*` variable.

Run the frontend:

```powershell
cd frontend
npm ci
npm run dev
```

Open `http://localhost:3000`. The frontend starts the local Python bridge for backend API calls when `BACKEND_API_URL` is unset or points to localhost. To run the legacy Streamlit screen separately, use `python -m streamlit run backend/app.py` from the project root.

## Database setup

Enable the PostgreSQL `vector` extension in Supabase and create `document_chunks` with URL, title, content, and `embedding_cloudflare vector(768)` columns. Configure `match_document_chunks_cloudflare` to return the matching chunks and their metadata. Run `backend/database/chat_history.sql` to create user-scoped chat history.

## Current project boundaries

Source chunks currently form a shared knowledge base; chat history is scoped to signed-in users. Per-user source privacy would require adding an owner/workspace field to source chunks and applying it to listing and similarity search.

The Make scenario itself is configured in the Make account. This repository documents its module contract; it does not contain a live Make connection or webhook URL.
