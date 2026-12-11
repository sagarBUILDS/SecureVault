
from datetime import datetime, timezone
import uuid

from fastapi import FastAPI, File, Form, HTTPException, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from database import get_db, init_db
from models import (
    EncryptedFileMeta,
    FileListResponse,
    VaultCreateRequest,
    VaultPublicInfo,
    VaultResponse,
    decode_exact_b64,
)
from storage import (
    MAX_UPLOAD_BYTES,
    ensure_storage_dir,
    resolve_safe_ciphertext_path,
    sanitize_display_filename,
    validate_uuid,
)


app = FastAPI(
    title="SecureVault Ciphertext Storage API",
    description="Zero-knowledge ciphertext storage backend for SecureVault.",
    version="1.0.0",
)


ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]


app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Accept"],
    expose_headers=["X-File-IV", "X-Original-Filename", "X-Mime-Type"],
)


@app.on_event("startup")
def on_startup() -> None:
    ensure_storage_dir()
    init_db()


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ---------------------------------------------------------
# HEALTH CHECK
# ---------------------------------------------------------

@app.get("/api/health")
def health_check():
    ensure_storage_dir()
    init_db()

    with get_db() as conn:
        row = conn.execute(
            "SELECT COUNT(*) AS cnt FROM vaults"
        ).fetchone()

        vault_initialized = bool(row and row["cnt"] > 0)

    return {
        "status": "ok",
        "storage_engine": "sqlite",
        "max_upload_bytes": MAX_UPLOAD_BYTES,
        "vault_initialized": vault_initialized,
    }


# ---------------------------------------------------------
# LEGACY SINGLE-VAULT API
# Kept for compatibility with existing frontend code.
# ---------------------------------------------------------

@app.get("/api/vault", response_model=VaultResponse)
def get_vault():
    with get_db() as conn:
        row = conn.execute(
            """
            SELECT id, name, salt_b64, verifier_iv_b64,
                   verifier_ciphertext_b64, kdf_iterations,
                   kdf_algorithm, cipher_algorithm, created_at
            FROM vaults
            ORDER BY created_at ASC
            LIMIT 1
            """
        ).fetchone()

    if not row:
        return VaultResponse(exists=False, vault=None)

    return VaultResponse(
        exists=True,
        vault=VaultPublicInfo(**dict(row)),
    )


@app.post(
    "/api/vault",
    response_model=VaultPublicInfo,
    status_code=status.HTTP_201_CREATED,
)
def create_vault(payload: VaultCreateRequest):
    with get_db() as conn:
        existing = conn.execute(
            "SELECT id FROM vaults LIMIT 1"
        ).fetchone()

        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A vault already exists on this instance. Use /api/vaults to create another.",
            )

        vault_id = str(uuid.uuid4())
        created_at = utc_now_iso()

        conn.execute(
            """
            INSERT INTO vaults (
                id, name, salt_b64, verifier_iv_b64,
                verifier_ciphertext_b64, kdf_iterations,
                kdf_algorithm, cipher_algorithm, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                vault_id,
                payload.name,
                payload.salt_b64,
                payload.verifier_iv_b64,
                payload.verifier_ciphertext_b64,
                payload.kdf_iterations,
                "PBKDF2-SHA256",
                "AES-256-GCM",
                created_at,
            ),
        )

    return VaultPublicInfo(
        id=vault_id,
        name=payload.name,
        salt_b64=payload.salt_b64,
        verifier_iv_b64=payload.verifier_iv_b64,
        verifier_ciphertext_b64=payload.verifier_ciphertext_b64,
        kdf_iterations=payload.kdf_iterations,
        kdf_algorithm="PBKDF2-SHA256",
        cipher_algorithm="AES-256-GCM",
        created_at=created_at,
    )


# ---------------------------------------------------------
# MULTI-VAULT API
# ---------------------------------------------------------

@app.get(
    "/api/vaults",
    response_model=list[VaultPublicInfo],
)
def list_vaults():
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT id, name, salt_b64, verifier_iv_b64,
                   verifier_ciphertext_b64, kdf_iterations,
                   kdf_algorithm, cipher_algorithm, created_at
            FROM vaults
            ORDER BY created_at ASC
            """
        ).fetchall()

    return [
        VaultPublicInfo(**dict(row))
        for row in rows
    ]


