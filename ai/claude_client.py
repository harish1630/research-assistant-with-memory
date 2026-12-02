
import os
from dotenv import load_dotenv
from groq import Groq

load_dotenv()

client = Groq(
    api_key=os.getenv("GROQ_API_KEY")
)


def generate_answer(question, context):
    response = client.chat.completions.create(
        model="openai/gpt-oss-120b",
        messages=[
            {
                "role": "system",
                "content": (
                   "Answer the question using only the provided sources. "
                   "Whenever you use information from a source, cite it using "
                   "[Source 1], [Source 2], etc. matching the source numbers "
                   "in the context. At the end, include a Sources section "
                   "listing each cited source with its title and URL. "
                   "If the answer is not available in the sources, say "
                   "'Not found in the provided sources.'"
                )
            },
            {
                "role": "user",
                "content": f"Context:\n{context}\n\nQuestion:\n{question}"
            }
        ],
        temperature=0.2,
        max_tokens=1000
    )

    return response.choices[0].message.content
