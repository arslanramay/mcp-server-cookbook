# 01 · Hello tool: the smallest MCP server

The smallest useful MCP server: one tool that greets someone by name, in Python and in TypeScript, plus a test that calls it.

## What you will learn

- What an MCP server is made of: a name, a version and some tools.
- How the SDK turns a function into a tool the model can call.
- How to call your tool from the MCP Inspector and from a test.

## The idea in one paragraph

An MCP server is a program that offers **tools** (functions a model can call), **resources** (data an app can read) and **prompts** (templates a person can pick) to an MCP **host**, such as Claude Desktop, Claude Code, Cursor or VS Code. The host runs a **client** that speaks the protocol to your server. If you have written an Express or FastAPI route, a tool is the same kind of thing: a named handler with a validated input. The difference is that the caller is a language model, so the description you write is part of the interface.

## The code

| | Python | TypeScript |
|---|---|---|
| Server | [python/hello_server.py](python/hello_server.py) | [typescript/server.ts](typescript/server.ts) |
| Tests | [python/test_hello_server.py](python/test_hello_server.py) | [typescript/server.test.ts](typescript/server.test.ts) |

**Python** uses `MCPServer` from the official SDK. The function name becomes the tool name, the docstring becomes the description, and the type hints become the input schema:

```python
mcp = MCPServer("hello", version="1.0.0")

@mcp.tool()
def say_hello(name: str) -> str:
    """Greet a person by name. Use this when the user asks to be greeted."""
    return f"Hello, {name}!"
```

**TypeScript** uses `McpServer` from `@modelcontextprotocol/server`. You pass the name, a description and a Zod schema explicitly. The server is built by a **factory** function rather than shared, because the SDK creates one instance per connection (stdio) or per request (HTTP):

```ts
export function createServer() {
    const server = new McpServer({ name: 'hello', version: '1.0.0' });
    server.registerTool(
        'say_hello',
        { description: 'Greet a person by name. ...', inputSchema: z.object({ name: z.string() }) },
        async ({ name }) => ({ content: [{ type: 'text', text: `Hello, ${name}!` }] })
    );
    return server;
}
```

> **FastMCP and the official SDK.** FastMCP started as a separate project, and its 1.0 API was folded into the official Python SDK as the `FastMCP` class. In SDK 2.x that class is renamed `MCPServer`, and `from mcp.server.fastmcp import FastMCP` now fails with a message pointing at the migration guide. The standalone `fastmcp` package on PyPI is a separate project with its own API and release cycle. This cookbook uses only the official `mcp` package, so every example tracks the specification directly.

## Run it

All commands run from the repository root, with the Python virtual environment activated (`source .venv/bin/activate`). See the [main README](../../README.md#quick-start) for setup.

Neither command prints anything when started on its own: a stdio server waits for a client to speak first. Use the Inspector instead.

List the tools and call one with the Inspector's CLI mode:

```bash
npx @modelcontextprotocol/inspector --cli python lessons/01-hello-tool/python/hello_server.py --method tools/call --tool-name say_hello --tool-arg name=Ada
npx @modelcontextprotocol/inspector --cli npx tsx lessons/01-hello-tool/typescript/server.ts --method tools/call --tool-name say_hello --tool-arg name=Ada
```

The TypeScript server prints `hello server ready on stdio` on stderr, then answers:

```json
{
  "content": [
    {
      "type": "text",
      "text": "Hello, Ada!"
    }
  ]
}
```

The Python server answers with the same text and also a `structuredContent` of `{"result": "Hello, Ada!"}`, because its return type annotation (`-> str`) doubles as an output schema. [Lesson 02](../02-typed-tools/README.md) covers that.

For the browser UI, drop `--cli` and the method flags: `npx @modelcontextprotocol/inspector python lessons/01-hello-tool/python/hello_server.py`.

## Test it

```bash
python -m pytest lessons/01-hello-tool
npx vitest run lessons/01-hello-tool
```

Both tests connect a real MCP client to the server **in memory**. Python passes the server object straight to `Client(mcp)`. TypeScript points a Streamable HTTP client's `fetch` at the server's request handler, so no port is opened. [Lesson 08](../08-testing/README.md) explains both patterns.

## Things that trip people up

- **Never print to stdout in a stdio server.** stdout is the protocol channel, and one stray `print()` or `console.log()` corrupts it. Log to stderr. The TypeScript server announces itself with `console.error` for that reason.
- **The description is for the model.** "Greet a person by name. Use this when the user asks to be greeted." tells the model when to choose the tool, not only what it does.
- **The SDKs changed in 2026.** Both official SDKs reached 2.x for the 2026-07-28 specification. Older tutorials use `FastMCP` (Python) or `@modelcontextprotocol/sdk` with `server.tool(...)` (TypeScript); those still work on the 1.x lines but are not what you should start a new server on.

Next: [02 · Typed tools](../02-typed-tools/README.md).
