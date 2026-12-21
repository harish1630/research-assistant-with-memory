from pathlib import Path
import json
import os
import hmac
import sys

ROOT_DIR = Path(__file__).resolve().parent.parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.chdir(ROOT_DIR)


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
from starlette.responses import JSONResponse, Response, StreamingResponse
from starlette.routing import Route

from ai.claude_client import generate_answer, stream_answer
from ai.context_builder import build_context
from ai.embeddings import generate_embedding
from database.storage import (
    get_all_chunks,
    get_source_chunks,
    search_similar_chunks,
    store_chunk,
    url_exists,
)
from database.supabase_client import get_supabase_client
from ingestion.chunker import chunk_text
from ingestion.scraper import scrape_url
from reports.pdf_export import generate_pdf

MAKE_INGEST_TOKEN = os.getenv("MAKE_INGEST_TOKEN", "")


def _health_check():
    client = get_supabase_client()
    return {"status": "ok", "supabase": client is not None}


def _list_sources():
    chunks = get_all_chunks() or []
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


def _ingest_source(url: str):
    if url_exists(url):
        existing_chunks = get_source_chunks(url)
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
        )

    return {
        "status": "ok",
        "url": scraped["url"],
        "title": scraped["title"],
        "chunks_stored": len(chunks),
    }


def _ask_question(question: str, match_count: int, conversation_history=None):
    query_embedding = generate_embedding(question)
    results = search_similar_chunks(query_embedding, match_count=match_count)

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


def _stream_question_events(question: str, match_count: int, conversation_history=None):
    def emit(event):
        return json.dumps(event, ensure_ascii=False) + "\n"

    try:
        query_embedding = generate_embedding(question)
        results = search_similar_chunks(query_embedding, match_count=match_count)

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
    except Exception as exc:
        return JSONResponse({"status": "error", "error": str(exc)}, status_code=500)


async def sources_endpoint(request):
    if request.method == "GET":
        try:
            payload = await run_in_threadpool(_list_sources)
            return JSONResponse(payload)
        except Exception as exc:
            return JSONResponse({"error": str(exc)}, status_code=500)

    try:
        body = await request.json()
    except Exception:
        return JSONResponse({"error": "Invalid JSON body."}, status_code=400)

    url = (body.get("url") or "").strip()
    if not url or not (url.startswith("http://") or url.startswith("https://")):
        return JSONResponse(
            {"error": "Please provide a valid http:// or https:// URL."},
            status_code=400,
        )

    try:
        result = await run_in_threadpool(_ingest_source, url)
    except Exception as exc:
        return JSONResponse({"error": f"Processing failed: {exc}"}, status_code=500)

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
    expected = MAKE_INGEST_TOKEN
    provided = request.headers.get("Authorization", "")
    if not expected or not hmac.compare_digest(provided, f"Bearer {expected}"):
        return JSONResponse({"error": "Unauthorized automation request."}, status_code=401)

    try:
        body = await request.json()
    except Exception:
        return JSONResponse({"error": "Invalid JSON body."}, status_code=400)

    url = (body.get("url") or "").strip() if isinstance(body, dict) else ""
    if not url or not (url.startswith("http://") or url.startswith("https://")):
        return JSONResponse({"error": "Please provide a valid http:// or https:// URL."}, status_code=400)

    try:
        result = await run_in_threadpool(_ingest_source, url)
    except Exception as exc:
        return JSONResponse({"error": f"Processing failed: {exc}"}, status_code=500)

    if result.get("duplicate"):
        return JSONResponse({"error": "This URL has already been added!", **result}, status_code=409)
    if result.get("empty"):
        return JSONResponse({"error": "No readable text content found at this URL.", **result}, status_code=422)
    return JSONResponse(result, status_code=201)


async def chat_endpoint(request):
    try:
        body = await request.json()
    except Exception:
        return JSONResponse({"error": "Invalid JSON body."}, status_code=400)

    if not isinstance(body, dict):
        return JSONResponse({"error": "Invalid request body."}, status_code=400)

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

    raw_history = body.get("conversation_history", [])
    if not isinstance(raw_history, list):
        return JSONResponse(
            {"error": "Conversation history must be a list."},
            status_code=400,
        )

    conversation_history = []
    for turn in raw_history[-6:]:
        if not isinstance(turn, dict):
            continue
        previous_question = turn.get("question")
        previous_answer = turn.get("answer")
        if (
            isinstance(previous_question, str)
            and previous_question.strip()
            and isinstance(previous_answer, str)
            and previous_answer.strip()
        ):
            conversation_history.append(
                {
                    "question": previous_question[:2000],
                    "answer": previous_answer[:4000],
                }
            )

    if body.get("stream") is True:
        return StreamingResponse(
            _stream_question_events(question, match_count, conversation_history),
            media_type="application/x-ndjson",
            headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
        )

    try:
        payload = await run_in_threadpool(
            _ask_question,
            question,
            match_count,
            conversation_history,
        )
        return JSONResponse(payload)
    except Exception as exc:
        return JSONResponse(
            {"error": f"Question processing failed: {exc}"},
            status_code=500,
        )


async def export_pdf_endpoint(request):
    try:
        body = await request.json()
    except Exception:
        return JSONResponse({"error": "Invalid JSON body."}, status_code=400)

    qa_history = body.get("qa_history")
    if not isinstance(qa_history, list) or len(qa_history) == 0:
        return JSONResponse(
            {"error": "At least one Q&A pair is required to export a PDF."},
            status_code=400,
        )

    normalized = [
        {
            "question": str(item.get("question", "")),
            "answer": str(item.get("answer", "")),
        }
        for item in qa_history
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
    ],
    allow_methods=["*"],
    allow_headers=["*"],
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
