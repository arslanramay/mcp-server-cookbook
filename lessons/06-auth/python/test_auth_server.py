from contextlib import asynccontextmanager

import httpx2
import pytest
from mcp import Client
from mcp.client.streamable_http import streamable_http_client

from auth_server import PORT, mcp

pytestmark = pytest.mark.anyio

# No socket is opened. The port only makes the Host header match the localhost allowlist.
BASE = f"http://127.0.0.1:{PORT}"


@pytest.fixture
async def app():
    app = mcp.streamable_http_app()
    async with mcp.session_manager.run():
        yield app


def http(app, token: str | None = None) -> httpx2.AsyncClient:
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    return httpx2.AsyncClient(transport=httpx2.ASGITransport(app=app), base_url=BASE, headers=headers)


@asynccontextmanager
async def mcp_client(app, token: str):
    async with http(app, token) as h:
        async with Client(streamable_http_client(f"{BASE}/mcp", http_client=h)) as client:
            yield client


async def test_no_token_gets_401_with_a_discovery_pointer(app):
    async with http(app) as h:
        response = await h.post("/mcp", json={})
    assert response.status_code == 401
    challenge = response.headers["www-authenticate"]
    assert challenge.startswith("Bearer ")
    assert f'resource_metadata="{BASE}/.well-known/oauth-protected-resource/mcp"' in challenge


async def test_protected_resource_metadata(app):
    async with http(app) as h:
        response = await h.get("/.well-known/oauth-protected-resource/mcp")
    doc = response.json()
    assert doc["resource"] == f"{BASE}/mcp"
    assert doc["authorization_servers"] == ["https://auth.example.com/"]
    assert doc["scopes_supported"] == ["notes:read"]


@pytest.mark.parametrize("token", ["not-a-real-token", "other-server-token", "expired-token"])
async def test_bad_tokens_are_rejected(app, token):
    async with http(app, token) as h:
        response = await h.post("/mcp", json={})
    assert response.status_code == 401


async def test_reader_can_read_but_not_write(app):
    async with mcp_client(app, "reader-token") as client:
        who = await client.call_tool("whoami", {})
        assert who.content[0].text == "reader-app (scopes: notes:read)"
        assert (await client.call_tool("list_notes", {})).is_error is False
        denied = await client.call_tool("add_note", {"text": "hi"})
        assert denied.is_error is True
        assert "notes:write" in denied.content[0].text


async def test_writer_can_write(app):
    async with mcp_client(app, "writer-token") as client:
        result = await client.call_tool("add_note", {"text": "ship it"})
    assert result.is_error is False
    assert "writer-app" in result.content[0].text


async def test_write_tool_fails_closed_without_http_auth():
    # In-process (and stdio) there is no Authorization header, so no token at all.
    async with Client(mcp, raise_exceptions=True) as client:
        result = await client.call_tool("add_note", {"text": "sneaky"})
    assert result.is_error is True
