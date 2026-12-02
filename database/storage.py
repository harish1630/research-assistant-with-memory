
from database.supabase_client import get_supabase_client

supabase = get_supabase_client()


def store_chunk(url, title, content, embedding):
    data = {
        "url": url,
        "title": title,
        "content": content,
        "embedding": embedding
    }

    response = supabase.table("document_chunks").insert(data).execute()

    return response.data


#retriveal chuncks(supabase la irundhu stored content yadhuthunu varum)

def get_all_chunks():
    response = supabase.table("document_chunks") \
        .select("id, url, title, content") \
        .execute()

    return response.data

    #similarity search ( most revelant search in supabase document )

def search_similar_chunks(query_embedding, match_count=5):
    response = supabase.rpc(
        "match_document_chunks",
        {
            "query_embedding": query_embedding,
            "match_count": match_count
        }
    ).execute()

    return response.data