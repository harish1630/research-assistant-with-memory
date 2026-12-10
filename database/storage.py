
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

    response = supabase.table("document_chunks").insert(data).execute()

    return response.data


def get_all_chunks():
    response = supabase.table("document_chunks") \
        .select("id, url, title, content") \
        .execute()

    return response.data


def search_similar_chunks(query_embedding, match_count=5):
    response = supabase.rpc(
        "match_document_chunks_cloudflare",
        {
            "query_embedding": query_embedding,
            "match_count": match_count
        }
    ).execute()

    return response.data
