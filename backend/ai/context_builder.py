
def build_context(chunks):
    context_parts = []

    for index, chunk in enumerate(chunks, start=1):
        source = f"""
Source {index}
Title: {chunk['title']}
URL: {chunk['url']}

Content:
{chunk['content']}
"""
        context_parts.append(source)

    return "\n".join(context_parts)
