from pathlib import Path
import json
import os
import sys
import threading
import time
import uuid
from collections import defaultdict, deque

ROOT_DIR = Path(__file__).resolve().parent.parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.chdir(ROOT_DIR)

_RATE_LIMITS = {"chat": (30, 60), "source_ingest": (20, 3600)}
_RATE_EVENTS = defaultdict(deque)
_RATE_LOCK = threading.Lock()


def _rate_limit_response(user_id: str, category: str):
    limit, window_seconds = _RATE_LIMITS[category]
    now = time.monotonic()
    key = (user_id, category)
    with _RATE_LOCK:
        events = _RATE_EVENTS[key]
        while events and now - events[0] >= window_seconds:
            events.popleft()
        if len(events) >= limit:
            retry_after = max(1, int(window_seconds - (now - events[0])))
            return JSONResponse(
                {"error": "Too many requests. Please wait before trying again."},
                status_code=429,
                headers={"Retry-After": str(retry_after)},
            )
        events.append(now)
    return None


def _configure_stdio_for_windowless():
    log_path = os.getenv("BRIDGE_LOG_FILE")
    if not log_path:
        next_dir = ROOT_DIR / "frontend" / ".next"
        if next_dir.exists():
            log_path = str(next_dir / "bridge.log")
        else:
            log_path = str(ROOT_DIR / "frontend" / "bridge.log")

    if sys.stdout is None:
        sys.stdout = open(log_path, "a", encoding="utf-8", buffering=1)
    if sys.stderr is None:
        sys.stderr = open(log_path, "a", encoding="utf-8", buffering=1)


_configure_stdio_for_windowless()

from dotenv import load_dotenv

load_dotenv(ROOT_DIR / ".env")

import uvicorn
from starlette.applications import Starlette
from starlette.concurrency import run_in_threadpool
from starlette.middleware.cors import CORSMiddleware
from starlette.responses import HTMLResponse, JSONResponse, Response, StreamingResponse
from starlette.routing import Route

from ai.claude_client import generate_answer, stream_answer
from ai.context_builder import build_context
from ai.embeddings import generate_embedding
from database.storage import (
    get_all_chunks,
    get_chat_history,
    get_source_chunks,
    search_similar_chunks,
    store_chunk,
    url_exists,
)
from database.supabase_client import get_supabase_client
from ingestion.chunker import chunk_text
from ingestion.scraper import scrape_url
from reports.pdf_export import generate_pdf

def _health_check():
    client = get_supabase_client()
    if client is None:
        raise RuntimeError("Supabase client is not configured.")
    client.table("projects").select("id").limit(1).execute()
    return {"status": "ok", "supabase": "connected"}


async def authenticated_user_id(request):
    authorization = request.headers.get("Authorization", "")
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        return None
    try:
        result = await run_in_threadpool(
            get_supabase_client().auth.get_user,
            token.strip(),
        )
        user = getattr(result, "user", None)
        return str(user.id) if user else None
    except Exception:
        return None


async def _read_json_body(request, max_bytes: int):
    if not request.headers.get("content-type", "").lower().startswith("application/json"):
        raise ValueError("Content-Type must be application/json.")
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            if int(content_length) > max_bytes:
                raise ValueError("Request body is too large.")
        except ValueError as exc:
            if str(exc) == "Request body is too large.":
                raise
            raise ValueError("Invalid Content-Length header.") from exc

    chunks = []
    size = 0
    async for chunk in request.stream():
        size += len(chunk)
        if size > max_bytes:
            raise ValueError("Request body is too large.")
        chunks.append(chunk)
    try:
        return json.loads(b"".join(chunks))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ValueError("Invalid JSON body.") from exc


def owned_project_id(user_id, candidate):
    try:
        project_id = str(uuid.UUID(str(candidate)))
    except (ValueError, TypeError, AttributeError):
        return None
    response = get_supabase_client().table("projects") \
        .select("id") \
        .eq("id", project_id) \
        .eq("user_id", user_id) \
        .limit(1) \
        .execute()
    return project_id if response.data else None


def _get_project_system_message(user_id: str, project_id: str):
    response = get_supabase_client().table("projects") \
        .select("system_message") \
        .eq("id", project_id) \
        .eq("user_id", user_id) \
        .limit(1) \
        .execute()
    if not response.data:
        raise ValueError("Project was not found for this account.")
    return (response.data[0].get("system_message") or "").strip()


