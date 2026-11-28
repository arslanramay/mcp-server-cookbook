import pytest
from mcp import Client

from hello_server import mcp

pytestmark = pytest.mark.anyio


async def test_lists_the_tool():
    async with Client(mcp, raise_exceptions=True) as client:
        tools = await client.list_tools()
    assert [t.name for t in tools.tools] == ["say_hello"]


async def test_calls_the_tool():
    async with Client(mcp, raise_exceptions=True) as client:
        result = await client.call_tool("say_hello", {"name": "Ada"})
    assert result.is_error is False
    assert result.content[0].text == "Hello, Ada!"
    assert result.structured_content == {"result": "Hello, Ada!"}
