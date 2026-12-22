<div align="center">

<img src="frontend/app/icon.svg" alt="ANALYZER logo" width="72" height="72" />

# ANALYZER

**Add and push your limits.**
A private AI research workspace that turns public web URLs into isolated, citation-backed project Q&A.

[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](#tech-stack)
[![Python](https://img.shields.io/badge/Python-3.13-3776AB?logo=python&logoColor=white)](#tech-stack)
[![Supabase](https://img.shields.io/badge/Supabase-pgvector%20%2B%20RLS-3FCF8E?logo=supabase&logoColor=white)](#supabase-database-setup)
[![Cloudflare](https://img.shields.io/badge/Cloudflare-Workers%20AI-F38020?logo=cloudflare&logoColor=white)](#tech-stack)
[![n8n](https://img.shields.io/badge/n8n-Automation-EA4B71?logo=n8n&logoColor=white)](#n8n-setup)
[![License: MIT](https://img.shields.io/badge/License-MIT-F59E0B)](LICENSE)

[Problem & Solution](#problem--solution) · [Architecture](#visual-architecture) · [Tech Stack](#tech-stack) · [Configuration](#configuration) · [Supabase Setup](#supabase-database-setup) · [n8n Setup](#n8n-setup) · [Folder Structure](#folder-structure) · [Commands](#commands)

</div>

---

## Problem & Solution

| Problem | How ANALYZER Solves It |
| --- | --- |
| Research is scattered across browser tabs, PDFs, and notes. | Saves all web sources inside dedicated **per-project workspaces**. |
| Finding supporting evidence and keeping citations takes too long. | Indexes chunks in `pgvector` and answers strictly with **`[Source N]` citations**. |
| Shared tools risk mixing one account's data with another's. | Enforces **Google OAuth + `user_id` + `project_id` + RLS** on every query. |
| Conversations and outputs get lost after closing tabs. | Saves Q&A history, ratings, analytics, and exports sessions to **PDF**. |

---

## Visual Architecture

### System Overview

<p align="center">
  <img src="docs/diagrams/architecture.svg" alt="ANALYZER System Architecture" width="100%" />
</p>

### End-to-End Request Flows

<p align="center">
  <img src="docs/diagrams/flows.svg" alt="ANALYZER Ingestion and Grounded Q&amp;A Flows" width="100%" />
</p>

---

## Tech Stack

| Layer | Technology | Role |
| --- | --- | --- |
| **Frontend** | Next.js 16, React 19, TypeScript, Tailwind CSS | Dashboard UI, auth pages, API routes |
| **Authentication** | Supabase Auth (Google OAuth) | Sign-in and verified Bearer sessions |
| **Database** | Supabase PostgreSQL, Row Level Security, `pgvector` | Projects, chunks, chat history, analytics |
| **Backend Bridge** | Python, Starlette, Uvicorn | Authenticated API server (`127.0.0.1:8000`) |
| **Ingestion** | `requests`, Beautiful Soup | URL safety checks, scraping, chunking |
| **Embeddings** | Cloudflare Workers AI (`@cf/baai/bge-base-en-v1.5`) | 768-dimensional source & query vectors |
| **Answer LLM** | Cloudflare Workers AI (`llama-3.3-70b-instruct-fp8-fast`) | Grounded streaming answers (Anthropic fallback) |
| **Export** | ReportLab | Downloadable PDF research reports |

### AI Models & Why We Chose Them

| Role | Model | Why It Was Chosen |
| --- | --- | --- |
| **Embeddings** | `@cf/baai/bge-base-en-v1.5` (Cloudflare Workers AI) | Produces compact 768-dimensional vectors with strong English retrieval quality, low latency, and zero local GPU overhead, matching `embedding_cloudflare vector(768)` in Supabase `pgvector`. |
| **Primary LLM** | `@cf/meta/llama-3.3-70b-instruct-fp8-fast` (Cloudflare Workers AI) | Fast FP8 70B instruction model that follows strict source-only grounding and `[Source N]` citation rules, supports native SSE streaming, and shares one Cloudflare API key with embeddings. |
| **Fallback LLM** | `claude-sonnet-5` (Anthropic, optional) | Automatic resilience fallback in [`backend/ai/claude_client.py`](backend/ai/claude_client.py) when `ANTHROPIC_API_KEY` is configured and Cloudflare inference is unavailable. |

---

## Configuration

> [!IMPORTANT]
> Keep `SUPABASE_KEY` (service role) and AI tokens strictly inside the root `.env`. Put only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `frontend/.env.local`. Never commit `.env` files.

### Root `.env` (Backend — private)

| Variable | Required | Description |
| --- | :---: | --- |
| `SUPABASE_URL` | Yes | Supabase project URL |
| `SUPABASE_KEY` | Yes | Supabase service-role / secret key |
| `CLOUDFLARE_ACCOUNT_ID` | Yes | Cloudflare account ID |
| `CLOUDFLARE_API_TOKEN` | Yes | Cloudflare Workers AI API token |
| `AI_PROVIDER` | No | Default: `cloudflare` |
| `CLOUDFLARE_TEXT_MODEL` | No | Default: `@cf/meta/llama-3.3-70b-instruct-fp8-fast` |
| `ANTHROPIC_API_KEY` | No | Optional fallback LLM key |
| `ANTHROPIC_MODEL` | No | Default: `claude-sonnet-5` |
| `BACKEND_ALLOWED_ORIGINS` | No | Extra comma-separated CORS origins |

### `frontend/.env.local` (Frontend — public)

| Variable | Required | Description |
| --- | :---: | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Same Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Public anon key only (keep RLS enabled) |

---

## Supabase Database Setup

1. Enable the **`vector`** extension in your Supabase project.
2. Ensure `public.document_chunks` exists with `id`, `url`, `title`, `content`, and `embedding_cloudflare vector(768)`.
3. Run the 6 SQL files **in exact order** inside **Supabase → SQL Editor**:

<p align="center">
  <img src="docs/diagrams/supabase-setup.svg" alt="Supabase Database Migration Pipeline" width="100%" />
</p>

| Order | SQL File | Purpose |
| :---: | --- | --- |
| **1** | [`backend/database/chat_history.sql`](backend/database/chat_history.sql) | Private `chat_history` table + RLS |
| **2** | [`backend/database/user_isolation.sql`](backend/database/user_isolation.sql) | `user_id` ownership, RLS, owner vector search |
| **3** | [`backend/database/project_workspaces.sql`](backend/database/project_workspaces.sql) | Projects + `match_project_document_chunks()` |
| **4** | [`backend/database/analytics.sql`](backend/database/analytics.sql) | Activity sessions, feedback, reminder preferences |
| **5** | [`backend/database/public_profiles.sql`](backend/database/public_profiles.sql) | Opt-in public profiles (`/u/[username]`) |
| **6** | [`backend/database/project_messages.sql`](backend/database/project_messages.sql) | Per-project custom AI system instructions |

---

## n8n Setup

Trigger automated ingestion into any owned project using `POST /automation/ingest`.

<p align="center">
  <img src="docs/diagrams/n8n-setup.svg" alt="n8n Visual Ingestion Workflow" width="100%" />
</p>

### HTTP Request Node Configuration

| Field | Value |
| --- | --- |
| **Method** | `POST` |
| **URL** | `https://YOUR_BACKEND_HOST/automation/ingest` |
| **Header 1** | `Authorization: Bearer <USER_SUPABASE_ACCESS_TOKEN>` |
| **Header 2** | `Content-Type: application/json` |
| **JSON Body** | `{"project_id": "<OWNED_PROJECT_UUID>", "url": "https://example.com/article"}` |

> [!NOTE]
> - Store the user's Supabase access token in an n8n **Header Auth credential** and attach it to the HTTP Request node; do not place a live token in an exported workflow.
> - If you use a Webhook trigger, configure separate webhook authentication before activating it. Manual and Schedule Triggers do not expose a public endpoint.
> - **n8n Cloud** cannot reach `127.0.0.1:8000` — expose the backend over HTTPS in production.
> - [`Research Assistant - URL Ingestion.json`](Research%20Assistant%20-%20URL%20Ingestion.json) is kept only as a legacy workflow export.

## Deploy the Backend to Render

The repository includes [`render.yaml`](render.yaml) for the Starlette API service.

1. Push this repository to GitHub, GitLab, or Bitbucket.
2. In Render, choose **New → Blueprint**, connect the repository, and deploy the Blueprint. Render will ask for `SUPABASE_URL`, `SUPABASE_KEY`, `CLOUDFLARE_ACCOUNT_ID`, and `CLOUDFLARE_API_TOKEN`.
3. Use your Supabase project URL and its service-role/secret key for the backend values. Keep the key in Render's environment settings; do not put it in the repository.
4. After deployment, check `https://YOUR_BACKEND_HOST/health`. A healthy response is `{"status":"ok","supabase":true}`.
5. Set `BACKEND_API_URL=https://YOUR_BACKEND_HOST` in the frontend hosting service's environment settings, then redeploy the frontend. The frontend's Next.js API routes proxy requests to this backend.

The backend's health check is configured as `/health`. The API binds to Render's `$PORT` on `0.0.0.0`.

---

## Folder Structure

```text
.
├── .env.example                 Backend environment template
├── package.json                 Root npm scripts (dev, build, start, lint)
├── README.MD                    Project documentation
├── docs/
│   └── diagrams/                Architecture, flow, n8n, and Supabase SVGs
├── backend/
│   ├── ai/                      Embeddings, context builder, LLM client
│   ├── automation/              Automation security notes
│   ├── database/                Supabase client, storage queries, 6 SQL migrations
│   ├── ingestion/               URL safety validator, scraper, chunker
│   ├── reports/                 ReportLab PDF generator
│   ├── scripts/                 Embedding backfill script
│   ├── server/bridge.py         Starlette/Uvicorn authenticated API bridge
│   ├── app.py                   Legacy Streamlit app (disabled)
│   └── requirements.txt         Python dependencies
└── frontend/
    ├── .env.example             Frontend environment template
    ├── components/              Shared logo & scroll button
    ├── lib/                     API client, bridge launcher, Supabase helpers
    └── app/
        ├── page.tsx             Landing & Google OAuth sign-in
        ├── auth/callback/       OAuth callback handler
        ├── u/[username]/        Opt-in public profile view
        ├── api/                 Authenticated Next.js API proxy routes
        └── dashboard/           Chat, sources, history, projects, analytics, profile, settings, help
```

---

## Commands

Run from the **project root** in PowerShell.

```powershell
# 1. Create Python venv & install backend packages
py -3 -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install -r backend\requirements.txt uvicorn starlette

# 2. Install frontend dependencies
npm ci --prefix frontend

# 3. Create environment files (then fill in your keys)
Copy-Item .env.example .env
Copy-Item frontend\.env.example frontend\.env.local

# 4. Start development (auto-starts Python bridge on 127.0.0.1:8000)
npm run dev

# 5. Lint, build, and run production
npm run lint
npm run build
npm run start

# Optional: verify Python syntax
python -m py_compile backend\server\bridge.py backend\ai\claude_client.py backend\ai\embeddings.py backend\ingestion\scraper.py backend\ingestion\chunker.py
```

Open **http://localhost:3000** in your browser.
