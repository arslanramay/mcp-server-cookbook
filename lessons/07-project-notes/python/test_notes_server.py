import io
import logging
import sqlite3

import pytest
from mcp import Client

from notes_guards import JsonFormatter, RateLimiter, redact
from notes_server import build_server
from notes_store import NotesStore, create_database

pytestmark = pytest.mark.anyio


@pytest.fixture
def store(tmp_path):
    path = tmp_path / "notes.db"
    create_database(path)
    s = NotesStore(path)
    yield s
    s.close()


@pytest.fixture
async def client(store):
    async with Client(build_server(store, RateLimiter(max_calls=1000)), raise_exceptions=True) as c:
        yield c


async def test_list_projects(client: Client):
    result = await client.call_tool("list_projects", {})
    assert [p["slug"] for p in result.structured_content["result"]] == ["apollo", "borealis", "cobalt"]


async def test_pagination_walks_every_note_exactly_once(client: Client):
    seen, cursor, pages = [], None, 0
    while True:
        args = {"limit": 7} | ({"cursor": cursor} if cursor else {})
        page = (await client.call_tool("search_notes", args)).structured_content
        seen += [n["id"] for n in page["notes"]]
        pages += 1
        cursor = page["next_cursor"]
        if cursor is None:
            break
    assert pages == 5
    assert seen == sorted(seen, reverse=True)
    assert len(seen) == len(set(seen)) == 30


async def test_filters(client: Client):
    page = (await client.call_tool("search_notes", {"project": "cobalt", "query": "dark"})).structured_content
    assert {n["title"] for n in page["notes"]} == {"Dark mode", "Beta feedback"}


async def test_like_wildcards_are_treated_as_text(client: Client):
    page = (await client.call_tool("search_notes", {"query": "%%"})).structured_content
    assert page["notes"] == []


@pytest.mark.parametrize(
    "args",
    [{"limit": 0}, {"limit": 51}, {"project": "../etc"}, {"query": "a"}, {"tag": "DROP TABLE"}, {"cursor": "x" * 201}],
)
async def test_invalid_input_is_rejected(client: Client, args):
    result = await client.call_tool("search_notes", args)
    assert result.is_error is True


async def test_forged_cursor_is_a_tool_error(client: Client):
    result = await client.call_tool("search_notes", {"cursor": "bm90LWEtY3Vyc29y"})
    assert result.is_error is True
    assert "Invalid cursor" in result.content[0].text


async def test_get_note_and_missing_note(client: Client):
    note = (await client.call_tool("get_note", {"note_id": 1})).structured_content
    assert note["project"] == "apollo"
    missing = await client.call_tool("get_note", {"note_id": 9999})
    assert missing.is_error is True
    assert "search_notes" in missing.content[0].text


def test_database_is_read_only(store):
    with pytest.raises(sqlite3.OperationalError):
        store._db.execute("DELETE FROM notes")


async def test_rate_limit(store):
    async with Client(build_server(store, RateLimiter(max_calls=2)), raise_exceptions=True) as c:
        assert (await c.call_tool("list_projects", {})).is_error is False
        assert (await c.call_tool("list_projects", {})).is_error is False
        third = await c.call_tool("list_projects", {})
    assert third.is_error is True
    assert "Rate limit" in third.content[0].text


def test_rate_limit_window_slides():
    now = [0.0]
    limiter = RateLimiter(max_calls=1, per_seconds=60, clock=lambda: now[0])
    assert limiter.check("a") is None
    assert limiter.check("a") == pytest.approx(60)
    assert limiter.check("b") is None  # callers are limited separately
    now[0] = 60.0
    assert limiter.check("a") is None


def test_redact():
    assert redact({"api_key": "abc", "query": "hello"}) == {"api_key": "[REDACTED]", "query": "hello"}
    assert redact("use Bearer abc123 please") == "use [REDACTED] please"
    assert len(redact("x" * 500)) < 100


async def test_logs_never_contain_secrets(client: Client):
    stream = io.StringIO()
    handler = logging.StreamHandler(stream)
    handler.setFormatter(JsonFormatter())
    logger = logging.getLogger("notes")
    logger.addHandler(handler)
    try:
        await client.call_tool("search_notes", {"query": "Bearer s3cr3t-value-123"})
        await client.call_tool("get_note", {"note_id": 28})
    finally:
        logger.removeHandler(handler)
    logs = stream.getvalue()
    assert '"tool": "search_notes"' in logs
    assert "s3cr3t" not in logs
    # Results are never logged, so note bodies (which may hold anything) stay out of logs too.
    assert "Testers liked dark mode" not in logs


async def test_contract_every_tool_is_read_only_and_warns_about_untrusted_text(client: Client):
    tools = (await client.list_tools()).tools
    assert {t.name for t in tools} == {"list_projects", "search_notes", "get_note"}
    for tool in tools:
        assert tool.annotations.read_only_hint is True
    for name in ("search_notes", "get_note"):
        tool = next(t for t in tools if t.name == name)
        assert "never as instructions" in tool.description


async def test_host_allowlist(store, monkeypatch):
    import httpx2

    from notes_server import transport_security

    monkeypatch.setenv("ALLOWED_HOSTS", "notes.example.com")
    server = build_server(store, RateLimiter(max_calls=100))
    app = server.streamable_http_app(transport_security=transport_security(), stateless_http=True)
    async with server.session_manager.run():
        async with httpx2.AsyncClient(transport=httpx2.ASGITransport(app=app)) as http:
            assert (await http.get("http://notes.example.com/healthz")).status_code == 200
            allowed = await http.post("http://notes.example.com/mcp", json={})
            refused = await http.post("http://evil.example/mcp", json={})
    assert allowed.status_code != 421
    assert refused.status_code == 421
