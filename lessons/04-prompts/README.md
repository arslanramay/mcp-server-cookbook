# 04 · Prompts

A prompt is a message template that a **person** picks, usually as a slash command or a menu item in the host. The host fills in the arguments, asks your server to render the template, and drops the resulting messages into the conversation.

## What you will learn

- Declaring prompts with described arguments.
- Returning several messages, including a pre-filled assistant turn.
- Embedding a resource in a prompt so data and instructions stay separate.
- How prompt errors differ from tool errors.

## The code

| | Python | TypeScript |
|---|---|---|
| Server | [python/catalog_prompts.py](python/catalog_prompts.py) | [typescript/server.ts](typescript/server.ts) |
| Tests | [python/test_catalog_prompts.py](python/test_catalog_prompts.py) | [typescript/server.test.ts](typescript/server.test.ts) |

Two prompts:

- `summarise_book(isbn, audience?)` returns two user messages: the book's record as an **embedded resource**, then the instruction. Keeping the record in its own block lets the host show it as an attachment, and it keeps text that came from your data visibly apart from the instruction you wrote.
- `reading_plan(topic)` returns a user message followed by an **assistant** message. A pre-filled assistant turn steers the model's next reply without the user having to type it.

Prompt arguments are a flat list of named strings that a person fills in on a form. Describe each one: hosts show the description next to the input.

## Errors

There is no model in the loop when a prompt is rendered, so there is no `isError` result. A failure is a JSON-RPC error that the host shows to the person.

| | Missing required argument | Unknown ISBN |
|---|---|---|
| Python | Rejected before your function runs; the client sees `-32603 Internal server error` and the reason goes to the server log | `raise MCPError(INVALID_PARAMS, "No book with ISBN ...")` |
| TypeScript | `-32602` from the SDK's schema validation | `throw new ProtocolError(ProtocolErrorCode.InvalidParams, ...)` |

In Python, raise `MCPError` when the person should see why. Any other exception is reported to the client only as `Internal server error` (code `-32603`), with the details in your server log.

## Run it

From the repository root, with the venv activated:

```bash
npx @modelcontextprotocol/inspector --cli python lessons/04-prompts/python/catalog_prompts.py --method prompts/list
npx @modelcontextprotocol/inspector --cli npx tsx lessons/04-prompts/typescript/server.ts --method prompts/get --prompt-name reading_plan --prompt-args topic=astronomy
```

The second command returns:

```json
{
  "messages": [
    {
      "role": "user",
      "content": {
        "type": "text",
        "text": "I want to learn about astronomy. Build me a four-week reading plan."
      }
    },
    {
      "role": "assistant",
      "content": {
        "type": "text",
        "text": "Before I suggest books: how many hours a week can you read?"
      }
    }
  ]
}
```

## Test it

```bash
python -m pytest lessons/04-prompts
npx vitest run lessons/04-prompts
```

## Things that trip people up

- **Prompt arguments are user input.** They are pasted into messages the model will act on. If you interpolate them next to instructions, a person can rewrite your instructions; that is their own conversation, so it is usually fine. It stops being fine when the argument comes from somewhere else, such as a shared document. Embed such content as a resource instead of mixing it into your instruction text.
- **Not every host supports prompts.** Treat prompts as a convenience on top of tools, not the only way to reach a feature.

Next: [05 · Transports](../05-transports/README.md).
