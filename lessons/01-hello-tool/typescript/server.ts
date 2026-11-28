import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';

// A factory, not a shared instance: the SDK builds one server per connection
// (stdio) or per request (HTTP), so nothing leaks between callers.
export function createServer() {
    const server = new McpServer({ name: 'hello', version: '1.0.0' });

    server.registerTool(
        'say_hello',
        {
            description: 'Greet a person by name. Use this when the user asks to be greeted.',
            inputSchema: z.object({ name: z.string() })
        },
        async ({ name }) => ({ content: [{ type: 'text', text: `Hello, ${name}!` }] })
    );

    return server;
}

if (import.meta.main) {
    serveStdio(createServer);
    // stdout carries the protocol, so anything for humans goes to stderr.
    console.error('hello server ready on stdio');
}