def _list_sources(user_id: str, project_id: str):
    chunks = get_all_chunks(user_id, project_id) or []
    grouped = {}

    for chunk in chunks:
        url = chunk.get("url") or ""
        if not url:
            continue
        entry = grouped.get(url)
        if entry is None:
            content = (chunk.get("content") or "").strip()
            preview = content[:180] + ("..." if len(content) > 180 else "")
            grouped[url] = {
                "url": url,
                "title": chunk.get("title") or url,
                "chunk_count": 1,
                "preview": preview,
            }
        else:
            entry["chunk_count"] += 1

    sources = list(grouped.values())
    return {
        "sources": sources,
        "total_sources": len(sources),
        "total_chunks": len(chunks),
    }


def _ingest_source(url: str, user_id: str, project_id: str):
    if url_exists(url, user_id, project_id):
        existing_chunks = get_source_chunks(url, user_id, project_id)
        first = existing_chunks[0] if existing_chunks else {}
        return {
            "duplicate": True,
            "url": url,
            "title": first.get("title") or url,
            "chunks_stored": len(existing_chunks),
        }

    scraped = scrape_url(url)
    chunks = chunk_text(scraped["content"])
    if not chunks:
        return {"empty": True, "url": url}

    for chunk in chunks:
        vector = generate_embedding(chunk)
        store_chunk(
            url=scraped["url"],
            title=scraped["title"],
            content=chunk,
            embedding=vector,
            user_id=user_id,
            project_id=project_id,
        )

    return {
        "status": "ok",
        "url": scraped["url"],
        "title": scraped["title"],
        "chunks_stored": len(chunks),
    }


def _ask_question(question: str, match_count: int, user_id: str, project_id: str, conversation_history=None, system_message=None):
    query_embedding = generate_embedding(question)
    results = search_similar_chunks(query_embedding, user_id, project_id, match_count=match_count)

    if not results:
        return {
            "question": question,
            "answer": "Not found in the provided sources.",
            "sources": [],
        }

    context = build_context(results)
    answer = generate_answer(
        question,
        context,
        conversation_history=conversation_history,
        system_message=system_message,
    )

    seen_urls = set()
    sources = []
    for item in results:
        url = item.get("url") or ""
        if url and url not in seen_urls:
            seen_urls.add(url)
            content = (item.get("content") or "").strip()
            sources.append(
                {
                    "title": item.get("title") or url,
                    "url": url,
                    "snippet": content[:200] + ("..." if len(content) > 200 else ""),
                }
            )

    return {
        "question": question,
        "answer": answer,
        "sources": sources,
    }


def _stream_question_events(question: str, match_count: int, user_id: str, project_id: str, conversation_history=None, system_message=None):
    def emit(event):
        return json.dumps(event, ensure_ascii=False) + "\n"

    try:
        query_embedding = generate_embedding(question)
        results = search_similar_chunks(query_embedding, user_id, project_id, match_count=match_count)

        if not results:
            payload = {
                "question": question,
                "answer": "Not found in the provided sources.",
                "sources": [],
            }
            yield emit({"type": "delta", "text": payload["answer"]})
            yield emit({"type": "done", **payload})
            return

        context = build_context(results)
        seen_urls = set()
        sources = []
        for item in results:
            url = item.get("url") or ""
            if url and url not in seen_urls:
                seen_urls.add(url)
                content = (item.get("content") or "").strip()
                sources.append(
                    {
                        "title": item.get("title") or url,
                        "url": url,
                        "snippet": content[:200] + ("..." if len(content) > 200 else ""),
                    }
                )

        answer_parts = []
        for text in stream_answer(
            question,
            context,
            conversation_history=conversation_history,
            system_message=system_message,
        ):
            answer_parts.append(text)
            yield emit({"type": "delta", "text": text})

        yield emit(
            {
                "type": "done",
                "question": question,
                "answer": "".join(answer_parts),
                "sources": sources,
            }
        )
    except Exception as exc:
        yield emit({"type": "error", "error": f"Question processing failed: {exc}"})


async def health(request):
    try:
        payload = await run_in_threadpool(_health_check)
        return JSONResponse(payload)
    except Exception:
        return JSONResponse(
            {"status": "error", "supabase": "unavailable"},
            status_code=503,
        )


