import ipaddress
import socket
import time
from urllib.parse import urljoin, urlsplit

import requests
from bs4 import BeautifulSoup


MAX_PAGE_BYTES = 8 * 1024 * 1024
MAX_REDIRECTS = 5
ALLOWED_CONTENT_TYPES = {"text/html", "application/xhtml+xml", "text/plain"}
REDIRECT_CODES = {301, 302, 303, 307, 308}
RETRYABLE_CODES = {429, 500, 502, 503, 504}


def _validate_public_url(url):
    if not isinstance(url, str) or len(url) > 2048 or any(ord(char) < 32 for char in url) or "\\" in url:
        raise ValueError("Enter a valid public HTTP or HTTPS URL.")
    try:
        parsed = urlsplit(url)
        hostname = parsed.hostname
        port = parsed.port
    except ValueError as exc:
        raise ValueError("Enter a valid public HTTP or HTTPS URL.") from exc

    if parsed.scheme.lower() not in {"http", "https"} or not hostname or parsed.username or parsed.password:
        raise ValueError("Only public HTTP and HTTPS URLs are allowed.")
    port = port or (443 if parsed.scheme.lower() == "https" else 80)
    if port not in {80, 443}:
        raise ValueError("URLs using custom ports are not allowed.")

    hostname = hostname.rstrip(".").lower()
    if hostname == "localhost" or hostname.endswith((".localhost", ".local", ".internal", ".lan", ".home", ".test")):
        raise ValueError("Local and private network URLs are not allowed.")
    try:
        addresses = [ipaddress.ip_address(hostname)]
    except ValueError:
        try:
            address_info = socket.getaddrinfo(hostname, port, type=socket.SOCK_STREAM)
            addresses = []
            for entry in address_info:
                socket_address = entry[4]
                if not socket_address or not isinstance(socket_address[0], str):
                    continue
                addresses.append(ipaddress.ip_address(socket_address[0]))
        except (OSError, ValueError) as exc:
            raise ValueError("The URL host could not be resolved safely.") from exc
    if not addresses or any(not address.is_global for address in addresses):
        raise ValueError("Local and private network URLs are not allowed.")


def _get_public_response(url):
    current_url = url
    for _ in range(MAX_REDIRECTS + 1):
        _validate_public_url(current_url)
        response = requests.get(
            current_url,
            headers={
                "User-Agent": "Mozilla/5.0 (compatible; ResearchAssistant/1.0)",
                "Accept": "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1",
            },
            timeout=(10, 30),
            allow_redirects=False,
            stream=True,
        )
        if response.status_code in REDIRECT_CODES:
            location = response.headers.get("Location")
            response.close()
            if not location:
                raise ValueError("The source returned an invalid redirect.")
            current_url = urljoin(current_url, location)
            continue
        return response
    raise ValueError("The source redirected too many times.")


def _read_limited_response(response):
    content_type = response.headers.get("Content-Type", "").split(";", 1)[0].strip().lower()
    if content_type not in ALLOWED_CONTENT_TYPES:
        raise ValueError("Only HTML and plain-text pages can be added as sources.")
    declared_length = response.headers.get("Content-Length")
    if declared_length:
        try:
            if int(declared_length) > MAX_PAGE_BYTES:
                raise ValueError("This source is too large to process (8 MB maximum).")
        except ValueError as exc:
            if str(exc).startswith("This source"):
                raise
            raise ValueError("The source returned an invalid content length.") from exc

    chunks = []
    total = 0
    for chunk in response.iter_content(chunk_size=64 * 1024):
        if not chunk:
            continue
        total += len(chunk)
        if total > MAX_PAGE_BYTES:
            raise ValueError("This source is too large to process (8 MB maximum).")
        chunks.append(chunk)
    encoding = response.encoding or "utf-8"
    try:
        return b"".join(chunks).decode(encoding, errors="replace")
    except LookupError:
        return b"".join(chunks).decode("utf-8", errors="replace")


def scrape_url(url):
    last_error = None
    for attempt in range(3):
        response = None
        try:
            response = _get_public_response(url)
            if response.status_code in RETRYABLE_CODES and attempt < 2:
                time.sleep(0.5 * (2 ** attempt))
                continue
            response.raise_for_status()
            content = _read_limited_response(response)
            final_url = response.url
            break
        except requests.RequestException as exc:
            if exc.response is not None and exc.response.status_code not in RETRYABLE_CODES:
                raise ValueError("The source could not be downloaded.") from exc
            last_error = exc
            if attempt == 2:
                raise RuntimeError("Could not download this page after 3 attempts. Check the URL or try again later.") from last_error
            time.sleep(0.5 * (2 ** attempt))
        finally:
            if response is not None:
                response.close()

    soup = BeautifulSoup(content, "html.parser")
    for element in soup(["script", "style", "nav", "footer", "iframe", "object", "embed"]):
        element.decompose()

    title = soup.title.get_text(strip=True) if soup.title else "No title"
    text = soup.get_text(separator=" ", strip=True)
    return {"url": final_url, "title": title[:300], "content": text}
