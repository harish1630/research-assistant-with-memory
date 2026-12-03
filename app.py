from ingestion.scraper import scrape_url
from ingestion.chunker import chunk_text
from ai.embeddings import generate_embedding
from database.storage import store_chunk, search_similar_chunks
import streamlit as st
import requests
import time
from ai.context_builder import build_context
from ai.claude_client import generate_answer

st.set_page_config(
    page_title="Research Assistant With Memory",
    page_icon="📚",
    layout="wide"
)

st.title("📚 Research Assistant With Memory")

st.write(
    "Add research URLs and ask questions across all your sources."
)

st.header("Add Research Sources")

url = st.text_input(
    "Enter a research URL",
    placeholder="https://example.com/article"
)


if st.button("Add URL"):
    if url:
        try:
            # Send URL to n8n
            response = requests.post(
                "https://haxx.app.n8n.cloud/webhook-test/add-url",
                json={"url": url},
                timeout=30
            )
            response.raise_for_status()

            # Scrape webpage
            result = scrape_url(url)

            # Split content into chunks
            chunks = chunk_text(result["content"])

            # Generate embeddings and store chunks
            for chunk in chunks:
                 vector = generate_embedding(chunk)

            store_chunk(
        url=result["url"],
        title=result["title"],
        content=chunk,
        embedding=vector
    )

            time.sleep(1.2)
            st.success(
                f"Successfully processed and stored {len(chunks)} chunks!"
            )

        except Exception as error:
            st.error(f"Processing failed: {error}")

    else:
        st.warning("Please enter a URL.")

        
st.divider()

st.header("Ask Your Research Assistant")

question = st.text_input(
    "Enter your question",
    placeholder="What is cybersecurity?"
)


if st.button("Ask Question"):
    if question:
        try:
            # Generate question embedding
            query_embedding = generate_embedding(question)

            # Retrieve relevant chunks from Supabase
            results = search_similar_chunks(query_embedding)

            if results:
                # Build context with source URLs
                context = build_context(results)

                # Generate answer using Groq
                answer = generate_answer(question, context)

                st.subheader("Answer")
                st.markdown(answer)

            else:
                st.warning("Not found in the provided sources.")

        except Exception as error:
            st.error(f"Question processing failed: {error}")

    else:
        st.warning("Please enter a question.")

   