@app.get(
    "/api/vaults/{vault_id}",
    response_model=VaultPublicInfo,
)
def get_vault_by_id(vault_id: str):
    try:
        safe_id = validate_uuid(vault_id)
    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc),
        ) from exc

    with get_db() as conn:
        row = conn.execute(
            """
            SELECT id, name, salt_b64, verifier_iv_b64,
                   verifier_ciphertext_b64, kdf_iterations,
                   kdf_algorithm, cipher_algorithm, created_at
            FROM vaults
            WHERE id = ?
            """,
            (safe_id,),
        ).fetchone()

    if not row:
        raise HTTPException(
            status_code=404,
            detail="Vault not found.",
        )

    return VaultPublicInfo(**dict(row))


@app.post(
    "/api/vaults",
    response_model=VaultPublicInfo,
    status_code=status.HTTP_201_CREATED,
)
def create_additional_vault(payload: VaultCreateRequest):
    vault_id = str(uuid.uuid4())
    created_at = utc_now_iso()

    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO vaults (
                id, name, salt_b64, verifier_iv_b64,
                verifier_ciphertext_b64, kdf_iterations,
                kdf_algorithm, cipher_algorithm, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                vault_id,
                payload.name,
                payload.salt_b64,
                payload.verifier_iv_b64,
                payload.verifier_ciphertext_b64,
                payload.kdf_iterations,
                "PBKDF2-SHA256",
                "AES-256-GCM",
                created_at,
            ),
        )

    return VaultPublicInfo(
        id=vault_id,
        name=payload.name,
        salt_b64=payload.salt_b64,
        verifier_iv_b64=payload.verifier_iv_b64,
        verifier_ciphertext_b64=payload.verifier_ciphertext_b64,
        kdf_iterations=payload.kdf_iterations,
        kdf_algorithm="PBKDF2-SHA256",
        cipher_algorithm="AES-256-GCM",
        created_at=created_at,
    )


# ---------------------------------------------------------
# FILE UPLOAD
# ---------------------------------------------------------

