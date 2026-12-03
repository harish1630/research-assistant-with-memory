
from io import BytesIO
import re
import unicodedata
from xml.sax.saxutils import escape

from reportlab.lib.pagesizes import A4
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer
)
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import inch


def clean_text(text):
    text = unicodedata.normalize("NFKD", str(text))
    text = text.encode("ascii", "ignore").decode("ascii")

    # Remove Markdown bold and italic markers
    text = text.replace("**", "")
    text = text.replace("__", "")
    text = text.replace("*", "")

    return escape(text).replace("\n", "<br/>")


def generate_pdf(qa_history):
    buffer = BytesIO()

    document = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        rightMargin=40,
        leftMargin=40,
        topMargin=40,
        bottomMargin=40
    )

    styles = getSampleStyleSheet()
    story = []

    story.append(
        Paragraph(
            "Research Assistant - Q&amp;A Session",
            styles["Title"]
        )
    )

    story.append(Spacer(1, 0.3 * inch))

    for index, item in enumerate(qa_history, start=1):

        story.append(
            Paragraph(
                f"<b>Question {index}:</b> "
                f"{clean_text(item['question'])}",
                styles["Normal"]
            )
        )

        story.append(Spacer(1, 0.15 * inch))

        story.append(
            Paragraph(
                clean_text(item["answer"]),
                styles["Normal"]
            )
        )

        story.append(Spacer(1, 0.3 * inch))

    document.build(story)

    buffer.seek(0)
    return buffer.getvalue()
