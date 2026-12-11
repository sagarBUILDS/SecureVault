import base64
import os
from pathlib import Path

from fastapi.testclient import TestClient
import pytest

from main import app
import database
import storage


@pytest.fixture()
def client(tmp_path: Path, monkeypatch):
    db_file = tmp_path / "test_vault.db"
    storage_dir = tmp_path / "encrypted-storage"
    monkeypatch.setattr(database, "DB_PATH", db_file)
    monkeypatch.setattr(storage, "STORAGE_DIR", storage_dir.resolve())
    database.init_db()
    storage.ensure_storage_dir()
    with TestClient(app) as test_client:
        yield test_client


def test_health_and_vault_lifecycle(client: TestClient):
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["vault_initialized"] is False

    salt = base64.b64encode(os.urandom(16)).decode()
    iv = base64.b64encode(os.urandom(12)).decode()
    verifier_ct = base64.b64encode(os.urandom(41)).decode()

    create_res = client.post(
        "/api/vault",
        json={
            "name": "Test Vault",
            "salt_b64": salt,
            "verifier_iv_b64": iv,
            "verifier_ciphertext_b64": verifier_ct,
            "kdf_iterations": 600000,
        },
    )
    assert create_res.status_code == 201
    assert create_res.json()["name"] == "Test Vault"

    get_res = client.get("/api/vault")
    assert get_res.status_code == 200
    assert get_res.json()["exists"] is True


def test_upload_download_delete_ciphertext_only(client: TestClient):
    salt = base64.b64encode(os.urandom(16)).decode()
    iv = base64.b64encode(os.urandom(12)).decode()
    verifier_ct = base64.b64encode(os.urandom(41)).decode()
    client.post(
        "/api/vault",
        json={
            "name": "Cipher Vault",
            "salt_b64": salt,
            "verifier_iv_b64": iv,
            "verifier_ciphertext_b64": verifier_ct,
            "kdf_iterations": 600000,
        },
    )

    ciphertext = os.urandom(64)
    file_iv = base64.b64encode(os.urandom(12)).decode()

    upload_res = client.post(
        "/api/files/upload",
        files={"file": ("ciphertext.enc", ciphertext, "application/octet-stream")},
        data={
            "original_filename": "secret.txt",
            "mime_type": "text/plain",
            "original_size": "48",
            "iv_b64": file_iv,
            "encryption_mode": "MODE_A",
        },
    )
    assert upload_res.status_code == 201
    file_id = upload_res.json()["id"]

    download_res = client.get(f"/api/files/{file_id}/download")
    assert download_res.status_code == 200
    assert download_res.content == ciphertext

    delete_res = client.delete(f"/api/files/{file_id}")
    assert delete_res.status_code == 200
    assert client.get(f"/api/files/{file_id}/download").status_code == 404
