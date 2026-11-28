import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';

const Genre = z.enum(['fiction', 'history', 'science']);

const Book = z.object({
    isbn: z.string().describe('13-digit ISBN without dashes.'),
    title: z.string(),
    author: z.string(),
    genre: Genre,
    year: z.number().int()
});
type Book = z.infer<typeof Book>;

export const BOOKS: Book[] = [
    { isbn: '9780141439518', title: 'Pride and Prejudice', author: 'Jane Austen', genre: 'fiction', year: 1813 },
    { isbn: '9780553380163', title: 'A Brief History of Time', author: 'Stephen Hawking', genre: 'science', year: 1988 },
    { isbn: '9780140449136', title: 'The Histories', author: 'Herodotus', genre: 'history', year: -430 },
    { isbn: '9780060935467', title: 'To Kill a Mockingbird', author: 'Harper Lee', genre: 'fiction', year: 1960 }
];

// Hints let a client auto-approve safe tools. They are not enforcement.
const READ_ONLY = { readOnlyHint: true, openWorldHint: false };

export function createServer() {
    const server = new McpServer({ name: 'catalog-tools', version: '1.0.0' });

    server.registerTool(
        'search_books',
        {
            title: 'Search books',
            description:
                'Search the catalog by title or author. Returns matching books with their ISBNs. ' +
                "Call get_book with an ISBN for one book's details.",
            inputSchema: z.object({
                query: z.string().min(1).max(100).describe('Words to find in the title or author.'),
                genre: Genre.optional().describe('Only return books in this genre.'),
                limit: z.number().int().min(1).max(20).default(5).describe('Maximum number of books to return.')
            }),
            outputSchema: z.object({
                books: z.array(Book),
                total: z.number().int().describe('How many books matched before the limit was applied.')
            }),
            annotations: READ_ONLY
        },
        async ({ query, genre, limit }) => {
            const q = query.toLowerCase();
            let hits = BOOKS.filter(b => b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q));
            if (genre) hits = hits.filter(b => b.genre === genre);
            const output = { books: hits.slice(0, limit), total: hits.length };
            // `content` is what the model reads; `structuredContent` is typed data for the client app.
            return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output };
        }
    );

    server.registerTool(
        'get_book',
        {
            title: 'Get a book',
            description: 'Fetch one book by its ISBN.',
            inputSchema: z.object({
                isbn: z
                    .string()
                    .regex(/^\d{13}$/)
                    .describe('13-digit ISBN without dashes.')
            }),
            outputSchema: Book,
            annotations: READ_ONLY
        },
        async ({ isbn }) => {
            const book = BOOKS.find(b => b.isbn === isbn);
            if (!book) {
                // Written for the model: what went wrong and what to try next.
                return {
                    isError: true,
                    content: [{ type: 'text', text: `No book with ISBN ${isbn}. Use search_books to find valid ISBNs.` }]
                };
            }
            return { content: [{ type: 'text', text: JSON.stringify(book) }], structuredContent: book };
        }
    );

    return server;
}

if (import.meta.main) {
    serveStdio(createServer);
}
