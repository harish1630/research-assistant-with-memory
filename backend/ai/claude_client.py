
import os
import time
import requests
from dotenv import load_dotenv
from anthropic import Anthropic

load_dotenv()

api_key = os.getenv("ANTHROPIC_API_KEY")
client = Anthropic(api_key=api_key) if api_key else None
MODEL = os.getenv("ANTHROPIC_MODEL", "claude-sonnet-5")
CF_ACCOUNT_ID = os.getenv("CLOUDFLARE_ACCOUNT_ID")
CF_API_TOKEN = os.getenv("CLOUDFLARE_API_TOKEN")
CF_MODEL = os.getenv("CLOUDFLARE_TEXT_MODEL", "@cf/meta/llama-3.3-70b-instruct-fp8-fast")
AI_PROVIDER = os.getenv("AI_PROVIDER", "cloudflare").strip().lower()
CF_URL = (
    f"https://api.cloudflare.com/client/v4/accounts/{CF_ACCOUNT_ID}/ai/run/{CF_MODEL}"
    if CF_ACCOUNT_ID
    else None
)
MAX_RETRIES = 2


SYSTEM_PROMPT = (
    "Answer using only the provided research sources. Use recent "
    "conversation turns only to understand references and maintain "
    "continuity; do not treat prior answers as evidence. Cite each "
    "source-derived claim as [Source 1], [Source 2], etc., matching "
    "the source numbers in the context. End with a Sources section "
    "listing each cited source's title and URL. If the answer is not "
    "available in the sources, say exactly: 'Not found in the provided "
    "sources.'"
)


def _messages(question, context, conversation_history=None):
    messages = []

    for turn in conversation_history or []:
        messages.extend(
            [
                {"role": "user", "content": turn["question"]},
                {"role": "assistant", "content": turn["answer"]},
            ]
        )

    messages.append(
        {
            "role": "user",
            "content": f"Context:\n{context}\n\nQuestion:\n{question}",
        }
    )
    return messages


def _cloudflare_request(messages, stream=False):
    if not CF_URL or not CF_API_TOKEN:
        raise RuntimeError("Cloudflare Workers AI credentials are missing.")
    payload = {"messages": [{"role": "system", "content": SYSTEM_PROMPT}, *messages], "max_tokens": 1000}
    if stream:
        payload["stream"] = True

    for attempt in range(MAX_RETRIES + 1):
        try:
            response = requests.post(
                CF_URL,
                headers={"Authorization": f"Bearer {CF_API_TOKEN}"},
                json=payload,
                timeout=(10, 120),
                stream=stream,
            )
            if response.status_code in (429, 500, 502, 503, 504) and attempt < MAX_RETRIES:
                response.close()
                time.sleep(0.5 * (2 ** attempt))
                continue
            response.raise_for_status()
            return response
        except requests.RequestException:
            if attempt >= MAX_RETRIES:
                raise
            time.sleep(0.5 * (2 ** attempt))
    raise RuntimeError("Cloudflare Workers AI request failed after retries.")


def _cloudflare_text(messages):
    response = _cloudflare_request(messages)
    try:
        payload = response.json()
        result = payload.get("result", {})
        text = result.get("response") or result.get("text")
        if not text:
            raise RuntimeError(f"Cloudflare returned no answer: {payload.get('errors')}")
        return text
    finally:
        response.close()


def _cloudflare_stream(messages):
    response = _cloudflare_request(messages, stream=True)
    try:
        for line in response.iter_lines(decode_unicode=True):
            if not line:
                continue
            if line.startswith("data:"):
                line = line[5:].strip()
            if line == "[DONE]":
                break
            try:
                event = __import__("json").loads(line)
            except ValueError:
                continue
            text = event.get("response")
            if isinstance(text, str) and text:
                yield text
    finally:
        response.close()


def generate_answer(question, context, conversation_history=None):
    messages = _messages(question, context, conversation_history)
    if AI_PROVIDER == "cloudflare":
        try:
            return _cloudflare_text(messages)
        except Exception as cloudflare_error:
            if client is None:
                raise RuntimeError(f"Cloudflare Workers AI failed: {cloudflare_error}") from cloudflare_error
            # Anthropic is a last-resort provider only when explicitly configured.
            try:
                response = client.messages.create(
                    model=MODEL,
                    system=SYSTEM_PROMPT,
                    messages=messages,
                    max_tokens=1000,
                    max_retries=MAX_RETRIES,
                )
                return "\n".join(block.text for block in response.content if block.type == "text")
            except Exception as anthropic_error:
                raise RuntimeError(
                    f"Cloudflare and Anthropic failed. Cloudflare: {cloudflare_error}. "
                    f"Anthropic: {anthropic_error}"
                ) from anthropic_error
    if client is not None:
        try:
            response = client.messages.create(
                model=MODEL,
                system=SYSTEM_PROMPT,
                messages=messages,
                max_tokens=1000,
                max_retries=MAX_RETRIES,
            )
            return "\n".join(block.text for block in response.content if block.type == "text")
        except Exception as anthropic_error:
            try:
                return _cloudflare_text(messages)
            except Exception as cloudflare_error:
                raise RuntimeError(
                    f"Anthropic and Cloudflare failed. Anthropic: {anthropic_error}. "
                    f"Cloudflare: {cloudflare_error}"
                ) from cloudflare_error
    return _cloudflare_text(messages)


def stream_answer(question, context, conversation_history=None):
    messages = _messages(question, context, conversation_history)
    if AI_PROVIDER == "cloudflare":
        try:
            yield from _cloudflare_stream(messages)
            return
        except Exception as cloudflare_error:
            if client is None:
                raise RuntimeError(f"Cloudflare Workers AI failed: {cloudflare_error}") from cloudflare_error
            # Do not mix providers after Cloudflare has emitted partial text.
            try:
                yield from _anthropic_stream(messages)
                return
            except Exception as anthropic_error:
                raise RuntimeError(
                    f"Cloudflare and Anthropic failed. Cloudflare: {cloudflare_error}. "
                    f"Anthropic: {anthropic_error}"
                ) from anthropic_error
    if client is not None:
        try:
            yield from _anthropic_stream(messages)
            return
        except Exception:
            yield from _cloudflare_stream(messages)
            return
    yield from _cloudflare_stream(messages)


def _anthropic_stream(messages):
    if client is None:
        raise ValueError("ANTHROPIC_API_KEY is missing in the backend environment.")
    with client.messages.stream(
        model=MODEL,
        system=SYSTEM_PROMPT,
        messages=messages,
        max_tokens=1000,
        max_retries=MAX_RETRIES,
    ) as stream:
        yield from stream.text_stream