async def api_docs(request):
    return HTMLResponse(
        """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Research Assistant API</title>
  <style>
    body { max-width: 900px; margin: 40px auto; padding: 0 20px; font: 16px/1.5 system-ui, sans-serif; color: #172033; }
    h1, h2 { line-height: 1.2; } code { background: #eef2f7; padding: 2px 5px; border-radius: 4px; }
    pre { overflow-x: auto; padding: 14px; background: #101827; color: #f4f7fb; border-radius: 8px; }
    li { margin: 14px 0; } .method { display: inline-block; min-width: 48px; font-weight: 700; }
  </style>
</head>
<body>
  <h1>Research Assistant API</h1>
  <p>Backend API reference. The frontend is available separately at <code>http://localhost:3000</code>.</p>
  <h2>Health</h2>
  <ul><li><span class="method">GET</span> <code>/health</code> checks the backend and Supabase connection.</li></ul>
  <h2>Authenticated endpoints</h2>
  <p>Send <code>Authorization: Bearer &lt;Supabase access token&gt;</code> and <code>Content-Type: application/json</code>.</p>
  <ul>
    <li><span class="method">GET</span> <code>/sources?project_id=&lt;uuid&gt;</code> lists a project's sources.</li>
    <li><span class="method">POST</span> <code>/sources</code> ingests a source. Body: <code>{"project_id":"&lt;uuid&gt;","url":"https://example.com"}</code>.</li>
    <li><span class="method">POST</span> <code>/automation/ingest</code> ingests a source for automation. Uses the same body as <code>/sources</code>.</li>
    <li><span class="method">POST</span> <code>/chat</code> asks a project question. Body: <code>{"project_id":"&lt;uuid&gt;","question":"Your question","match_count":5}</code>. Add <code>"stream":true</code> for streamed output.</li>
    <li><span class="method">POST</span> <code>/export/pdf</code> exports project chat history. Body: <code>{"project_id":"&lt;uuid&gt;"}</code>.</li>
  </ul>
  <h2>Example health response</h2>
  <pre>{"status":"ok","supabase":"connected"}</pre>
</body>
</html>""",
        media_type="text/html",
    )


async def sources_endpoint(request):
    user_id = await authenticated_user_id(request)
    if not user_id:
        return JSONResponse({"error": "A valid signed-in user is required."}, status_code=401)

    if request.method == "GET":
        project_id = await run_in_threadpool(
            owned_project_id, user_id, request.query_params.get("project_id")
        )
        if not project_id:
            return JSONResponse({"error": "Select a project you own."}, status_code=404)
        try:
            payload = await run_in_threadpool(_list_sources, user_id, project_id)
            return JSONResponse(payload)
        except Exception as exc:
            return JSONResponse({"error": str(exc)}, status_code=500)

    limited = _rate_limit_response(user_id, "source_ingest")
    if limited:
        return limited

    try:
        body = await _read_json_body(request, 8 * 1024)
    except ValueError as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)

    if not isinstance(body, dict):
        return JSONResponse({"error": "Invalid request body."}, status_code=400)
    project_id = await run_in_threadpool(owned_project_id, user_id, body.get("project_id"))
    if not project_id:
        return JSONResponse({"error": "Select a project you own."}, status_code=404)
    raw_url = body.get("url")
    url = raw_url.strip() if isinstance(raw_url, str) else ""
    if not url or len(url) > 2048 or not (url.startswith("http://") or url.startswith("https://")):
        return JSONResponse(
            {"error": "Please provide a valid http:// or https:// URL."},
            status_code=400,
        )

    try:
        result = await run_in_threadpool(_ingest_source, url, user_id, project_id)
    except ValueError as exc:
        return JSONResponse({"error": str(exc)}, status_code=422)
    except Exception as exc:
        return JSONResponse({"error": "Source processing failed. Check the URL and try again."}, status_code=500)

    if result.get("duplicate"):
        return JSONResponse(
            {"error": "This URL has already been added!", **result},
            status_code=409,
        )

    if result.get("empty"):
        return JSONResponse(
            {"error": "No readable text content found at this URL."},
            status_code=422,
        )

    return JSONResponse(result, status_code=201)


async def automation_ingest_endpoint(request):
    user_id = await authenticated_user_id(request)
    if not user_id:
        return JSONResponse({"error": "A valid signed-in user is required."}, status_code=401)

    limited = _rate_limit_response(user_id, "source_ingest")
    if limited:
        return limited

    try:
        body = await _read_json_body(request, 8 * 1024)
    except ValueError as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)

    raw_url = body.get("url") if isinstance(body, dict) else None
    url = raw_url.strip() if isinstance(raw_url, str) else ""
    project_id = await run_in_threadpool(
        owned_project_id, user_id, body.get("project_id") if isinstance(body, dict) else None
    )
    if not project_id:
        return JSONResponse({"error": "Select a project you own."}, status_code=404)
    if not url or len(url) > 2048 or not (url.startswith("http://") or url.startswith("https://")):
        return JSONResponse({"error": "Please provide a valid http:// or https:// URL."}, status_code=400)

    try:
        result = await run_in_threadpool(_ingest_source, url, user_id, project_id)
    except ValueError as exc:
        return JSONResponse({"error": str(exc)}, status_code=422)
    except Exception as exc:
        return JSONResponse({"error": "Source processing failed. Check the URL and try again."}, status_code=500)

    if result.get("duplicate"):
        return JSONResponse({"error": "This URL has already been added!", **result}, status_code=409)
    if result.get("empty"):
        return JSONResponse({"error": "No readable text content found at this URL.", **result}, status_code=422)
    return JSONResponse(result, status_code=201)


