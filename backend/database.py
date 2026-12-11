import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = Path(os.environ.get("SECUREVAULT_DB_PATH", str(BASE_DIR / "securevault.db")))


def init_db() -> None:
    """Create SQLite tables if they do not exist."""
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA foreign_keys=ON;")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS vaults (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                salt_b64 TEXT NOT NULL,
                verifier_iv_b64 TEXT NOT NULL,
                verifier_ciphertext_b64 TEXT NOT NULL,
                kdf_iterations INTEGER NOT NULL,
                kdf_algorithm TEXT NOT NULL DEFAULT 'PBKDF2-SHA256',
                cipher_algorithm TEXT NOT NULL DEFAULT 'AES-256-GCM',
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS encrypted_files (
                id TEXT PRIMARY KEY,
                vault_id TEXT NOT NULL,
                original_filename TEXT NOT NULL,
                mime_type TEXT NOT NULL,
                original_size INTEGER NOT NULL,
                encrypted_size INTEGER NOT NULL,
                iv_b64 TEXT NOT NULL,
                encryption_mode TEXT NOT NULL,
                storage_filename TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (vault_id) REFERENCES vaults(id) ON DELETE CASCADE
            )
            """
        )
        conn.commit()


@contextmanager
def get_db() -> Iterator[sqlite3.Connection]:
    """Yield a parameterized SQLite connection with row dictionary access."""
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON;")
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()
