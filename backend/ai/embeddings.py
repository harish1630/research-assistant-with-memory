
import os
import time
import requests
from dotenv import load_dotenv

load_dotenv()

ACCOUNT_ID = os.getenv("CLOUDFLARE_ACCOUNT_ID")
API_TOKEN = os.getenv("CLOUDFLARE_API_TOKEN")

MODEL = "@cf/baai/bge-base-en-v1.5"

API_URL = (
    f"https://api.cloudflare.com/client/v4/accounts/"
    f"{ACCOUNT_ID}/ai/run/{MODEL}"
)


def generate_embedding(text):
    if not ACCOUNT_ID or not API_TOKEN:
        raise ValueError("Cloudflare credentials missing in .env")
    if not isinstance(text, str) or not text.strip() or len(text) > 12000:
        raise ValueError("Embedding text must contain 1 to 12,000 characters.")

    last_error = None
    for attempt in range(3):
        response = None
        try:
            response = requests.post(
                API_URL,
                headers={
                    "Authorization": f"Bearer {API_TOKEN}",
                    "Content-Type": "application/json"
                },
                json={"text": [text]},
                timeout=(10, 60)
            )
            response.raise_for_status()
            result = response.json()
            break
        except requests.RequestException as exc:
            if (
                isinstance(exc, requests.HTTPError)
                and exc.response is not None
                and exc.response.status_code not in (429, 500, 502, 503, 504)
            ):
                raise
            last_error = exc
            if attempt == 2:
                raise RuntimeError(
                    "Cloudflare embedding request failed after 3 attempts. "
                    "Check network access to api.cloudflare.com and try again."
                ) from last_error
            time.sleep(0.5 * (2 ** attempt))
        finally:
            if response is not None:
                response.close()

    if not result.get("success"):
        raise RuntimeError(f"Cloudflare API error: {result.get('errors')}")

    embedding = result["result"]["data"][0]

    if len(embedding) != 768:
        raise ValueError(
            f"Expected 768 dimensions, received {len(embedding)}"
        )

    return embedding
