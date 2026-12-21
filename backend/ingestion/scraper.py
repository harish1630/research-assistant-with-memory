
import time
import requests
from bs4 import BeautifulSoup


def scrape_url(url):
    last_error = None
    for attempt in range(3):
        try:
            response = requests.get(
                url,
                headers={
                    "User-Agent": "Mozilla/5.0 (compatible; ResearchAssistant/1.0)"
                },
                timeout=(10, 30),
            )
            if response.status_code in (429, 500, 502, 503, 504) and attempt < 2:
                time.sleep(0.5 * (2 ** attempt))
                continue
            response.raise_for_status()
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
                    "Could not download this page after 3 attempts. "
                    "Check the URL or try again later."
                ) from last_error
            time.sleep(0.5 * (2 ** attempt))

    soup = BeautifulSoup(response.text, "html.parser")

    # Remove unnecessary webpage elements
    for element in soup(["script", "style", "nav", "footer"]):
        element.decompose()

    # Extract webpage title
    title = soup.title.get_text(strip=True) if soup.title else "No title"

    # Extract webpage text
    content = soup.get_text(separator=" ", strip=True)

    return {
        "url": url,
        "title": title,
        "content": content
    }
