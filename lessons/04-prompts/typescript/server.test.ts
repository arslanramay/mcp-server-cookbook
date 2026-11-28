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

test('prompts are listed with their arguments', async () => {
    const { prompts } = await session.client.listPrompts();
    const summarise = prompts.find(p => p.name === 'summarise_book')!;
    expect(prompts.map(p => p.name).sort()).toEqual(['reading_plan', 'summarise_book']);
    expect(summarise.title).toBe('Summarise a book');
    expect(summarise.arguments).toEqual([
        { name: 'isbn', description: '13-digit ISBN of the book to summarise.', required: true },
        { name: 'audience', description: 'Who the summary is for.', required: false }
    ]);
});

test('summarise embeds the record', async () => {
    const { messages } = await session.client.getPrompt({ name: 'summarise_book', arguments: { isbn: '9780141439518', audience: 'child' } });
    expect(messages[0]?.content.type).toBe('resource');
    expect(JSON.stringify(messages[0]?.content)).toContain('Jane Austen');
    expect(JSON.stringify(messages[1]?.content)).toContain('child reader');
});

test('reading plan seeds an assistant turn', async () => {
    const { messages } = await session.client.getPrompt({ name: 'reading_plan', arguments: { topic: 'astronomy' } });
    expect(messages.map(m => m.role)).toEqual(['user', 'assistant']);
});

test('a missing required argument fails the request', async () => {
    const error = await session.client.getPrompt({ name: 'summarise_book', arguments: {} }).catch(e => e);
    expect(error).toBeInstanceOf(ProtocolError);
    expect(error.code).toBe(-32602);
});

test('an unknown book fails the request with a readable message', async () => {
    const error = await session.client.getPrompt({ name: 'summarise_book', arguments: { isbn: '0000000000000' } }).catch(e => e);
    expect(error.code).toBe(-32602);
    expect(error.message).toContain('No book with ISBN 0000000000000');
});
