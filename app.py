
import streamlit as st
import requests
import time

from ingestion.scraper import scrape_url
from ingestion.chunker import chunk_text
from ai.embeddings import generate_embedding
from database.storage import store_chunk, search_similar_chunks, url_exists
from ai.context_builder import build_context
from ai.claude_client import generate_answer
from reports.pdf_export import generate_pdf


st.set_page_config(
    page_title="Research Assistant With Memory",
    page_icon="📚",
    layout="wide"
)

st.title("📚 Research Assistant With Memory")

if "qa_history" not in st.session_state:
    st.session_state.qa_history = []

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
            if url_exists(url):
                st.warning("This URL has already been added!")
                st.stop()
            response = requests.post(
                "https://haxx.app.n8n.cloud/webhook/add-url",
                json={"url": url},
                timeout=30
            )
            response.raise_for_status()

            result = scrape_url(url)
            chunks = chunk_text(result["content"])

            for chunk in chunks:
                vector = generate_embedding(chunk)

                store_chunk(
                    url=result["url"],
                    title=result["title"],
                    content=chunk,
                    embedding=vector
                )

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
            query_embedding = generate_embedding(question)
            results = search_similar_chunks(query_embedding)

            if results:
                context = build_context(results)
                answer = generate_answer(question, context)

                st.session_state.qa_history.append({
                    "question": question,
                    "answer": answer
                })

                st.subheader("Answer")
                st.markdown(answer)

            else:
                st.warning("Not found in the provided sources.")

        except Exception as error:
            st.error(f"Question processing failed: {error}")
    else:
        st.warning("Please enter a question.")

        
if st.session_state.qa_history:
    st.divider()
    st.header("Download Your Research Session")

    pdf_data = generate_pdf(st.session_state.qa_history)

    st.download_button(
        label="📄 Download Q&A Session as PDF",
        data=pdf_data,
        file_name="research_assistant_session.pdf",
        mime="application/pdf"
    )