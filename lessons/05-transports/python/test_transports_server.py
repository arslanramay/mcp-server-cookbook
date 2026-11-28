import sys
from pathlib import Path

import httpx2
import pytest
from mcp import Client, StdioServerParameters
from mcp.client.streamable_http import streamable_http_client

from transports_server import mcp

pytestmark = pytest.mark.anyio

SERVER_FILE = str(Path(__file__).with_name("transports_server.py"))


async def test_stdio_spawns_the_real_process():
    params = StdioServerParameters(command=sys.executable, args=[SERVER_FILE])
    async with Client(params) as client:
        result = await client.call_tool("echo", {"text": "over a pipe"})
    assert result.content[0].text == "over a pipe"


@pytest.fixture
async def http_client():
    """An httpx client wired straight into the ASGI app: real HTTP semantics, no socket.

    The port in base_url is never opened. It only makes the Host header match the
    SDK's localhost allowlist, which expects a port.
    """
    app = mcp.streamable_http_app()
    # Normally the app's lifespan starts the session manager; ASGITransport does not run lifespans.
    async with mcp.session_manager.run():
        async with httpx2.AsyncClient(transport=httpx2.ASGITransport(app=app), base_url="http://127.0.0.1:8105") as http:
            yield http


async def test_streamable_http_in_process(http_client: httpx2.AsyncClient):
    async with Client(streamable_http_client("http://127.0.0.1:8105/mcp", http_client=http_client)) as client:
        result = await client.call_tool("echo", {"text": "over http"})
    assert result.content[0].text == "over http"


async def test_health_route(http_client: httpx2.AsyncClient):
    response = await http_client.get("/healthz")
    assert response.json() == {"status": "ok"}


async def test_dns_rebinding_protection_rejects_foreign_hosts(http_client: httpx2.AsyncClient):
    # The default app only answers requests addressed to localhost (see lesson 09 for real hostnames).
    response = await http_client.post("/mcp", headers={"Host": "evil.example"}, json={})
    assert response.status_code == 421
