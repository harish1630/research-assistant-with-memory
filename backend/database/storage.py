
import time

from database.supabase_client import get_supabase_client

supabase = get_supabase_client()


def url_exists(url, user_id, project_id):
    response = supabase.table("document_chunks") \
        .select("id") \
        .eq("url", url) \
        .eq("user_id", user_id) \
        .eq("project_id", project_id) \
        .limit(1) \
        .execute()

    return len(response.data) > 0


def store_chunk(url, title, content, embedding, user_id, project_id):
    data = {
        "url": url,
        "title": title,
        "content": content,
        "embedding_cloudflare": embedding,
        "user_id": user_id,
        "project_id": project_id,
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
                    .eq("user_id", user_id) \
                    .eq("project_id", project_id) \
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


def get_all_chunks(user_id, project_id):
    chunks = []
    start = 0
    page_size = 1000
    while True:
        response = supabase.table("document_chunks") \
            .select("id, url, title, content") \
            .eq("user_id", user_id) \
            .eq("project_id", project_id) \
            .range(start, start + page_size - 1) \
            .execute()
        chunks.extend(response.data or [])
        if len(response.data or []) < page_size:
            return chunks
        start += page_size


def get_source_chunks(url, user_id, project_id):
    chunks = []
    start = 0
    page_size = 1000
    while True:
        response = supabase.table("document_chunks") \
            .select("id, url, title, content") \
            .eq("url", url) \
            .eq("user_id", user_id) \
            .eq("project_id", project_id) \
            .range(start, start + page_size - 1) \
            .execute()
        chunks.extend(response.data or [])
        if len(response.data or []) < page_size:
            return chunks
        start += page_size


def search_similar_chunks(query_embedding, user_id, project_id, match_count=5):
    response = supabase.rpc(
        "match_project_document_chunks",
        {
            "query_embedding": query_embedding,
            "match_count": match_count,
            "owner_id": user_id,
            "target_project_id": project_id,
        }
    ).execute()

    return response.data


def get_chat_history(user_id, project_id):
    turns = []
    start = 0
    page_size = 1000
    while True:
        response = supabase.table("chat_history") \
            .select("question, answer, created_at") \
            .eq("user_id", user_id) \
            .eq("project_id", project_id) \
            .order("created_at", desc=True) \
            .range(start, start + page_size - 1) \
            .execute()
        turns.extend(response.data or [])
        if len(response.data or []) < page_size:
            return turns
        start += page_size
