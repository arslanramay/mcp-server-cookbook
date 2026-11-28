import pytest
from mcp import Client, MCPError
from mcp.types import ElicitResult

from secure_server import build_server, strip_hidden

pytestmark = pytest.mark.anyio


def answering(action: str, confirm: bool | None = None):
    asked: list[str] = []

    async def callback(context, params):
        asked.append(params.message)
        content = {"confirm": confirm} if confirm is not None else None
        return ElicitResult(action=action, content=content)

    return callback, asked


async def tool_names(server) -> set[str]:
    async with Client(server, raise_exceptions=True) as client:
        return {t.name for t in (await client.list_tools()).tools}


async def test_destructive_tool_is_absent_by_default():
    assert await tool_names(build_server(allow_writes=False)) == {"read_note"}


async def test_destructive_tool_is_annotated_when_enabled():
    server = build_server(allow_writes=True)
    async with Client(server, raise_exceptions=True) as client:
        tools = {t.name: t for t in (await client.list_tools()).tools}
    assert tools["delete_note"].annotations.destructive_hint is True
    # The confirmation is filled by the resolver, so the model cannot supply it.
    assert set(tools["delete_note"].input_schema["properties"]) == {"note_id"}


async def test_delete_happens_only_after_the_user_confirms():
    server = build_server(allow_writes=True)
    callback, asked = answering("accept", confirm=True)
    async with Client(server, elicitation_callback=callback) as client:
        result = await client.call_tool("delete_note", {"note_id": 1})
        assert result.content[0].text == "Deleted note 1."
        assert (await client.call_tool("read_note", {"note_id": 1})).is_error is True
    assert "Delete note 1" in asked[0]


@pytest.mark.parametrize("action,confirm", [("decline", None), ("cancel", None), ("accept", False)])
async def test_anything_but_a_yes_keeps_the_note(action, confirm):
    server = build_server(allow_writes=True)
    callback, _ = answering(action, confirm)
    async with Client(server, elicitation_callback=callback) as client:
        result = await client.call_tool("delete_note", {"note_id": 1})
        assert result.content[0].text.startswith("Not deleted")
        assert (await client.call_tool("read_note", {"note_id": 1})).is_error is False


async def test_a_client_that_cannot_ask_the_user_cannot_delete():
    server = build_server(allow_writes=True)
    async with Client(server) as client:  # no elicitation_callback: no way to ask a human
        with pytest.raises(MCPError):
            await client.call_tool("delete_note", {"note_id": 1})
        assert (await client.call_tool("read_note", {"note_id": 1})).is_error is False


async def test_untrusted_output_is_labelled_and_cleaned():
    async with Client(build_server(allow_writes=False), raise_exceptions=True) as client:
        note = (await client.call_tool("read_note", {"note_id": 2})).structured_content
    assert note["trust"] == "untrusted"
    assert "​" not in note["text"]


def test_strip_hidden():
    assert strip_hidden("a​b‮c\U000e0041d\x07e\nf") == "abcde\nf"
