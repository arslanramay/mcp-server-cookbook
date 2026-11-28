import { createServer as createHttpServer } from 'node:http';
import { parseArgs } from 'node:util';

import { toNodeHandler } from '@modelcontextprotocol/node';
import {
    createMcpHandler,
    hostHeaderValidationResponse,
    localhostAllowedHostnames,
    McpServer,
    originValidationResponse
} from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';

export function createServer() {
    const server = new McpServer({ name: 'transports-demo', version: '1.0.0' });
    server.registerTool(
        'echo',
        {
            description: 'Return the text unchanged. Useful for checking that a connection works.',
            inputSchema: z.object({ text: z.string() })
        },
        async ({ text }) => ({ content: [{ type: 'text', text }] })
    );
    return server;
}

/**
 * The whole HTTP surface as one web-standard fetch function. Keeping it a plain
 * `(Request) => Response` means tests can call it directly and the same code runs
 * on Node, Bun, Deno or a serverless runtime.
 */
export function createApp(allowedHostnames = localhostAllowedHostnames()) {
    const mcp = createMcpHandler(createServer);
    const fetch = async (request: Request): Promise<Response> => {
        const { pathname } = new URL(request.url);
        if (pathname === '/healthz') return Response.json({ status: 'ok' });
        if (pathname !== '/mcp') return new Response('Not found', { status: 404 });
        // The handler checks neither Host nor Origin. On a localhost server these two
        // checks are what stop DNS rebinding attacks from a web page in the user's browser.
        const rejected = hostHeaderValidationResponse(request, allowedHostnames) ?? originValidationResponse(request, allowedHostnames);
        if (rejected) return rejected;
        return mcp.fetch(request);
    };
    return { fetch, close: () => mcp.close() };
}

if (import.meta.main) {
    const { values } = parseArgs({
        options: { transport: { type: 'string', default: 'stdio' }, port: { type: 'string', default: process.env.PORT ?? '8105' } }
    });
    if (values.transport === 'http') {
        const app = createApp();
        const port = Number(values.port);
        // 127.0.0.1 keeps a development server off the network. See lesson 09 for containers.
        createHttpServer(toNodeHandler(app)).listen(port, '127.0.0.1', () => {
            console.error(`transports-demo listening on http://127.0.0.1:${port}/mcp`);
        });
    } else {
        serveStdio(createServer);
    }
}
