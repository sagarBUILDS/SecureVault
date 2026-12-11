import os
import re
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
STORAGE_DIR = Path(
    os.environ.get("SECUREVAULT_STORAGE_DIR", str(BASE_DIR / "encrypted-storage"))
).resolve()

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB limit
UUID_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$",
    re.IGNORECASE,
)


def ensure_storage_dir() -> None:
    STORAGE_DIR.mkdir(parents=True, exist_ok=True)


def validate_uuid(file_id: str) -> str:
    if not UUID_RE.match(file_id):
        raise ValueError("Invalid UUID file identifier.")
    return file_id.lower()


def resolve_safe_ciphertext_path(file_id: str) -> Path:
    """Resolve a UUID-based ciphertext path strictly confined to STORAGE_DIR."""
    safe_id = validate_uuid(file_id)
    ensure_storage_dir()
    candidate = (STORAGE_DIR / f"{safe_id}.enc").resolve()
    storage_prefix = str(STORAGE_DIR) + os.sep
    if not str(candidate).startswith(storage_prefix):
        raise ValueError("Resolved path escaped storage directory.")
    return candidate


def sanitize_display_filename(filename: str) -> str:
    """Strip path traversal and control characters from display-only filename metadata."""
    base = filename.replace("\\", "/").split("/")[-1]
    cleaned = "".join(ch for ch in base if ch >= " " and ch != "\x7f").strip()
    if not cleaned:
        return "untitled.bin"
    return cleaned[:255]
