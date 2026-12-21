import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import os
import requests
from dotenv import load_dotenv

from database.supabase_client import get_supabase_client

load_dotenv()

ACCOUNT_ID = os.getenv("CLOUDFLARE_ACCOUNT_ID")
API_TOKEN = os.getenv("CLOUDFLARE_API_TOKEN")

MODEL = "@cf/baai/bge-base-en-v1.5"

API_URL = (
    f"https://api.cloudflare.com/client/v4/accounts/"
    f"{ACCOUNT_ID}/ai/run/{MODEL}"
)

BATCH_SIZE = 20
VECTOR_DIMENSIONS = 768

supabase = get_supabase_client()


def generate_embeddings(texts):
    response = requests.post(
        API_URL,
        headers={
            "Authorization": f"Bearer {API_TOKEN}",
            "Content-Type": "application/json"
        },
        json={"text": texts},
        timeout=120
    )

    response.raise_for_status()

    result = response.json()

    if not result.get("success"):
        raise RuntimeError(f"Cloudflare error: {result.get('errors')}")

    vectors = result["result"]["data"]

    if len(vectors) != len(texts):
        raise ValueError("Number of returned embeddings does not match input.")

    for vector in vectors:
        if len(vector) != VECTOR_DIMENSIONS:
            raise ValueError("Unexpected embedding dimensions.")

    return vectors


def migrate():
    if not ACCOUNT_ID or not API_TOKEN:
        raise ValueError("Cloudflare credentials are missing in .env")

    processed = 0

    print("Starting Cloudflare embedding migration...")
    print("Existing Gemini embeddings will remain untouched.\n")

    while True:
        response = (
            supabase.table("document_chunks")
            .select("id, content")
            .is_("embedding_cloudflare", "null")
            .order("id")
            .limit(BATCH_SIZE)
            .execute()
        )

        rows = response.data

        if not rows:
            break

        texts = [row["content"] for row in rows]
        vectors = generate_embeddings(texts)

        for row, vector in zip(rows, vectors):
            (
                supabase.table("document_chunks")
                .update({"embedding_cloudflare": vector})
                .eq("id", row["id"])
                .execute()
            )

            processed += 1

        print(f"Successfully migrated: {processed} chunks")

    print("\nMigration finished.")
    print(f"Total migrated in this run: {processed}")


if __name__ == "__main__":
    migrate()
