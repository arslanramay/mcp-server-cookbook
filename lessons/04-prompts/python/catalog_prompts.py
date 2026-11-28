"""Prompts: message templates a person picks from a menu in their client."""

import json
from typing import Annotated, Literal

from pydantic import Field

from mcp import MCPError
from mcp.server import MCPServer
from mcp.server.mcpserver.prompts.base import AssistantMessage, Message, UserMessage
from mcp.types import INVALID_PARAMS, EmbeddedResource, TextResourceContents

BOOKS = {
    "9780141439518": {"title": "Pride and Prejudice", "author": "Jane Austen", "year": 1813},
    "9780553380163": {"title": "A Brief History of Time", "author": "Stephen Hawking", "year": 1988},
}

mcp = MCPServer("catalog-prompts", version="1.0.0")


@mcp.prompt(title="Summarise a book")
def summarise_book(
    isbn: Annotated[str, Field(description="13-digit ISBN of the book to summarise.")],
    audience: Annotated[Literal["child", "adult"], Field(description="Who the summary is for.")] = "adult",
) -> list[Message]:
    """Summarise one book from the catalog for a chosen audience."""
    book = BOOKS.get(isbn)
    if book is None:
        # Prompts have no tool-style error result. MCPError reaches the client verbatim;
        # any other exception is reported only as "Internal server error".
        raise MCPError(INVALID_PARAMS, f"No book with ISBN {isbn}")
    # Embedding the record (rather than pasting it into the sentence) lets the client
    # show it as an attachment and keeps data visibly separate from instructions.
    record = EmbeddedResource(
        type="resource",
        resource=TextResourceContents(
            uri=f"books://{isbn}", mime_type="application/json", text=json.dumps({"isbn": isbn, **book})
        ),
    )
    return [
        UserMessage(record),
        UserMessage(f"Summarise the book above in five sentences for an {audience} reader."),
    ]


@mcp.prompt(title="Plan my reading")
def reading_plan(topic: Annotated[str, Field(description="A subject you want to learn about.")]) -> list[Message]:
    """Start a conversation that builds a four-week reading plan."""
    return [
        UserMessage(f"I want to learn about {topic}. Build me a four-week reading plan."),
        # A pre-filled assistant turn steers the next reply without the user typing it.
        AssistantMessage("Before I suggest books: how many hours a week can you read?"),
    ]


if __name__ == "__main__":
    mcp.run()
