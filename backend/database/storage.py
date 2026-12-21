
import time

from database.supabase_client import get_supabase_client

supabase = get_supabase_client()


def url_exists(url):
    response = supabase.table("document_chunks") \
        .select("id") \
        .eq("url", url) \
        .limit(1) \
        .execute()

    return len(response.data) > 0


def store_chunk(url, title, content, embedding):
    data = {
        "url": url,
        "title": title,
        "content": content,
        "embedding_cloudflare": embedding
    }

    for attempt in range(3):
        try:
            response = supabase.table("document_chunks").insert(data).execute()
            return response.data
        except Exception as exc:
            message = str(exc).lower()
            class_name = type(exc).__name__.lower()
            transient = any(
                marker in message or marker in class_name
                for marker in (
                    "streamreset",
                    "remote_reset",
                    "remoteprotocolerror",
                    "remotedisconnected",
                    "connection reset",
                    "connection aborted",
                    "timeout",
                )
            )
            if not transient:
                raise

            # A reset can happen after Supabase committed the insert but before
            # the response arrived. Check first to make this retry idempotent.
            try:
                existing = supabase.table("document_chunks") \
                    .select("id") \
                    .eq("url", url) \
                    .eq("content", content) \
                    .limit(1) \
                    .execute()
                if existing.data:
                    return existing.data
            except Exception:
                pass

            if attempt == 2:
                raise RuntimeError(
                    "Supabase connection reset while saving a source chunk after 3 attempts."
                ) from exc
            time.sleep(0.5 * (2 ** attempt))


def get_all_chunks():
    chunks = []
    start = 0
    page_size = 1000
    while True:
        response = supabase.table("document_chunks") \
            .select("id, url, title, content") \
            .range(start, start + page_size - 1) \
            .execute()
        chunks.extend(response.data or [])
        if len(response.data or []) < page_size:
            return chunks
        start += page_size


def get_source_chunks(url):
    chunks = []
    start = 0
    page_size = 1000
    while True:
        response = supabase.table("document_chunks") \
            .select("id, url, title, content") \
            .eq("url", url) \
            .range(start, start + page_size - 1) \
            .execute()
        chunks.extend(response.data or [])
        if len(response.data or []) < page_size:
            return chunks
        start += page_size


def search_similar_chunks(query_embedding, match_count=5):
    response = supabase.rpc(
        "match_document_chunks_cloudflare",
        {
            "query_embedding": query_embedding,
            "match_count": match_count
        }
    ).execute()

    return response.data
