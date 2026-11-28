"""Resources: read-only data the client application chooses to load."""

from mcp.server import MCPServer
from mcp.server.mcpserver.exceptions import ResourceNotFoundError

BOOKS = {
    "9780141439518": {"title": "Pride and Prejudice", "author": "Jane Austen", "year": 1813},
    "9780553380163": {"title": "A Brief History of Time", "author": "Stephen Hawking", "year": 1988},
    "9780060935467": {"title": "To Kill a Mockingbird", "author": "Harper Lee", "year": 1960},
}

mcp = MCPServer("catalog-resources", version="1.0.0")


@mcp.resource("catalog://about", mime_type="application/json")
def about() -> dict:
    """What this catalog holds and how to address a book."""
    # A dict is serialised to JSON text; mime_type tells the client how to read it.
    return {"books": len(BOOKS), "book_uri_template": "books://{isbn}"}


@mcp.resource("books://{isbn}", mime_type="application/json")
def book(isbn: str) -> dict:
    """One book, addressed by its 13-digit ISBN."""
    if isbn not in BOOKS:
        # Resources have no "is_error" result: a miss is a protocol error with the URI attached.
        raise ResourceNotFoundError(f"No book with ISBN {isbn}")
    return {"isbn": isbn, **BOOKS[isbn]}


if __name__ == "__main__":
    mcp.run()
