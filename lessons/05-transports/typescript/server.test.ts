import { fileURLToPath } from 'node:url';

import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { afterEach, beforeEach, expect, test } from 'vitest';

import { asServerRequest, connectToFetch } from '../../_support/connect.js';
import { createApp } from './server.js';

const serverFile = fileURLToPath(new URL('./server.ts', import.meta.url));
let app: ReturnType<typeof createApp>;
beforeEach(() => {
    app = createApp();
});
afterEach(async () => {
    await app.close();
});

test('stdio: spawns the real process', async () => {
    const client = new Client({ name: 'test', version: '1.0.0' }, { versionNegotiation: { mode: 'auto' } });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: ['--import', 'tsx', serverFile] }));
    const result = await client.callTool({ name: 'echo', arguments: { text: 'over a pipe' } });
    expect(result.content).toEqual([{ type: 'text', text: 'over a pipe' }]);
    await client.close();
}, 20_000);

test('http: the whole app in-process', async () => {
    const client = await connectToFetch(app.fetch);
    const result = await client.callTool({ name: 'echo', arguments: { text: 'over http' } });
    expect(result.content).toEqual([{ type: 'text', text: 'over http' }]);
    await client.close();
});

test('health route', async () => {
    const response = await app.fetch(asServerRequest('http://127.0.0.1/healthz'));
    expect(await response.json()).toEqual({ status: 'ok' });
});

test('DNS rebinding protection rejects foreign hosts', async () => {
    const response = await app.fetch(
        asServerRequest('http://evil.example/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    );
    expect(response.status).toBe(403);
});
