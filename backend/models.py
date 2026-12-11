import base64
import binascii
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator


def decode_exact_b64(value: str, expected_len: Optional[int] = None, min_len: int = 1) -> bytes:
    try:
        raw = base64.b64decode(value, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError("Invalid base64 encoding.") from exc
    if expected_len is not None and len(raw) != expected_len:
        raise ValueError(f"Expected {expected_len} bytes, got {len(raw)}.")
    if len(raw) < min_len:
        raise ValueError(f"Expected at least {min_len} bytes, got {len(raw)}.")
    return raw


class VaultCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    salt_b64: str
    verifier_iv_b64: str
    verifier_ciphertext_b64: str
    kdf_iterations: int = Field(..., ge=600000, le=2000000)

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Vault name cannot be blank.")
        return cleaned

    @field_validator("salt_b64")
    @classmethod
    def validate_salt(cls, v: str) -> str:
        decode_exact_b64(v, expected_len=16)
        return v

    @field_validator("verifier_iv_b64")
    @classmethod
    def validate_verifier_iv(cls, v: str) -> str:
        decode_exact_b64(v, expected_len=12)
        return v

    @field_validator("verifier_ciphertext_b64")
    @classmethod
    def validate_verifier_ct(cls, v: str) -> str:
        # Must include at least the 16-byte (128-bit) GCM authentication tag
        decode_exact_b64(v, min_len=16)
        return v


class VaultPublicInfo(BaseModel):
    id: str
    name: str
    salt_b64: str
    verifier_iv_b64: str
    verifier_ciphertext_b64: str
    kdf_iterations: int
    kdf_algorithm: str
    cipher_algorithm: str
    created_at: str


class VaultResponse(BaseModel):
    exists: bool
    vault: Optional[VaultPublicInfo] = None


class EncryptedFileMeta(BaseModel):
    id: str
    original_filename: str
    mime_type: str
    original_size: int
    encrypted_size: int
    iv_b64: str
    encryption_mode: Literal["MODE_A", "MODE_B"]
    created_at: str


class FileListResponse(BaseModel):
    files: list[EncryptedFileMeta]
    total_encrypted_bytes: int
    total_original_bytes: int
    max_file_bytes: int
    file_count: int
