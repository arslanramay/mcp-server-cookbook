"""Tools with typed inputs, structured outputs and errors the model can act on."""

from typing import Annotated, Literal

from pydantic import BaseModel, Field

from mcp.server import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from mcp.types import ToolAnnotations

Genre = Literal["fiction", "history", "science"]


class Book(BaseModel):
    isbn: str = Field(description="13-digit ISBN without dashes.")
    title: str
    author: str
    genre: Genre
    year: int


class SearchResult(BaseModel):
    books: list[Book]
    total: int = Field(description="How many books matched before the limit was applied.")


BOOKS = [
    Book(isbn="9780141439518", title="Pride and Prejudice", author="Jane Austen", genre="fiction", year=1813),
    Book(isbn="9780553380163", title="A Brief History of Time", author="Stephen Hawking", genre="science", year=1988),
    Book(isbn="9780140449136", title="The Histories", author="Herodotus", genre="history", year=-430),
    Book(isbn="9780060935467", title="To Kill a Mockingbird", author="Harper Lee", genre="fiction", year=1960),
]

mcp = MCPServer("catalog-tools", version="1.0.0")

# Hints tell a client this tool is safe to auto-approve. They are not enforcement:
# a client may ignore them, so the tool itself must still be harmless.
READ_ONLY = ToolAnnotations(read_only_hint=True, open_world_hint=False)


@mcp.tool(title="Search books", annotations=READ_ONLY)
def search_books(
    query: Annotated[str, Field(min_length=1, max_length=100, description="Words to find in the title or author.")],
    genre: Annotated[Genre | None, Field(description="Only return books in this genre.")] = None,
    limit: Annotated[int, Field(ge=1, le=20, description="Maximum number of books to return.")] = 5,
) -> SearchResult:
    """Search the catalog by title or author.

    Returns matching books with their ISBNs. Call get_book with an ISBN for one book's details.
    """
    q = query.casefold()
    hits = [b for b in BOOKS if q in b.title.casefold() or q in b.author.casefold()]
    if genre is not None:
        hits = [b for b in hits if b.genre == genre]
    return SearchResult(books=hits[:limit], total=len(hits))


@mcp.tool(title="Get a book", annotations=READ_ONLY)
def get_book(
    isbn: Annotated[str, Field(pattern=r"^\d{13}$", description="13-digit ISBN without dashes.")],
) -> Book:
    """Fetch one book by its ISBN."""
    for book in BOOKS:
        if book.isbn == isbn:
            return book
    # The message is written for the model: it says what went wrong and what to try next.
    raise ToolError(f"No book with ISBN {isbn}. Use search_books to find valid ISBNs.")


if __name__ == "__main__":
    mcp.run()
