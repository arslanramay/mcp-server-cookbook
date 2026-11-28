# MCP Server Cookbook: Build, Test and Deploy Model Context Protocol Servers in Python and TypeScript

How to build, secure, test and deploy MCP (Model Context Protocol) servers in Python and TypeScript, one runnable lesson at a time.

Every lesson is a small server in both languages with its own tests and a short guide. Every command in the guides was run against the current official SDKs (Python `mcp` 2.3.0, TypeScript `@modelcontextprotocol/server` 2.4.0) and the 2026-07-28 specification. Where something could not be run, such as a cloud deployment, the guide says so.

It is for developers who want to build an MCP server in Python or TypeScript and take it to production. It needs no API keys, no cloud account and no network once dependencies are installed.

## Contents

- [Who this is for](#who-this-is-for)
- [Quick start](#quick-start)
- [Lessons](#lessons)
- [Repository layout](#repository-layout)
- [Versions](#versions)
- [FAQ](#faq)
- [Related repositories](#related-repositories)
- [Contributing](#contributing)
- [License](#license)

## Who this is for

- You want to give an AI assistant (Claude, Cursor, VS Code, your own agent) access to your data or tools, and want to know how an MCP server is put together.
- You have built a toy server and want to know what changes for a real one: auth, validation, pagination, rate limits, logging, tests and deployment.
- You write Python or TypeScript and want to see the same server in the other language.

If you know Express or FastAPI, you already know most of the ideas. A tool is a typed handler; the difference is that the caller is a model, so names, descriptions and errors are part of the interface.

## Quick start

You need Python 3.11 or newer, Node.js 24 or newer, and `make`. From a clone of this repository:

```bash
make install                 # .venv with the Python SDK, node_modules from the lockfile, lesson 07's database
source .venv/bin/activate    # the lesson guides assume this
make test-all                # every test in both languages
```

`make install` uses `python3`; pass `PYTHON=python3.13` (or similar) to pick another interpreter.

Call your first tool through the MCP Inspector's CLI mode, in either language:

```bash
npx @modelcontextprotocol/inspector --cli python lessons/01-hello-tool/python/hello_server.py --method tools/call --tool-name say_hello --tool-arg name=Ada
npx @modelcontextprotocol/inspector --cli npx tsx lessons/01-hello-tool/typescript/server.ts --method tools/call --tool-name say_hello --tool-arg name=Ada
```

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

(The Python server also returns `structuredContent`; [lesson 02](lessons/02-typed-tools/README.md) explains why.)

Drop `--cli` and the method flags to open the Inspector's browser UI instead.

## Lessons

Run the commands from the repository root with the virtual environment activated.

| # | Lesson | What it covers | Run (Python · TypeScript) | Test |
|---|---|---|---|---|
| 01 | [Hello tool](lessons/01-hello-tool/README.md) | The smallest server; tools from functions | `python lessons/01-hello-tool/python/hello_server.py` · `npx tsx lessons/01-hello-tool/typescript/server.ts` | `python -m pytest lessons/01-hello-tool` · `npx vitest run lessons/01-hello-tool` |
| 02 | [Typed tools](lessons/02-typed-tools/README.md) | Input constraints, structured output, tool errors, annotations, descriptions models use well | `python lessons/02-typed-tools/python/catalog_tools.py` · `npx tsx lessons/02-typed-tools/typescript/server.ts` | `python -m pytest lessons/02-typed-tools` · `npx vitest run lessons/02-typed-tools` |
| 03 | [Resources](lessons/03-resources/README.md) | Static resources, templates, not-found errors | `python lessons/03-resources/python/catalog_resources.py` · `npx tsx lessons/03-resources/typescript/server.ts` | `python -m pytest lessons/03-resources` · `npx vitest run lessons/03-resources` |
| 04 | [Prompts](lessons/04-prompts/README.md) | Prompt arguments, multi-message prompts, embedded resources | `python lessons/04-prompts/python/catalog_prompts.py` · `npx tsx lessons/04-prompts/typescript/server.ts` | `python -m pytest lessons/04-prompts` · `npx vitest run lessons/04-prompts` |
| 05 | [Transports](lessons/05-transports/README.md) | stdio versus Streamable HTTP, clients, the Inspector, `curl`, DNS rebinding | `python lessons/05-transports/python/transports_server.py --transport http` · `npx tsx lessons/05-transports/typescript/server.ts --transport http` | `python -m pytest lessons/05-transports` · `npx vitest run lessons/05-transports` |
| 06 | [Authentication and authorisation](lessons/06-auth/README.md) | OAuth 2.1 resource server: bearer tokens, RFC 9728 metadata, audience and scope checks | `python lessons/06-auth/python/auth_server.py` · `npx tsx lessons/06-auth/typescript/server.ts` | `python -m pytest lessons/06-auth` · `npx vitest run lessons/06-auth` |
| 07 | [A realistic server](lessons/07-project-notes/README.md) | Read-only SQLite notes server: validation, pagination, rate limiting, secret-safe logs | `python lessons/07-project-notes/python/notes_server.py` · `npx tsx lessons/07-project-notes/typescript/server.ts` | `python -m pytest lessons/07-project-notes` · `npx vitest run lessons/07-project-notes` |
| 08 | [Testing](lessons/08-testing/README.md) | In-process client tests, HTTP-layer tests, contract snapshots, tool-poisoning lint | n/a | `python -m pytest lessons/08-testing` · `npx vitest run lessons/08-testing` |
| 09 | [Packaging and deployment](lessons/09-deploy/README.md) | Dockerfiles, AWS Lambda with the Lambda Web Adapter, Google Cloud Run (files only, not deployed) | `docker build -f lessons/09-deploy/python/Dockerfile -t project-notes-py .` | n/a |
| 10 | [Security checklist](lessons/10-security/README.md) | Tool poisoning, prompt injection through output, scopes, secrets, confirmation for destructive tools | `python lessons/10-security/python/secure_server.py` · `npx tsx lessons/10-security/typescript/server.ts` | `python -m pytest lessons/10-security` · `npx vitest run lessons/10-security` |

Servers in lessons 01–04, 07 and 10 speak stdio by default, so started on their own they wait silently for a client. Each guide shows how to call them through the Inspector.

## Repository layout

```text
lessons/
  NN-topic/
    README.md          the guide
    python/            server, tests (pytest)
    typescript/        server, tests (Vitest)
  _support/connect.ts  in-process client helper for the TypeScript tests
conftest.py            pytest: run async tests on asyncio
requirements*.txt      Python dependencies with lower and upper bounds
package.json           TypeScript dependencies, pinned; package-lock.json is committed
tsconfig.json          type checking for every lesson; tsconfig.build.json compiles lesson 07 for production
Makefile               install, test-all, test-python, test-node, typecheck, clean
```

## Versions

| Component | Version tested |
|---|---|
| MCP specification | 2026-07-28 |
| Python | 3.13.18 (also ran the Python suite on 3.15.2) |
| `mcp` (Python SDK) | 2.3.0 (`requirements.txt` allows `>=2.3.0,<3`) |
| Node.js | 24.22.0 |
| `@modelcontextprotocol/server`, `@modelcontextprotocol/client` | 2.4.0 |
| `@modelcontextprotocol/node` | 2.1.2 |
| `@modelcontextprotocol/inspector` | 2.17.0 |
| `zod` | 4.6.7 |
| TypeScript · Vitest · tsx | 7.0.2 · 5.1.2 · 4.23.15 |

Both SDKs changed a great deal in their 2.x releases. If a tutorial imports `FastMCP` from `mcp.server.fastmcp`, or `McpServer` from `@modelcontextprotocol/sdk`, it was written for the 1.x SDKs.

## FAQ

### What is an MCP server?

A program that offers tools, resources and prompts to AI applications over the Model Context Protocol, an open standard. A **tool** is a function the model can call (search notes, create a ticket). A **resource** is data the application can load into context (a file, a record). A **prompt** is a template the user can pick. The application (the **host**: Claude Desktop, Claude Code, Cursor, VS Code, your own agent) runs an MCP **client** that connects to your server. You write the server once and every MCP host can use it. Start with [lesson 01](lessons/01-hello-tool/README.md).

### Should I write my MCP server in Python or TypeScript?

Either works. Every lesson here is a small server in both languages, with its own tests, so you can compare them side by side. Use the language your team already runs. If you know Express, the TypeScript servers will look familiar; if you know FastAPI, the Python ones will. See [Quick start](#quick-start) and the [lessons](#lessons).

### How do I build an MCP server in Python?

Install the official SDK (`pip install "mcp[cli]"`), create an `MCPServer`, and decorate functions with `@mcp.tool()`. Type hints become the input schema and the docstring becomes the description. `mcp.run()` serves it over stdio. [Lesson 01](lessons/01-hello-tool/README.md) is the minimal version; [lesson 07](lessons/07-project-notes/README.md) is a realistic one.

### How do I build an MCP server in TypeScript?

Install `@modelcontextprotocol/server` and `zod`, write a factory that creates an `McpServer` and calls `registerTool(name, { description, inputSchema }, handler)`, and serve it with `serveStdio(factory)` or, over HTTP, `createMcpHandler(factory)`. [Lesson 01](lessons/01-hello-tool/README.md) and [lesson 05](lessons/05-transports/README.md) show both.

### Is FastMCP the same as the official Python SDK?

Not any more. FastMCP 1.0 was merged into the official SDK as the `FastMCP` class, which SDK 2.x renamed `MCPServer`. The separate `fastmcp` package on PyPI is its own project with its own API. This cookbook uses the official SDK only. See [lesson 01](lessons/01-hello-tool/README.md).

### stdio vs HTTP for MCP: which should I use?

Use **stdio** when the server runs on the user's machine and the host starts it, for example a server that reads local files. Use **Streamable HTTP** when one server is shared by many clients or runs somewhere else; it is the only option for remote servers and the only one with built-in authorisation. Under the 2026-07-28 specification, HTTP requests carry no session, so HTTP servers scale like any stateless web service. [Lesson 05](lessons/05-transports/README.md) compares them and runs both.

### How do I connect to an MCP server with the Inspector?

`npx @modelcontextprotocol/inspector <command>` for a stdio server, or `npx @modelcontextprotocol/inspector <url>` for an HTTP one, opens a browser UI. Add `--cli --method tools/list` (or `tools/call --tool-name ... --tool-arg key=value`) to use it from a terminal or a script. Add `--header "Authorization: Bearer ..."` for servers that need a token. [Lesson 05](lessons/05-transports/README.md) and [lesson 06](lessons/06-auth/README.md) have examples.

### How do I add authentication to an MCP server?

For HTTP servers, make the server an OAuth 2.1 resource server: verify the bearer token on every request, check it was issued for your server (audience) and has the right scopes, and publish RFC 9728 Protected Resource Metadata so clients can find your authorisation server. Both SDKs provide most of this. Your identity provider issues the tokens. stdio servers do not use MCP authorisation. [Lesson 06](lessons/06-auth/README.md) implements it and lists what it leaves out.

### How do I secure an MCP server?

Beyond authentication: keep tools read-only unless writes are needed, ask the human before destructive actions, validate and bound every input, treat everything a tool returns as untrusted text, keep secrets out of results and logs, lint tool descriptions for injected instructions, and check the `Host` header on local HTTP servers. [Lesson 10](lessons/10-security/README.md) is a checklist with a working example.

### How do I test an MCP server?

Connect a real MCP client to the server in the same process and call tools as a host would: `Client(mcp)` in Python, or a Streamable HTTP client pointed at `createMcpHandler(factory).fetch` in TypeScript. Snapshot the tool list so contract changes are deliberate. [Lesson 08](lessons/08-testing/README.md) covers the patterns.

### How do I deploy an MCP server to AWS Lambda or Cloud Run?

Package it as a container that serves Streamable HTTP on a port, add your public hostname to the server's `Host` allowlist, and put authentication in front. Because 2026-07-28 requests are stateless, serverless platforms such as AWS Lambda (with the Lambda Web Adapter) and Google Cloud Run work without sticky sessions. [Lesson 09](lessons/09-deploy/README.md) has the files; they were not deployed as part of this repository.

### Why does my deployed MCP server answer 421 or 403 to every request?

The SDKs protect local servers against DNS rebinding by accepting only `localhost` in the `Host` header. Behind a real hostname that check rejects everything until you allowlist the hostname. See [lesson 09](lessons/09-deploy/README.md#settings-that-matter).

### My stdio server works when I run it but the host says it cannot connect. Why?

Usually something is writing to stdout, which is the protocol channel. Send logs to stderr (`console.error`, Python's `logging`). See [lesson 01](lessons/01-hello-tool/README.md#things-that-trip-people-up).

## Related repositories

- [production-ai-backend](https://github.com/arslanramay/production-ai-backend) — go here for a FastAPI service with API keys, rate limits and retries, the same concerns lesson 07 touches for MCP
- [rag-pipeline-cookbook](https://github.com/arslanramay/rag-pipeline-cookbook) — go here to build the retrieval that an MCP tool could expose
- [ai-agent-frameworks-compared](https://github.com/arslanramay/ai-agent-frameworks-compared) — go here to see agents in several frameworks that call tools
- [llm-evals-and-guardrails-guide](https://github.com/arslanramay/llm-evals-and-guardrails-guide) — go here for defences against prompt injection, which lesson 10 also covers for MCP
- [awesome-aws-ai-engineering](https://github.com/arslanramay/awesome-aws-ai-engineering) — go here for AWS options for deploying MCP servers
- [awesome-gcp-ai-engineering](https://github.com/arslanramay/awesome-gcp-ai-engineering) — go here for Google Cloud options for deploying MCP servers
- [claude-code-engineering-playbook](https://github.com/arslanramay/claude-code-engineering-playbook) — go here for how to run Claude Code, a common MCP client, on real projects
- [ai-engineering-toolkit](https://github.com/arslanramay/ai-engineering-toolkit) — go here for a wider list of MCP and LLM tools

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE).
