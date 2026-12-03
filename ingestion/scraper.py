
import requests
from bs4 import BeautifulSoup


def scrape_url(url):
    response = requests.get(
    url,
    headers={
        "User-Agent": "ResearchAssistant/1.0 (Educational Research Project)"
    },
    timeout=20
)
    response.raise_for_status()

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
