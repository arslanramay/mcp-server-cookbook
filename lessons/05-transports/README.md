# 05 · Transports: stdio versus Streamable HTTP

A transport is how bytes move between client and server. MCP defines two: **stdio** and **Streamable HTTP**. This lesson runs one `echo` server both ways and connects to it from a client, from the Inspector and from `curl`.

## What you will learn

- When to use stdio and when to use Streamable HTTP.
- How to run and connect to each.
- What changed in the 2026-07-28 specification (no sessions, no handshake).
- Why a local HTTP server must check the `Host` header.

## Which transport?

| | stdio | Streamable HTTP |
|---|---|---|
| How it works | The host starts your server as a child process and talks over stdin and stdout | Your server listens on a port; each message is an HTTP `POST` to one endpoint, usually `/mcp` |
| Who runs the process | The host, on the user's machine | You, anywhere |
| Clients per process | One | Many |
| Authentication | None in the protocol; the security boundary is the user's machine | OAuth 2.1 bearer tokens ([lesson 06](../06-auth/README.md)) |
| Use it for | Local tools: files, a local database, a CLI wrapper | Shared or remote servers, anything you deploy |

The old HTTP+SSE transport (two endpoints, a long-lived `GET` stream) is deprecated. Do not build on it.

## The code

| | Python | TypeScript |
|---|---|---|
| Server | [python/transports_server.py](python/transports_server.py) | [typescript/server.ts](typescript/server.ts) |
| Client | [python/transports_client.py](python/transports_client.py) | [typescript/client.ts](typescript/client.ts) |
| Tests | [python/test_transports_server.py](python/test_transports_server.py) | [typescript/server.test.ts](typescript/server.test.ts) |

Both servers take `--transport stdio|http` and `--port`, and serve a `/healthz` route over HTTP for load balancers.

- **Python**: `mcp.run()` for stdio; `mcp.run(transport="streamable-http", host=..., port=...)` for HTTP. Transport options go to `run()`, never to the `MCPServer(...)` constructor. `@mcp.custom_route` adds plain HTTP routes, which are never authenticated.
- **TypeScript**: `serveStdio(createServer)` for stdio. For HTTP, `createMcpHandler(createServer)` returns a web-standard `fetch(request)` handler, and `toNodeHandler` from `@modelcontextprotocol/node` mounts it on `node:http`. The lesson wraps it in a `createApp()` function that adds the health route and the `Host` and `Origin` checks, so tests can call the whole HTTP surface without a port.

## Run it over stdio

From the repository root, with the venv activated:

```bash
python lessons/05-transports/python/transports_client.py stdio
npx tsx lessons/05-transports/typescript/client.ts stdio
```

Each client starts its server as a child process. The Python client prints:

```text
tools: ['echo']
echo: hello over stdio
```

## Run it over HTTP

Start a server in one terminal (port 8105):

```bash
python lessons/05-transports/python/transports_server.py --transport http
# or
npx tsx lessons/05-transports/typescript/server.ts --transport http
```

In another terminal, connect with either client. Clients and servers are interchangeable across languages: the Python client talks to the TypeScript server and the other way round.

```bash
curl -s http://127.0.0.1:8105/healthz
python lessons/05-transports/python/transports_client.py http://127.0.0.1:8105/mcp
npx tsx lessons/05-transports/typescript/client.ts http://127.0.0.1:8105/mcp
npx @modelcontextprotocol/inspector --cli http://127.0.0.1:8105/mcp --method tools/call --tool-name echo --tool-arg text=hi
```

Stop the server with Ctrl+C when you are done.

### What a request looks like on the wire

Under the 2026-07-28 specification there is no `initialize` handshake and no session. Every request is a self-contained `POST` that carries its protocol version in a header and in `_meta`:

```bash
curl -s http://127.0.0.1:8105/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -H 'MCP-Protocol-Version: 2026-07-28' \
  -H 'Mcp-Method: tools/call' \
  -H 'Mcp-Name: echo' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"echo","arguments":{"text":"hi"},"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}}'
```

Against the Python server this returns:

```json
{"jsonrpc":"2.0","id":1,"result":{"content":[{"text":"hi","type":"text"}],"isError":false,"resultType":"complete","structuredContent":{"result":"hi"},"_meta":{"io.modelcontextprotocol/serverInfo":{"name":"transports-demo","version":"1.0.0"}}}}
```

Because no request depends on an earlier one, any replica can serve any request. That is what makes Streamable HTTP servers easy to run behind a load balancer or on serverless platforms ([lesson 09](../09-deploy/README.md)). Both SDKs still accept older clients that use the handshake.

## Connect it to a host

Hosts launch stdio servers from a command and connect to HTTP servers by URL. For Claude Code, for example:

```bash
claude mcp add notes-local -- python /absolute/path/to/server.py
claude mcp add --transport http notes-remote https://mcp.example.com/mcp
```

Other hosts (Claude Desktop, Cursor, VS Code) take the same command or URL in their own JSON config files; check each host's documentation for the file location. The `claude mcp add` syntax above was checked against `claude mcp add --help`; registering a server with a real host was not part of this repository's checks.

## Test it

```bash
python -m pytest lessons/05-transports
npx vitest run lessons/05-transports
```

- The stdio tests spawn the real server process, which is the only way to cover stdio.
- The HTTP tests run the full HTTP stack in-process. Python uses an `httpx2` client with an ASGI transport pointed at `mcp.streamable_http_app()`; TypeScript calls the app's `fetch` function directly.

## Things that trip people up

- **DNS rebinding.** A web page in the user's browser can resolve its own domain to `127.0.0.1` and reach a local server. Both servers here refuse requests whose `Host` is not localhost: Python answers `421`, the TypeScript app answers `403`. Keep that check, and bind to `127.0.0.1`, not `0.0.0.0`, on your machine.
- **Deployed behind a real hostname, every request fails.** The localhost allowlist that protects you locally rejects your public hostname too. Add the hostname to the allowlist ([lesson 09](../09-deploy/README.md)).
- **stdout in stdio servers.** Covered in [lesson 01](../01-hello-tool/README.md): log to stderr.
- **Python's in-process test client and the `Host` header.** The SDK's allowlist expects a port in `Host`, so the tests use `http://127.0.0.1:8105` as a base URL even though no socket is opened.

Next: [06 · Authentication and authorisation](../06-auth/README.md).