async def chat_endpoint(request):
    user_id = await authenticated_user_id(request)
    if not user_id:
        return JSONResponse({"error": "A valid signed-in user is required."}, status_code=401)

    limited = _rate_limit_response(user_id, "chat")
    if limited:
        return limited

    try:
        body = await _read_json_body(request, 24 * 1024)
    except ValueError as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)

    if not isinstance(body, dict):
        return JSONResponse({"error": "Invalid request body."}, status_code=400)

    project_id = await run_in_threadpool(owned_project_id, user_id, body.get("project_id"))
    if not project_id:
        return JSONResponse({"error": "Select a project you own."}, status_code=404)

    raw_question = body.get("question")
    if not isinstance(raw_question, str):
        return JSONResponse({"error": "Please enter a question."}, status_code=400)

    question = raw_question.strip()
    if not question:
        return JSONResponse({"error": "Please enter a question."}, status_code=400)

    raw_match_count = body.get("match_count", 5)
    try:
        match_count = max(1, min(15, int(raw_match_count)))
    except (TypeError, ValueError):
        match_count = 5

    try:
        recent = await run_in_threadpool(get_chat_history, user_id, project_id)
    except Exception as exc:
        return JSONResponse({"error": f"Could not load your private chat memory: {exc}"}, status_code=500)
    conversation_history = [
        {"question": turn["question"], "answer": turn["answer"]}
        for turn in reversed(recent[:6])
    ]
    try:
        system_message = await run_in_threadpool(_get_project_system_message, user_id, project_id)
    except Exception as exc:
        return JSONResponse({"error": f"Could not load project instructions: {exc}"}, status_code=500)

    if body.get("stream") is True:
        return StreamingResponse(
            _stream_question_events(question, match_count, user_id, project_id, conversation_history, system_message),
            media_type="application/x-ndjson",
            headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
        )

    try:
        payload = await run_in_threadpool(
            _ask_question,
            question,
            match_count,
            user_id,
            project_id,
            conversation_history,
            system_message,
        )
        return JSONResponse(payload)
    except Exception as exc:
        return JSONResponse(
            {"error": f"Question processing failed: {exc}"},
            status_code=500,
        )


async def export_pdf_endpoint(request):
    user_id = await authenticated_user_id(request)
    if not user_id:
        return JSONResponse({"error": "A valid signed-in user is required."}, status_code=401)

    try:
        body = await _read_json_body(request, 4 * 1024)
    except ValueError as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)
    project_id = await run_in_threadpool(
        owned_project_id, user_id, body.get("project_id") if isinstance(body, dict) else None
    )
    if not project_id:
        return JSONResponse({"error": "Select a project you own."}, status_code=404)

    try:
        stored_history = await run_in_threadpool(get_chat_history, user_id, project_id)
    except Exception as exc:
        return JSONResponse({"error": f"Could not load your private chat history: {exc}"}, status_code=500)

    if not stored_history:
        return JSONResponse(
            {"error": "At least one Q&A pair is required to export a PDF."},
            status_code=400,
        )

    normalized = [
        {
            "question": str(item.get("question", "")),
            "answer": str(item.get("answer", "")),
        }
        for item in reversed(stored_history)
        if isinstance(item, dict) and item.get("question") and item.get("answer")
    ]

    if not normalized:
        return JSONResponse(
            {"error": "No valid Q&A entries found."},
            status_code=400,
        )

    try:
        pdf_bytes = await run_in_threadpool(generate_pdf, normalized)
    except Exception as exc:
        return JSONResponse(
            {"error": f"PDF generation failed: {exc}"},
            status_code=500,
        )

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": 'attachment; filename="research_assistant_session.pdf"'
        },
    )


app = Starlette(
    routes=[
        Route("/", api_docs, methods=["GET"]),
        Route("/docs", api_docs, methods=["GET"]),
        Route("/health", health, methods=["GET"]),
        Route("/sources", sources_endpoint, methods=["GET", "POST"]),
        Route("/automation/ingest", automation_ingest_endpoint, methods=["POST"]),
        Route("/chat", chat_endpoint, methods=["POST"]),
        Route("/export/pdf", export_pdf_endpoint, methods=["POST"]),
    ]
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ] + [origin.strip() for origin in os.getenv("BACKEND_ALLOWED_ORIGINS", "").split(",") if origin.strip()],
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


if __name__ == "__main__":
    _configure_stdio_for_windowless()
    host = os.getenv("BACKEND_HOST", "127.0.0.1")
    port = int(os.getenv("BACKEND_PORT", "8000"))
    uvicorn.run(
        app,
        host=host,
        port=port,
        timeout_keep_alive=65,
        use_colors=False,
    )
