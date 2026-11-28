import { Client, type ClientOptions, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createMcpHandler, type McpServerFactory } from '@modelcontextprotocol/server';

/**
 * Connects a real MCP client to a server factory without opening a port.
 *
 * The transport's `fetch` is pointed at the handler, so every request goes
 * through the same Streamable HTTP code path a deployed server uses.
 */
export async function connect(factory: McpServerFactory, options: Omit<ClientOptions, 'versionNegotiation'> = {}, setup?: (client: Client) => void) {
    const handler = createMcpHandler(factory);
    const transport = new StreamableHTTPClientTransport(new URL('http://test.local/mcp'), {
        fetch: (url, init) => handler.fetch(new Request(url, init))
    });
    const client = new Client({ name: 'cookbook-tests', version: '1.0.0' }, { ...options, versionNegotiation: { mode: 'auto' } });
    setup?.(client);
    await client.connect(transport);
    return {
        client,
        async close() {
            await client.close();
            await handler.close();
        }
    };
}

/**
 * Builds the Request a real HTTP server would hand you. Web `fetch` never sets a
 * Host header itself, but Node's HTTP server always receives one, and the
 * DNS-rebinding checks depend on it.
 */
export function asServerRequest(url: string | URL, init?: RequestInit): Request {
    const request = new Request(url, init);
    if (!request.headers.has('host')) request.headers.set('host', new URL(request.url).host);
    return request;
}

/** Connects a client to any web-standard fetch function, such as a whole app with auth in front. */
export async function connectToFetch(fetchFn: (request: Request) => Promise<Response>, headers: Record<string, string> = {}) {
    const transport = new StreamableHTTPClientTransport(new URL('http://127.0.0.1/mcp'), {
        fetch: (url, init) => fetchFn(asServerRequest(url, init)),
        requestInit: { headers }
    });
    const client = new Client({ name: 'cookbook-tests', version: '1.0.0' }, { versionNegotiation: { mode: 'auto' } });
    await client.connect(transport);
    return client;
}
