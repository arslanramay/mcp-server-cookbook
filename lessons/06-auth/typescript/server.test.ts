import { InsufficientScopeError } from '@modelcontextprotocol/client';
import { afterEach, beforeEach, expect, test } from 'vitest';

import { asServerRequest, connect, connectToFetch } from '../../_support/connect.js';
import { createApp, createServer, RESOURCE } from './server.js';

let app: ReturnType<typeof createApp>;
beforeEach(() => {
    app = createApp();
});
afterEach(async () => {
    await app.close();
});

const post = (token?: string) =>
    app.fetch(
        asServerRequest(RESOURCE, {
            method: 'POST',
            headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
            body: '{}'
        })
    );
const as = (token: string) => connectToFetch(request => app.fetch(request), { authorization: `Bearer ${token}` });

test('no token gets 401 with a discovery pointer', async () => {
    const response = await post();
    expect(response.status).toBe(401);
    expect(response.headers.get('www-authenticate')).toContain(
        `resource_metadata="${RESOURCE.origin}/.well-known/oauth-protected-resource/mcp"`
    );
});

test('protected resource metadata', async () => {
    const response = await app.fetch(asServerRequest(`${RESOURCE.origin}/.well-known/oauth-protected-resource/mcp`));
    const doc = await response.json();
    expect(doc.resource).toBe(RESOURCE.href);
    expect(doc.authorization_servers).toEqual(['https://auth.example.com']);
});

test.each(['not-a-real-token', 'other-server-token', 'expired-token'])('rejects %s', async token => {
    expect((await post(token)).status).toBe(401);
});

test('reader can read but gets a 403 step-up challenge on write', async () => {
    const client = await as('reader-token');
    const who = await client.callTool({ name: 'whoami', arguments: {} });
    expect(who.content).toEqual([{ type: 'text', text: 'reader-app (scopes: notes:read)' }]);
    const error = await client.callTool({ name: 'add_note', arguments: { text: 'hi' } }).catch(e => e);
    expect(error).toBeInstanceOf(InsufficientScopeError);
    expect(error.requiredScope).toBe('notes:write');
    await client.close();
});

test('writer can write', async () => {
    const client = await as('writer-token');
    const result = await client.callTool({ name: 'add_note', arguments: { text: 'ship it' } });
    expect(result.isError).toBeFalsy();
    expect(JSON.stringify(result.content)).toContain('writer-app');
    await client.close();
});

test('write tool fails closed without HTTP auth', async () => {
    // Straight to the MCP handler, skipping the bearer gate: there is no authInfo at all.
    const session = await connect(createServer);
    const result = await session.client.callTool({ name: 'add_note', arguments: { text: 'sneaky' } });
    expect(result.isError).toBe(true);
    await session.close();
});