@app.post(
    "/api/files/upload",
    response_model=EncryptedFileMeta,
    status_code=status.HTTP_201_CREATED,
)
async def upload_encrypted_file(
    file: UploadFile = File(...),
    original_filename: str = Form(...),
    mime_type: str = Form("application/octet-stream"),
    original_size: int = Form(...),
    iv_b64: str = Form(...),
    encryption_mode: str = Form("MODE_A"),
    vault_id: str = Form(...),
):
    if encryption_mode not in ("MODE_A", "MODE_B"):
        raise HTTPException(
            status_code=400,
            detail="Invalid encryption_mode.",
        )

    if original_size < 0 or original_size > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=400,
            detail="Invalid original_size.",
        )

    try:
        decode_exact_b64(iv_b64, expected_len=12)
    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid IV: {exc}",
        ) from exc

    try:
        selected_vault_id = validate_uuid(vault_id)
    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc),
        ) from exc

    with get_db() as conn:
        vault = conn.execute(
            "SELECT id FROM vaults WHERE id = ?",
            (selected_vault_id,),
        ).fetchone()

    if not vault:
        raise HTTPException(
            status_code=404,
            detail="Selected vault not found.",
        )

    # Read ciphertext in bounded chunks.
    chunks: list[bytes] = []
    total_bytes = 0
    chunk_size = 256 * 1024

    while True:
        chunk = await file.read(chunk_size)

        if not chunk:
            break

        total_bytes += len(chunk)

        if total_bytes > MAX_UPLOAD_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Ciphertext exceeds 10 MB upload limit.",
            )

        chunks.append(chunk)

    ciphertext = b"".join(chunks)

    if len(ciphertext) < 16:
        raise HTTPException(
            status_code=400,
            detail="Ciphertext must include at least a 16-byte AES-GCM authentication tag.",
        )

    file_id = str(uuid.uuid4())
    dest_path = resolve_safe_ciphertext_path(file_id)

    safe_name = sanitize_display_filename(original_filename)

    safe_mime = (
        (mime_type or "application/octet-stream").strip()[:128]
        or "application/octet-stream"
    )

    created_at = utc_now_iso()

    # Save ciphertext.
    dest_path.write_bytes(ciphertext)

    try:
        with get_db() as conn:
            conn.execute(
                """
                INSERT INTO encrypted_files (
                    id, vault_id, original_filename, mime_type,
                    original_size, encrypted_size, iv_b64,
                    encryption_mode, storage_filename, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    file_id,
                    selected_vault_id,
                    safe_name,
                    safe_mime,
                    original_size,
                    len(ciphertext),
                    iv_b64,
                    encryption_mode,
                    dest_path.name,
                    created_at,
                ),
            )

    except Exception:
        # Avoid leaving an orphaned ciphertext file if DB insertion fails.
        if dest_path.exists():
            dest_path.unlink()
        raise

    return EncryptedFileMeta(
        id=file_id,
        original_filename=safe_name,
        mime_type=safe_mime,
        original_size=original_size,
        encrypted_size=len(ciphertext),
        iv_b64=iv_b64,
        encryption_mode=encryption_mode,
        created_at=created_at,
    )


# ---------------------------------------------------------
# VAULT-SPECIFIC FILE LISTING
# ---------------------------------------------------------

@app.get(
    "/api/files",
    response_model=FileListResponse,
)
def list_files(vault_id: str):
    try:
        safe_vault_id = validate_uuid(vault_id)
    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc),
        ) from exc

    with get_db() as conn:
        vault = conn.execute(
            "SELECT id FROM vaults WHERE id = ?",
            (safe_vault_id,),
        ).fetchone()

        if not vault:
            raise HTTPException(
                status_code=404,
                detail="Selected vault not found.",
            )

        rows = conn.execute(
            """
            SELECT id, original_filename, mime_type,
                   original_size, encrypted_size, iv_b64,
                   encryption_mode, created_at
            FROM encrypted_files
            WHERE vault_id = ?
            ORDER BY created_at DESC
            """,
            (safe_vault_id,),
        ).fetchall()

    files = [
        EncryptedFileMeta(**dict(row))
        for row in rows
    ]

    total_encrypted = sum(
        item.encrypted_size for item in files
    )

    total_original = sum(
        item.original_size for item in files
    )

    return FileListResponse(
        files=files,
        total_encrypted_bytes=total_encrypted,
        total_original_bytes=total_original,
        max_file_bytes=MAX_UPLOAD_BYTES,
        file_count=len(files),
    )


# ---------------------------------------------------------
# VAULT-SPECIFIC FILE DOWNLOAD
# ---------------------------------------------------------

@app.get("/api/files/{file_id}/download")
def download_encrypted_file(
    file_id: str,
    vault_id: str,
):
    try:
        safe_id = validate_uuid(file_id)
        safe_vault_id = validate_uuid(vault_id)
        file_path = resolve_safe_ciphertext_path(safe_id)

    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc),
        ) from exc

    with get_db() as conn:
        row = conn.execute(
            """
            SELECT id, original_filename, mime_type, iv_b64
            FROM encrypted_files
            WHERE id = ? AND vault_id = ?
            """,
            (safe_id, safe_vault_id),
        ).fetchone()

    if not row or not file_path.exists():
        raise HTTPException(
            status_code=404,
            detail="Encrypted file not found in this vault.",
        )

    return FileResponse(
        path=file_path,
        media_type="application/octet-stream",
        filename=f"{safe_id}.enc",
        headers={
            "Cache-Control": "no-store",
            "X-File-IV": row["iv_b64"],
        },
    )


# ---------------------------------------------------------
# VAULT-SPECIFIC FILE DELETION
# ---------------------------------------------------------

@app.delete("/api/files/{file_id}")
def delete_encrypted_file(
    file_id: str,
    vault_id: str,
):
    try:
        safe_id = validate_uuid(file_id)
        safe_vault_id = validate_uuid(vault_id)
        file_path = resolve_safe_ciphertext_path(safe_id)

    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc),
        ) from exc

    with get_db() as conn:
        row = conn.execute(
            """
            SELECT id
            FROM encrypted_files
            WHERE id = ? AND vault_id = ?
            """,
            (safe_id, safe_vault_id),
        ).fetchone()

        if not row:
            raise HTTPException(
                status_code=404,
                detail="Encrypted file not found in this vault.",
            )

        conn.execute(
            """
            DELETE FROM encrypted_files
            WHERE id = ? AND vault_id = ?
            """,
            (safe_id, safe_vault_id),
        )

    if file_path.exists():
        file_path.unlink()

    return {
        "deleted": True,
        "id": safe_id,
    }
