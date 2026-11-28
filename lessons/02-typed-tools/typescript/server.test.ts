import { afterEach, beforeEach, expect, test } from 'vitest';

import { connect } from '../../_support/connect.js';
import { createServer } from './server.js';

let session: Awaited<ReturnType<typeof connect>>;
beforeEach(async () => {
    session = await connect(createServer);
});
afterEach(async () => {
    await session.close();
});

const call = (name: string, args: Record<string, unknown>) => session.client.callTool({ name, arguments: args });

test('search returns structured content', async () => {
    const result = await call('search_books', { query: 'austen' });
    expect(result.isError).toBeFalsy();
    const data = result.structuredContent as { total: number; books: { isbn: string }[] };
    expect(data.total).toBe(1);
    expect(data.books[0]?.isbn).toBe('9780141439518');
});

test('genre filter and limit', async () => {
    const result = await call('search_books', { query: 'e', genre: 'fiction', limit: 1 });
    const data = result.structuredContent as { total: number; books: unknown[] };
    expect(data.total).toBe(2);
    expect(data.books).toHaveLength(1);
});

test('invalid input is rejected before the handler runs', async () => {
    const result = await call('search_books', { query: 'a', limit: 500 });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain('limit');
});

test('missing book is a tool error with a hint', async () => {
    const result = await call('get_book', { isbn: '0000000000000' });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain('Use search_books');
});

test('tool contract', async () => {
    const { tools } = await session.client.listTools();
    const byName = Object.fromEntries(tools.map(t => [t.name, t]));
    const search = byName['search_books']!;
    expect(search.inputSchema.required).toEqual(['query']);
    expect((search.inputSchema.properties as Record<string, { maximum?: number }>)['limit']?.maximum).toBe(20);
    expect(search.annotations?.readOnlyHint).toBe(true);
    expect(Object.keys(search.outputSchema?.properties ?? {}).sort()).toEqual(['books', 'total']);
    for (const tool of tools) expect(tool.description, tool.name).toBeTruthy();
});
