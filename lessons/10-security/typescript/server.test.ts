import type { Client } from '@modelcontextprotocol/client';
import { expect, test } from 'vitest';

import { connect } from '../../_support/connect.js';
import { buildServerFactory, stripHidden } from './server.js';

type Answer = { action: 'accept' | 'decline' | 'cancel'; content?: { confirm: boolean } };

/** A client whose "user" gives a fixed answer to every confirmation question. */
async function connectAnswering(factory: ReturnType<typeof buildServerFactory>, answer: Answer) {
    const asked: string[] = [];
    const session = await connect(factory, { capabilities: { elicitation: { form: {} } } }, (client: Client) => {
        client.setRequestHandler('elicitation/create', async request => {
            asked.push(request.params.message);
            return answer;
        });
    });
    return { ...session, asked };
}

const text = (result: { content?: unknown }) => JSON.stringify(result.content);

test('the destructive tool is absent by default', async () => {
    const session = await connect(buildServerFactory(false));
    const { tools } = await session.client.listTools();
    expect(tools.map(t => t.name)).toEqual(['read_note']);
    await session.close();
});

test('the destructive tool is annotated when enabled', async () => {
    const session = await connect(buildServerFactory(true));
    const { tools } = await session.client.listTools();
    const del = tools.find(t => t.name === 'delete_note')!;
    expect(del.annotations?.destructiveHint).toBe(true);
    expect(Object.keys(del.inputSchema.properties ?? {})).toEqual(['note_id']);
    await session.close();
});

test('delete happens only after the user confirms', async () => {
    const session = await connectAnswering(buildServerFactory(true), { action: 'accept', content: { confirm: true } });
    const result = await session.client.callTool({ name: 'delete_note', arguments: { note_id: 1 } });
    expect(text(result)).toContain('Deleted note 1.');
    expect((await session.client.callTool({ name: 'read_note', arguments: { note_id: 1 } })).isError).toBe(true);
    expect(session.asked[0]).toContain('Delete note 1');
    await session.close();
});

test.each<Answer>([{ action: 'decline' }, { action: 'cancel' }, { action: 'accept', content: { confirm: false } }])(
    'anything but a yes keeps the note: %j',
    async answer => {
        const session = await connectAnswering(buildServerFactory(true), answer);
        const result = await session.client.callTool({ name: 'delete_note', arguments: { note_id: 1 } });
        expect(text(result)).toContain('Not deleted');
        expect((await session.client.callTool({ name: 'read_note', arguments: { note_id: 1 } })).isError).toBeFalsy();
        await session.close();
    }
);

test('a client that cannot ask the user cannot delete', async () => {
    const session = await connect(buildServerFactory(true)); // no elicitation capability declared
    const error = await session.client.callTool({ name: 'delete_note', arguments: { note_id: 1 } }).catch(e => e);
    expect(error.code).toBe(-32021);
    expect((await session.client.callTool({ name: 'read_note', arguments: { note_id: 1 } })).isError).toBeFalsy();
    await session.close();
});

test('untrusted output is labelled and cleaned', async () => {
    const session = await connect(buildServerFactory(false));
    const result = await session.client.callTool({ name: 'read_note', arguments: { note_id: 2 } });
    const note = result.structuredContent as { trust: string; text: string };
    expect(note.trust).toBe('untrusted');
    expect(note.text).not.toContain('​');
    await session.close();
});

test('stripHidden', () => {
    expect(stripHidden('a​b‮c\u{E0041}d\x07e\nf')).toBe('abcde\nf');
});
