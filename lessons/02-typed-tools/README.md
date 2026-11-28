# 02 · Typed tools: inputs, structured outputs and errors

A small book catalog with two tools, `search_books` and `get_book`. It shows how to constrain inputs, return typed data, report errors the model can recover from, and write descriptions models use well.

## What you will learn

- Input schemas with bounds, patterns, enums and defaults.
- Structured output: `content` for the model, `structuredContent` for the app.
- Tool errors versus protocol errors, and which one to use.
- Tool annotations such as `readOnlyHint`, and why they are hints, not security.

## The code

| | Python | TypeScript |
|---|---|---|
| Server | [python/catalog_tools.py](python/catalog_tools.py) | [typescript/server.ts](typescript/server.ts) |
| Tests | [python/test_catalog_tools.py](python/test_catalog_tools.py) | [typescript/server.test.ts](typescript/server.test.ts) |

## Inputs: the schema is the contract

Every argument has a type, a range and a description. The SDK validates arguments against the schema **before your function runs**, so you never re-check them in the body.

| Constraint | Python (Pydantic) | TypeScript (Zod) |
|---|---|---|
| Length | `Field(min_length=1, max_length=100)` | `z.string().min(1).max(100)` |
| Range | `Field(ge=1, le=20)` | `z.number().int().min(1).max(20)` |
| Pattern | `Field(pattern=r"^\d{13}$")` | `z.string().regex(/^\d{13}$/)` |
| Enum | `Literal["fiction", "history", "science"]` | `z.enum([...])` |
| Optional with default | `limit: int = 5` | `.default(5)` |
| Description for the model | `Field(description=...)` | `.describe(...)` |

A bad argument comes back as a tool error the model can read and correct. From the Python server, `search_books` with `limit=500` returns:

```text
Error executing tool search_books: 1 validation error for search_booksArguments
limit
  Input should be less than or equal to 20 [type=less_than_equal, input_value=500, input_type=int]
```

## Outputs: two channels

A tool result has `content` (text the model reads) and, optionally, `structuredContent` (JSON the host application can use directly), checked against an `outputSchema` advertised in `tools/list`.

- **Python** derives the output schema from the return annotation. Returning a Pydantic model (`-> SearchResult`) gives a schema with the model's fields, and the SDK fills both channels for you.
- **TypeScript** takes an `outputSchema` Zod object. You return both `content` and `structuredContent`; the SDK validates the structured part before sending it.

## Errors: who needs to see it?

Ask one question: **could a smarter model have avoided this?**

| Situation | What to do | What the client gets |
|---|---|---|
| Not found, bad combination of arguments, upstream timeout | Python: `raise ToolError("...")`. TypeScript: return `{ isError: true, content: [...] }` | A normal result with `isError: true`. The model reads the message and tries again. |
| The request itself is invalid (missing capability, server not ready) | Python: `raise MCPError(...)`. TypeScript: throw `ProtocolError` (resources and prompts only) | A JSON-RPC error. The host handles it; the model sees nothing. |
| A bug you did not plan for | Let it raise | Python hides the message (`Error executing tool get_book`) and logs the traceback. **TypeScript puts the exception's message in the result**, so do not let internal errors escape a TypeScript tool. [Lesson 07](../07-project-notes/README.md) shows a wrapper for that. |

Write error messages for the model: say what went wrong and what to do next. `get_book` with an unknown ISBN answers `No book with ISBN 0000000000000. Use search_books to find valid ISBNs.`

Never `return` an error message as an ordinary string. Without `isError`, the model and every client UI treat it as a successful answer.

## Descriptions models use well

- Start with what the tool does in one sentence, then when to use it, then how it relates to other tools ("Call get_book with an ISBN for one book's details").
- Describe every argument, including the format (`13-digit ISBN without dashes`).
- Keep names stable and in `snake_case`. Models and clients cache them.
- Set `title` for humans; the model reads `name` and `description`.
- Mark read-only tools with `readOnlyHint: true` so hosts can skip the approval prompt. It is a hint: a host may ignore it, so the tool itself must still be harmless.

## Run it

From the repository root, with the venv activated:

```bash
npx @modelcontextprotocol/inspector --cli python lessons/02-typed-tools/python/catalog_tools.py --method tools/call --tool-name search_books --tool-arg query=austen
npx @modelcontextprotocol/inspector --cli npx tsx lessons/02-typed-tools/typescript/server.ts --method tools/call --tool-name get_book --tool-arg isbn=0000000000000
```

The second call prints the tool error and then a line from the Inspector itself, `{"error":{"code":"tool_is_error",...}}`, and exits with a non-zero status, which is handy in scripts. To see the generated input schemas, use `--method tools/list`.

## Test it

```bash
python -m pytest lessons/02-typed-tools
npx vitest run lessons/02-typed-tools
```

The last test in each file is a small **contract test**: it asserts on the parts of `tools/list` that models and clients depend on (required fields, bounds, annotations, that every tool has a description). [Lesson 08](../08-testing/README.md) turns that into a full snapshot.

## Things that trip people up

- **TypeScript type errors on `registerTool`.** The SDK documentation says `content` may be left out when you return `structuredContent`. With TypeScript 7.0.2 and SDK 2.4.0 that failed type checking ("No overload matches this call"), so these examples always return both.
- **Huge inputs.** Bounds on strings and lists are your first defence against a model (or an attacker steering one) sending megabytes of arguments.

Next: [03 · Resources](../03-resources/README.md).
