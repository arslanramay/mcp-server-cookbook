/**
 * A minimal MCP client that connects over either transport and calls `echo`.
 *
 *   npx tsx client.ts stdio
 *   npx tsx client.ts http://127.0.0.1:8105/mcp
 */
import { fileURLToPath } from 'node:url';

import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const target = process.argv[2] ?? 'stdio';
const serverFile = fileURLToPath(new URL('./server.ts', import.meta.url));

// The stdio client launches the server as a child process and owns its lifetime.
const transport =
    target === 'stdio'
        ? new StdioClientTransport({ command: process.execPath, args: ['--import', 'tsx', serverFile] })
        : new StreamableHTTPClientTransport(new URL(target));

const client = new Client({ name: 'transports-client', version: '1.0.0' }, { versionNegotiation: { mode: 'auto' } });
await client.connect(transport);
const { tools } = await client.listTools();
console.log('tools:', tools.map(t => t.name));
const result = await client.callTool({ name: 'echo', arguments: { text: `hello over ${target === 'stdio' ? 'stdio' : 'http'}` } });
console.log('echo:', result.content?.[0]?.type === 'text' ? result.content[0].text : result.content);
await client.close();
