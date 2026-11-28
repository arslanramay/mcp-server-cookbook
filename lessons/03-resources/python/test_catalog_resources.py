import json

import pytest
from mcp import Client, MCPError

from catalog_resources import mcp

pytestmark = pytest.mark.anyio


@pytest.fixture
async def client():
    async with Client(mcp, raise_exceptions=True) as c:
        yield c


async def test_static_resource_is_listed(client: Client):
    resources = (await client.list_resources()).resources
    assert [str(r.uri) for r in resources] == ["catalog://about"]
    assert resources[0].mime_type == "application/json"


async def test_template_is_listed_separately(client: Client):
    templates = (await client.list_resource_templates()).resource_templates
    assert [t.uri_template for t in templates] == ["books://{isbn}"]


async def test_read_static_resource(client: Client):
    result = await client.read_resource("catalog://about")
    assert json.loads(result.contents[0].text) == {"books": 3, "book_uri_template": "books://{isbn}"}


async def test_read_through_template(client: Client):
    result = await client.read_resource("books://9780141439518")
    content = result.contents[0]
    assert str(content.uri) == "books://9780141439518"
    assert json.loads(content.text)["author"] == "Jane Austen"


async def test_missing_book_is_a_protocol_error(client: Client):
    with pytest.raises(MCPError) as exc:
        await client.read_resource("books://0000000000000")
    assert exc.value.error.code == -32602
    assert exc.value.error.data == {"uri": "books://0000000000000"}
