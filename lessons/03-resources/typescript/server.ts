import { McpServer, ResourceNotFoundError, ResourceTemplate } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';

const BOOKS: Record<string, { title: string; author: string; year: number }> = {
    '9780141439518': { title: 'Pride and Prejudice', author: 'Jane Austen', year: 1813 },
    '9780553380163': { title: 'A Brief History of Time', author: 'Stephen Hawking', year: 1988 },
    '9780060935467': { title: 'To Kill a Mockingbird', author: 'Harper Lee', year: 1960 }
};

export function createServer() {
    const server = new McpServer({ name: 'catalog-resources', version: '1.0.0' });

    server.registerResource(
        'about',
        'catalog://about',
        { description: 'What this catalog holds and how to address a book.', mimeType: 'application/json' },
        async uri => ({
            contents: [
                {
                    uri: uri.href,
                    mimeType: 'application/json',
                    text: JSON.stringify({ books: Object.keys(BOOKS).length, book_uri_template: 'books://{isbn}' })
                }
            ]
        })
    );

    server.registerResource(
        'book',
        new ResourceTemplate('books://{isbn}', {
            // A `list` callback makes every concrete book show up in resources/list.
            // Use `list: undefined` when the set is too large or unbounded to enumerate.
            list: async () => ({
                resources: Object.entries(BOOKS).map(([isbn, b]) => ({ uri: `books://${isbn}`, name: b.title }))
            })
        }),
        { description: 'One book, addressed by its 13-digit ISBN.', mimeType: 'application/json' },
        async (uri, { isbn }) => {
            const key = String(isbn);
            const book = BOOKS[key];
            // Resources have no isError result: a miss is a protocol error carrying the URI.
            if (!book) throw new ResourceNotFoundError(uri.href);
            return { contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify({ isbn: key, ...book }) }] };
        }
    );

    return server;
}

if (import.meta.main) {
    serveStdio(createServer);
}
