# Research Assistant With Memory

A Retrieval-Augmented Generation (RAG) application that allows users to add research URLs and ask questions across multiple sources. The application retrieves relevant content and generates answers with source citations.

## Features

- Add multiple research URLs.
- Extract webpage content.
- Split content into smaller chunks.
- Generate embeddings for each chunk.
- Store content and embeddings in Supabase.
- Search relevant information using vector similarity.
- Generate answers using Groq AI.
- Display source citations and URLs.
- Provide a fallback when information is not found in the sources.
- Maintain knowledge across application sessions.
- Download the Q&A session as a PDF.

## Technology Stack

- Python
- Streamlit
- n8n
- Groq API (`openai/gpt-oss-120b`)
- Google Gemini Embeddings (`gemini-embedding-001`)
- Supabase PostgreSQL with pgvector
- BeautifulSoup
- ReportLab
- python-dotenv

**Note:** The implementation uses Groq instead of Claude, Gemini instead of OpenAI Embeddings, and Supabase pgvector instead of ChromaDB.

## Project Structure

```text
Research assistant/
│
├── ai/
│   ├── embeddings.py
│   ├── context_builder.py
│   └── claude_client.py
│
├── database/
│   ├── supabase_client.py
│   └── storage.py
│
├── ingestion/
│   ├── scraper.py
│   └── chunker.py
│
├── reports/
│   └── pdf_export.py
│
├── automation/
├── data/
├── app.py
├── config.py
├── requirements.txt
├── workflow.json
├── .env
└── .gitignore
```

## Installation

1. Clone the repository:

```bash
git clone https://github.com/harish1630/research-assistant-with-memory.git
```

2. Enter the project directory:

```bash
cd "Research assistant"
```

3. Create a virtual environment:

```bash
python -m venv venv
```

4. Activate the environment on Windows:

```powershell
.\venv\Scripts\activate
```

5. Install dependencies:

```bash
pip install -r requirements.txt
```

## Environment Variables

Create a `.env` file in the project root.

Configure these variables:

```env
SUPABASE_URL=your_supabase_url
SUPABASE_KEY=your_supabase_secret_key
GEMINI_API_KEY=your_gemini_api_key
GROQ_API_KEY=your_groq_api_key
```

Never publish your actual API keys or `.env` file.

## Database Setup

Create a Supabase project and enable the PostgreSQL vector extension.

Create the `document_chunks` table with a 768-dimensional vector column and configure the `match_document_chunks` similarity-search function.

## Run the Application

Start the Streamlit application:

```bash
python -m streamlit run app.py
```

Open:

```text
http://localhost:8501
```

## Usage

1. Enter a research URL.
2. Click **Add URL**.
3. Wait for content extraction, embedding generation, and storage.
4. Enter a research question.
5. Click **Ask Question**.
6. Review the generated answer and source citations.
7. Download the Q&A session as a PDF.

## AI Model Selection

- **LLM:** Groq `openai/gpt-oss-120b`
- **Embedding model:** Google Gemini `gemini-embedding-001`
- **Vector dimensions:** 768

## Workflow

The n8n workflow receives submitted URLs and performs an HTTP request to retrieve webpage content. The Python application handles content extraction, chunking, embedding generation, and Supabase storage.

The exported workflow configuration is available in `workflow.json`.

## Security

- API credentials are stored in environment variables.
- `.env` is excluded through `.gitignore`.
- Supabase credentials are used by the backend application.

## Project Goal

To build a research assistant that can understand information from multiple web sources, answer questions using retrieved content, provide source references, and preserve its knowledge for future sessions.