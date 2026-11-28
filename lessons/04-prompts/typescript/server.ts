import { McpServer, ProtocolError, ProtocolErrorCode } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';

const BOOKS: Record<string, { title: string; author: string; year: number }> = {
    '9780141439518': { title: 'Pride and Prejudice', author: 'Jane Austen', year: 1813 },
    '9780553380163': { title: 'A Brief History of Time', author: 'Stephen Hawking', year: 1988 }
};

export function createServer() {
    const server = new McpServer({ name: 'catalog-prompts', version: '1.0.0' });

    server.registerPrompt(
        'summarise_book',
        {
            title: 'Summarise a book',
            description: 'Summarise one book from the catalog for a chosen audience.',
            argsSchema: z.object({
                isbn: z.string().describe('13-digit ISBN of the book to summarise.'),
                audience: z.enum(['child', 'adult']).optional().describe('Who the summary is for.')
            })
        },
        ({ isbn, audience = 'adult' }) => {
            const book = BOOKS[isbn];
            // Prompts have no isError result; a ProtocolError reaches the client as a JSON-RPC error.
            if (!book) throw new ProtocolError(ProtocolErrorCode.InvalidParams, `No book with ISBN ${isbn}`);
            return {
                messages: [
                    {
                        role: 'user' as const,
                        // Embedding the record keeps data visibly separate from the instruction below it.
                        content: {
                            type: 'resource' as const,
                            resource: { uri: `books://${isbn}`, mimeType: 'application/json', text: JSON.stringify({ isbn, ...book }) }
                        }
                    },
                    {
                        role: 'user' as const,
                        content: { type: 'text' as const, text: `Summarise the book above in five sentences for an ${audience} reader.` }
                    }
                ]
            };
        }
    );

    server.registerPrompt(
        'reading_plan',
        {
            title: 'Plan my reading',
            description: 'Start a conversation that builds a four-week reading plan.',
            argsSchema: z.object({ topic: z.string().describe('A subject you want to learn about.') })
        },
        ({ topic }) => ({
            messages: [
                { role: 'user' as const, content: { type: 'text' as const, text: `I want to learn about ${topic}. Build me a four-week reading plan.` } },
                // A pre-filled assistant turn steers the next reply without the user typing it.
                { role: 'assistant' as const, content: { type: 'text' as const, text: 'Before I suggest books: how many hours a week can you read?' } }
            ]
        })
    );

    return server;
}

if (import.meta.main) {
    serveStdio(createServer);
}
