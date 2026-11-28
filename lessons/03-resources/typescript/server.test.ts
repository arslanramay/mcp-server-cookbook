import { ProtocolError } from '@modelcontextprotocol/client';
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

test('lists the static resource and every book from the template', async () => {
    const { resources } = await session.client.listResources();
    expect(resources.map(r => r.uri)).toEqual([
        'catalog://about',
        'books://9780141439518',
        'books://9780553380163',
        'books://9780060935467'
    ]);
});

test('lists the template', async () => {
    const { resourceTemplates } = await session.client.listResourceTemplates();
    expect(resourceTemplates.map(t => t.uriTemplate)).toEqual(['books://{isbn}']);
});

test('reads a book through the template', async () => {
    const { contents } = await session.client.readResource({ uri: 'books://9780141439518' });
    const first = contents[0] as { uri: string; text: string };
    expect(first.uri).toBe('books://9780141439518');
    expect(JSON.parse(first.text).author).toBe('Jane Austen');
});

test('a missing book is a protocol error', async () => {
    const error = await session.client.readResource({ uri: 'books://0000000000000' }).catch(e => e);
    expect(error).toBeInstanceOf(ProtocolError);
    expect(error.code).toBe(-32602);
    expect(error.data).toEqual({ uri: 'books://0000000000000' });
});
