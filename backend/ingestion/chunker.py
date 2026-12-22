
def chunk_text(text, chunk_size=500, overlap=100):
    if not isinstance(text, str):
        raise TypeError("Text to chunk must be a string.")
    if not isinstance(chunk_size, int) or not isinstance(overlap, int) or chunk_size < 1 or overlap < 0 or overlap >= chunk_size:
        raise ValueError("Chunk size must be positive and overlap must be smaller than chunk size.")

    chunks = []

    start = 0

    while start < len(text):
        end = start + chunk_size

        chunk = text[start:end]
        chunks.append(chunk)

        start += chunk_size - overlap

    return chunks
