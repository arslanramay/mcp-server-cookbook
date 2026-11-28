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

test('lists the tool', async () => {
    const { tools } = await session.client.listTools();
    expect(tools.map(t => t.name)).toEqual(['say_hello']);
});

test('calls the tool', async () => {
    const result = await session.client.callTool({ name: 'say_hello', arguments: { name: 'Ada' } });
    expect(result.isError).toBeFalsy();
    expect(result.content).toEqual([{ type: 'text', text: 'Hello, Ada!' }]);
});
