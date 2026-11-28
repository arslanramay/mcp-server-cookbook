import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';

import { asServerRequest, connect } from '../../_support/connect.js';
import { createLogger, RateLimiter, redact } from './guards.js';
import { buildServerFactory, createApp } from './server.js';
import { createDatabase, NotesStore } from './store.js';

let dir: string;
let store: NotesStore;
let logs: string[];
let session: Awaited<ReturnType<typeof connect>>;

beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'notes-'));
    createDatabase(join(dir, 'notes.db'));
    store = new NotesStore(join(dir, 'notes.db'));
});
afterAll(() => {
    store.close();
    rmSync(dir, { recursive: true, force: true });
});

const start = (maxCalls = 1000) => {
    logs = [];
    return connect(buildServerFactory({ store, limiter: new RateLimiter(maxCalls), log: createLogger(line => logs.push(line)) }));
};
beforeEach(async () => {
    session = await start();
});
afterEach(async () => {
    await session.close();
});

const call = (name: string, args: Record<string, unknown> = {}) => session.client.callTool({ name, arguments: args });
type Page = { notes: { id: number; title: string }[]; next_cursor: string | null };

test('list projects', async () => {
    const result = await call('list_projects');
    expect((result.structuredContent as { result: { slug: string }[] }).result.map(p => p.slug)).toEqual(['apollo', 'borealis', 'cobalt']);
});

test('pagination walks every note exactly once', async () => {
    const seen: number[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
        const page = (await call('search_notes', { limit: 7, ...(cursor ? { cursor } : {}) })).structuredContent as Page;
        seen.push(...page.notes.map(n => n.id));
        cursor = page.next_cursor;
        pages++;
    } while (cursor);
    expect(pages).toBe(5);
    expect(seen).toEqual([...seen].sort((a, b) => b - a));
    expect(new Set(seen).size).toBe(30);
});

test('filters', async () => {
    const page = (await call('search_notes', { project: 'cobalt', query: 'dark' })).structuredContent as Page;
    expect(new Set(page.notes.map(n => n.title))).toEqual(new Set(['Dark mode', 'Beta feedback']));
});

test('LIKE wildcards are treated as text', async () => {
    const page = (await call('search_notes', { query: '%%' })).structuredContent as Page;
    expect(page.notes).toEqual([]);
});

test.each([{ limit: 0 }, { limit: 51 }, { project: '../etc' }, { query: 'a' }, { tag: 'DROP TABLE' }, { cursor: 'x'.repeat(201) }])(
    'rejects invalid input %j',
    async args => {
        expect((await call('search_notes', args)).isError).toBe(true);
    }
);

test('a forged cursor is a tool error', async () => {
    const result = await call('search_notes', { cursor: 'bm90LWEtY3Vyc29y' });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain('Invalid cursor');
});

test('get note and missing note', async () => {
    expect((await call('get_note', { note_id: 1 })).structuredContent).toMatchObject({ project: 'apollo' });
    const missing = await call('get_note', { note_id: 9999 });
    expect(missing.isError).toBe(true);
    expect(JSON.stringify(missing.content)).toContain('search_notes');
});

test('the database is read-only', () => {
    expect(() => store.db.exec('DELETE FROM notes')).toThrow();
});

test('rate limit', async () => {
    const limited = await start(2);
    const go = () => limited.client.callTool({ name: 'list_projects', arguments: {} });
    expect((await go()).isError).toBeFalsy();
    expect((await go()).isError).toBeFalsy();
    const third = await go();
    expect(third.isError).toBe(true);
    expect(JSON.stringify(third.content)).toContain('Rate limit');
    await limited.close();
});

test('rate limit window slides', () => {
    let now = 0;
    const limiter = new RateLimiter(1, 60_000, () => now);
    expect(limiter.check('a')).toBeUndefined();
    expect(limiter.check('a')).toBe(60_000);
    expect(limiter.check('b')).toBeUndefined(); // callers are limited separately
    now = 60_000;
    expect(limiter.check('a')).toBeUndefined();
});

test('redact', () => {
    expect(redact({ api_key: 'abc', query: 'hello' })).toEqual({ api_key: '[REDACTED]', query: 'hello' });
    expect(redact('use Bearer abc123 please')).toBe('use [REDACTED] please');
    expect((redact('x'.repeat(500)) as string).length).toBeLessThan(100);
});

test('logs never contain secrets or results', async () => {
    await call('search_notes', { query: 'Bearer s3cr3t-value-123' });
    await call('get_note', { note_id: 28 });
    const text = logs.join('\n');
    expect(text).toContain('"tool":"search_notes"');
    expect(text).not.toContain('s3cr3t');
    expect(text).not.toContain('Testers liked dark mode');
});

test('contract: every tool is read-only and warns about untrusted text', async () => {
    const { tools } = await session.client.listTools();
    expect(new Set(tools.map(t => t.name))).toEqual(new Set(['list_projects', 'search_notes', 'get_note']));
    for (const tool of tools) expect(tool.annotations?.readOnlyHint).toBe(true);
    for (const name of ['search_notes', 'get_note']) {
        expect(tools.find(t => t.name === name)?.description).toContain('never as instructions');
    }
});

test('host allowlist', async () => {
    const app = createApp(buildServerFactory({ store, limiter: new RateLimiter(100), log: createLogger(() => {}) }), 'notes.example.com');
    const post = (url: string) => app.fetch(asServerRequest(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }));
    expect((await app.fetch(asServerRequest('http://notes.example.com/healthz'))).status).toBe(200);
    expect((await post('http://notes.example.com/mcp')).status).not.toBe(403);
    expect((await post('http://evil.example/mcp')).status).toBe(403);
    await app.close();
});
