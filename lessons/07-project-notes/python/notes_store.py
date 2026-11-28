"""Read-only access to the project notes database.

    python notes_store.py init ../data/notes.db   # create the database from seed.sql
"""

import base64
import binascii
import json
import sqlite3
import sys
from dataclasses import dataclass
from pathlib import Path

SEED_SQL = Path(__file__).resolve().parent.parent / "data" / "seed.sql"


class InvalidCursor(ValueError):
    pass


@dataclass(frozen=True)
class Page:
    items: list[dict]
    next_cursor: str | None


def create_database(path: str | Path) -> None:
    """Setup only. The server itself never opens the database for writing."""
    with sqlite3.connect(path) as db:
        db.executescript(SEED_SQL.read_text())


def encode_cursor(after_id: int) -> str:
    # Opaque to clients so the paging scheme can change without breaking them.
    return base64.urlsafe_b64encode(json.dumps({"after": after_id}).encode()).decode()


def decode_cursor(cursor: str) -> int:
    try:
        after = json.loads(base64.urlsafe_b64decode(cursor.encode()))["after"]
    except (binascii.Error, ValueError, KeyError, TypeError) as exc:
        raise InvalidCursor("cursor is not one this server issued") from exc
    if not isinstance(after, int) or after < 1:
        raise InvalidCursor("cursor is not one this server issued")
    return after


def _escape_like(text: str) -> str:
    # Without this, a query of "%" would match every note.
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class NotesStore:
    def __init__(self, path: str | Path):
        if not Path(path).exists():
            raise FileNotFoundError(f"Database not found: {path}. Run: python notes_store.py init {path}")
        # mode=ro: the file is opened read-only at the OS level.
        # query_only: SQLite refuses writes even if a bug builds a write statement.
        self._db = sqlite3.connect(f"file:{Path(path).resolve()}?mode=ro", uri=True, check_same_thread=False)
        self._db.row_factory = sqlite3.Row
        self._db.execute("PRAGMA query_only = ON")

    def close(self) -> None:
        self._db.close()

    def list_projects(self) -> list[dict]:
        rows = self._db.execute(
            "SELECT p.slug, p.name, COUNT(n.id) AS note_count FROM projects p "
            "LEFT JOIN notes n ON n.project_id = p.id GROUP BY p.id ORDER BY p.slug"
        )
        return [dict(r) for r in rows]

    def search_notes(
        self, query: str | None, project: str | None, tag: str | None, limit: int, cursor: str | None
    ) -> Page:
        sql = (
            "SELECT n.id, p.slug AS project, n.title, n.tag, n.updated_at, substr(n.body, 1, 120) AS snippet "
            "FROM notes n JOIN projects p ON p.id = n.project_id WHERE 1 = 1"
        )
        params: list = []
        if query:
            sql += " AND (n.title LIKE ? ESCAPE '\\' OR n.body LIKE ? ESCAPE '\\')"
            like = f"%{_escape_like(query)}%"
            params += [like, like]
        if project:
            sql += " AND p.slug = ?"
            params.append(project)
        if tag:
            sql += " AND n.tag = ?"
            params.append(tag)
        if cursor:
            sql += " AND n.id < ?"
            params.append(decode_cursor(cursor))
        # Keyset pagination: stable under concurrent inserts, unlike OFFSET.
        sql += " ORDER BY n.id DESC LIMIT ?"
        params.append(limit + 1)  # one extra row tells us whether another page exists
        rows = [dict(r) for r in self._db.execute(sql, params)]
        has_more = len(rows) > limit
        items = rows[:limit]
        return Page(items=items, next_cursor=encode_cursor(items[-1]["id"]) if has_more else None)

    def get_note(self, note_id: int) -> dict | None:
        row = self._db.execute(
            "SELECT n.id, p.slug AS project, n.title, n.body, n.tag, n.updated_at "
            "FROM notes n JOIN projects p ON p.id = n.project_id WHERE n.id = ?",
            (note_id,),
        ).fetchone()
        return dict(row) if row else None


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] != "init":
        sys.exit("usage: python notes_store.py init <path-to-db>")
    target = Path(sys.argv[2])
    if target.exists():
        sys.exit(f"{target} already exists; delete it first if you want a fresh copy")
    create_database(target)
    print(f"created {target}", file=sys.stderr)
