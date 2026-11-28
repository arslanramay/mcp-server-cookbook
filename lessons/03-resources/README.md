# 03 · Resources and resource templates

Resources are read-only data the **host application** decides to load: a file, a record, a config document. This lesson exposes the same catalog as lesson 02, this time as resources.

## What you will learn

- The difference between a tool and a resource.
- Static resources versus resource templates (`books://{isbn}`).
- How to report a missing resource.

## Tools or resources?

| | Tool | Resource |
|---|---|---|
| Who decides to use it | The model | The application or the user (an attachment picker, an `@` mention) |
| Has side effects | May | Never |
| Addressed by | Name plus arguments | URI |
| Typical use | Search, act, compute | Give the model context to read |

Hosts differ in how they surface resources, and some only support tools. If a model needs to find something on its own, offer a tool. If a person or the app picks what to load, offer a resource. Many servers offer both over the same data.

## The code

| | Python | TypeScript |
|---|---|---|
| Server | [python/catalog_resources.py](python/catalog_resources.py) | [typescript/server.ts](typescript/server.ts) |
| Tests | [python/test_catalog_resources.py](python/test_catalog_resources.py) | [typescript/server.test.ts](typescript/server.test.ts) |

Two resources:

- `catalog://about`: a **static** resource with a fixed URI. It appears in `resources/list`.
- `books://{isbn}`: a **template**. It appears in `resources/templates/list`, and one handler answers every URI that matches, with `isbn` passed in.

In Python a `{placeholder}` in the URI and a matching function parameter are all it takes; a mismatch fails at import time. In TypeScript you wrap the pattern in `new ResourceTemplate(...)`. Its `list` callback is optional: here it enumerates every book so each one also shows up in `resources/list`. Pass `list: undefined` when the set is too large to enumerate.

Set `mimeType` on every resource. Python serialises a returned `dict` to JSON text but still labels it `text/plain` unless you say otherwise.

## Missing resources

A resource has no `isError` result. A read either returns contents or fails with a JSON-RPC error. Both servers raise the SDK's not-found error, which the 2026-07-28 specification maps to code `-32602` with the URI in `data`:

```json
{"code": -32602, "message": "...", "data": {"uri": "books://0000000000000"}}
```

- Python: `raise ResourceNotFoundError(...)` from `mcp.server.mcpserver.exceptions`.
- TypeScript: `throw new ResourceNotFoundError(uri.href)` from `@modelcontextprotocol/server`.

Earlier specification versions used `-32002` for this. If you match on error codes in a client, accept both.

## Run it

From the repository root, with the venv activated:

```bash
npx @modelcontextprotocol/inspector --cli python lessons/03-resources/python/catalog_resources.py --method resources/templates/list
npx @modelcontextprotocol/inspector --cli npx tsx lessons/03-resources/typescript/server.ts --method resources/read --uri books://9780141439518
```

The read returns:

```json
{
  "contents": [
    {
      "uri": "books://9780141439518",
      "mimeType": "application/json",
      "text": "{\"isbn\":\"9780141439518\",\"title\":\"Pride and Prejudice\",\"author\":\"Jane Austen\",\"year\":1813}"
    }
  ]
}
```

## Test it

```bash
python -m pytest lessons/03-resources
npx vitest run lessons/03-resources
```

## Things that trip people up

- **Path traversal through templates.** A template value comes from the client. If you map `files://{path}` onto a filesystem, resolve the path and check it stays inside your root before reading. The Python SDK applies path-safety checks to extracted template values by default; do not rely on that alone.
- **Resources are not access control.** Anything a resource returns can end up in a model's context and, from there, in a reply. Do not expose a resource you would not show the user.

Next: [04 · Prompts](../04-prompts/README.md).
