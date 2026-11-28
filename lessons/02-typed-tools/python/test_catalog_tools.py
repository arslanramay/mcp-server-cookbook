import pytest
from mcp import Client

from catalog_tools import mcp

pytestmark = pytest.mark.anyio


@pytest.fixture
async def client():
    async with Client(mcp, raise_exceptions=True) as c:
        yield c


async def test_search_returns_structured_content(client: Client):
    result = await client.call_tool("search_books", {"query": "austen"})
    assert result.is_error is False
    assert result.structured_content["total"] == 1
    assert result.structured_content["books"][0]["isbn"] == "9780141439518"


async def test_genre_filter_and_limit(client: Client):
    result = await client.call_tool("search_books", {"query": "e", "genre": "fiction", "limit": 1})
    data = result.structured_content
    assert data["total"] == 2
    assert len(data["books"]) == 1


async def test_invalid_input_is_rejected_before_the_function_runs(client: Client):
    result = await client.call_tool("search_books", {"query": "a", "limit": 500})
    assert result.is_error is True
    assert "less than or equal to 20" in result.content[0].text


async def test_unknown_genre_is_rejected(client: Client):
    result = await client.call_tool("search_books", {"query": "a", "genre": "poetry"})
    assert result.is_error is True


async def test_missing_book_is_a_tool_error_with_a_hint(client: Client):
    result = await client.call_tool("get_book", {"isbn": "0000000000000"})
    assert result.is_error is True
    assert "Use search_books" in result.content[0].text
    assert result.structured_content is None


async def test_get_book_returns_the_model(client: Client):
    result = await client.call_tool("get_book", {"isbn": "9780553380163"})
    assert result.structured_content["author"] == "Stephen Hawking"


async def test_tool_contract(client: Client):
    """Contract test: fails loudly if a change alters what models and clients see."""
    tools = {t.name: t for t in (await client.list_tools()).tools}
    search = tools["search_books"]
    assert search.input_schema["required"] == ["query"]
    assert search.input_schema["properties"]["limit"]["maximum"] == 20
    assert search.annotations.read_only_hint is True
    assert set(search.output_schema["properties"]) == {"books", "total"}
    assert tools["get_book"].input_schema["properties"]["isbn"]["pattern"] == r"^\d{13}$"
    for tool in tools.values():
        assert tool.description, f"{tool.name} has no description"
