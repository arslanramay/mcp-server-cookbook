/**
 * Read-only access to the project notes database.
 *
 *   npx tsx store.ts init ../data/notes.db   # create the database from seed.sql
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const SEED_SQL = fileURLToPath(new URL('../data/seed.sql', import.meta.url));

export class InvalidCursor extends Error {}

export interface NoteSummary {
    id: number;
    project: string;
    title: string;
    tag: string;
    updated_at: string;
    snippet: string;
}
export interface Note {
    id: number;
    project: string;
    title: string;
    body: string;
    tag: string;
    updated_at: string;
}
export interface Project {
    slug: string;
    name: string;
    note_count: number;
}

/** Setup only. The server itself never opens the database for writing. */
export function createDatabase(path: string): void {
    const db = new DatabaseSync(path);
    db.exec(readFileSync(SEED_SQL, 'utf8'));
    db.close();
}

// Opaque to clients so the paging scheme can change without breaking them.
export const encodeCursor = (afterId: number) => Buffer.from(JSON.stringify({ after: afterId })).toString('base64url');

export function decodeCursor(cursor: string): number {
    let after: unknown;
    try {
        after = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')).after;
    } catch {
        throw new InvalidCursor('cursor is not one this server issued');
    }
    if (!Number.isInteger(after) || (after as number) < 1) throw new InvalidCursor('cursor is not one this server issued');
    return after as number;
}

// Without this, a query of "%" would match every note.
const escapeLike = (text: string) => text.replace(/[\\%_]/g, ch => `\\${ch}`);

export class NotesStore {
    readonly db: DatabaseSync;

    constructor(path: string) {
        if (!existsSync(path)) throw new Error(`Database not found: ${path}. Run: npx tsx store.ts init ${path}`);
        // readOnly opens the file read-only; query_only makes SQLite refuse writes
        // even if a bug ever builds a write statement.
        this.db = new DatabaseSync(resolve(path), { readOnly: true });
        this.db.exec('PRAGMA query_only = ON');
    }

    close() {
        this.db.close();
    }

    listProjects(): Project[] {
        return this.db
            .prepare(
                'SELECT p.slug, p.name, COUNT(n.id) AS note_count FROM projects p ' +
                    'LEFT JOIN notes n ON n.project_id = p.id GROUP BY p.id ORDER BY p.slug'
            )
            .all() as unknown as Project[];
    }

    searchNotes(opts: { query?: string; project?: string; tag?: string; limit: number; cursor?: string }) {
        let sql =
            'SELECT n.id, p.slug AS project, n.title, n.tag, n.updated_at, substr(n.body, 1, 120) AS snippet ' +
            'FROM notes n JOIN projects p ON p.id = n.project_id WHERE 1 = 1';
        const params: SQLInputValue[] = [];
        if (opts.query) {
            sql += " AND (n.title LIKE ? ESCAPE '\\' OR n.body LIKE ? ESCAPE '\\')";
            const like = `%${escapeLike(opts.query)}%`;
            params.push(like, like);
        }
        if (opts.project) {
            sql += ' AND p.slug = ?';
            params.push(opts.project);
        }
        if (opts.tag) {
            sql += ' AND n.tag = ?';
            params.push(opts.tag);
        }
        if (opts.cursor) {
            sql += ' AND n.id < ?';
            params.push(decodeCursor(opts.cursor));
        }
        // Keyset pagination: stable under concurrent inserts, unlike OFFSET.
        sql += ' ORDER BY n.id DESC LIMIT ?';
        params.push(opts.limit + 1); // one extra row tells us whether another page exists
        const rows = this.db.prepare(sql).all(...params) as unknown as NoteSummary[];
        const items = rows.slice(0, opts.limit);
        const last = items.at(-1);
        return { items, nextCursor: rows.length > opts.limit && last ? encodeCursor(last.id) : null };
    }

    getNote(id: number): Note | undefined {
        return this.db
            .prepare(
                'SELECT n.id, p.slug AS project, n.title, n.body, n.tag, n.updated_at ' +
                    'FROM notes n JOIN projects p ON p.id = n.project_id WHERE n.id = ?'
            )
            .get(id) as unknown as Note | undefined;
    }
}

if (import.meta.main) {
    const [command, target] = process.argv.slice(2);
    if (command !== 'init' || !target) {
        console.error('usage: npx tsx store.ts init <path-to-db>');
        process.exit(1);
    }
    if (existsSync(target)) {
        console.error(`${target} already exists; delete it first if you want a fresh copy`);
        process.exit(1);
    }
    createDatabase(target);
    console.error(`created ${target}`);
}
