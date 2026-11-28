import pytest
from mcp import Client, MCPError

from catalog_prompts import mcp

pytestmark = pytest.mark.anyio


@pytest.fixture
async def client():
    async with Client(mcp, raise_exceptions=True) as c:
        yield c


async def test_prompts_are_listed_with_arguments(client: Client):
    prompts = {p.name: p for p in (await client.list_prompts()).prompts}
    assert set(prompts) == {"summarise_book", "reading_plan"}
    args = {a.name: a for a in prompts["summarise_book"].arguments}
    assert args["isbn"].required is True
    assert args["audience"].required is False
    assert prompts["summarise_book"].title == "Summarise a book"


async def test_summarise_embeds_the_record(client: Client):
    result = await client.get_prompt("summarise_book", {"isbn": "9780141439518", "audience": "child"})
    first, second = result.messages
    assert first.content.type == "resource"
    assert '"Jane Austen"' in first.content.resource.text
    assert "child reader" in second.content.text


async def test_reading_plan_seeds_an_assistant_turn(client: Client):
    result = await client.get_prompt("reading_plan", {"topic": "astronomy"})
    assert [m.role for m in result.messages] == ["user", "assistant"]


async def test_missing_required_argument_fails_the_request(client: Client):
    with pytest.raises(MCPError):
        await client.get_prompt("summarise_book", {})


async def test_unknown_book_fails_the_request(client: Client):
    with pytest.raises(MCPError) as exc:
        await client.get_prompt("summarise_book", {"isbn": "0000000000000"})
    assert exc.value.error.code == -32602
    assert exc.value.error.message == "No book with ISBN 0000000000000"
