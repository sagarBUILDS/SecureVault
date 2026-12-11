
import type {
  EncryptedFileItem,
  FileListPayload,
  HealthStatus,
  OperatingMode,
  VaultInfo,
  VaultResponse,
} from '../types/vault';

// All frontend API requests go to the FastAPI backend.
// This keeps vaults and encrypted files in the same database.
const API_BASE_URL = 'http://127.0.0.1:8000';

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as {
      detail?: string;
      message?: string;
    };

    if (data?.detail) return data.detail;
    if (data?.message) return data.message;
  } catch {
    // Fallback to HTTP status text.
  }

  return `Request failed (${response.status} ${response.statusText})`;
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }

  return (await res.json()) as T;
}

// --------------------------------------------------
// HEALTH
// --------------------------------------------------

export async function fetchHealth(): Promise<HealthStatus> {
  const res = await fetch(`${API_BASE_URL}/api/health`, {
    cache: 'no-store',
  });

  return handleResponse<HealthStatus>(res);
}

// --------------------------------------------------
// VAULT MANAGEMENT
// --------------------------------------------------

export async function fetchVault(): Promise<VaultResponse> {
  const res = await fetch(`${API_BASE_URL}/api/vault`, {
    cache: 'no-store',
  });

  return handleResponse<VaultResponse>(res);
}

export async function fetchVaults(): Promise<VaultInfo[]> {
  const res = await fetch(`${API_BASE_URL}/api/vaults`, {
    cache: 'no-store',
  });

  return handleResponse<VaultInfo[]>(res);
}

export async function fetchVaultById(
  vaultId: string
): Promise<VaultInfo> {
  const res = await fetch(
    `${API_BASE_URL}/api/vaults/${encodeURIComponent(vaultId)}`,
    { cache: 'no-store' }
  );

  return handleResponse<VaultInfo>(res);
}

export async function createVault(payload: {
  name: string;
  salt_b64: string;
  verifier_iv_b64: string;
  verifier_ciphertext_b64: string;
  kdf_iterations: number;
}): Promise<VaultInfo> {
  const res = await fetch(`${API_BASE_URL}/api/vault`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  return handleResponse<VaultInfo>(res);
}

export async function createAdditionalVault(payload: {
  name: string;
  salt_b64: string;
  verifier_iv_b64: string;
  verifier_ciphertext_b64: string;
  kdf_iterations: number;
}): Promise<VaultInfo> {
  const res = await fetch(`${API_BASE_URL}/api/vaults`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  return handleResponse<VaultInfo>(res);
}

// --------------------------------------------------
// ENCRYPTED FILE LIST
// --------------------------------------------------

export async function fetchEncryptedFiles(
  vaultId: string
): Promise<FileListPayload> {
  if (!vaultId) {
    throw new Error('A vault must be selected before loading files.');
  }

  const params = new URLSearchParams({
    vault_id: vaultId,
  });

  const res = await fetch(
    `${API_BASE_URL}/api/files?${params.toString()}`,
    { cache: 'no-store' }
  );

  return handleResponse<FileListPayload>(res);
}

// --------------------------------------------------
// FILE UPLOAD
// --------------------------------------------------

export async function uploadCiphertextFile(params: {
  vaultId: string;
  ciphertextBlob: Blob;
  original_filename: string;
  mime_type: string;
  original_size: number;
  iv_b64: string;
  encryption_mode: OperatingMode;
}): Promise<EncryptedFileItem> {
  if (!params.vaultId) {
    throw new Error('A vault must be selected before uploading.');
  }

  const form = new FormData();

  // Only encrypted ciphertext is uploaded.
  form.append('file', params.ciphertextBlob, 'ciphertext.enc');
  form.append('vault_id', params.vaultId);
  form.append('original_filename', params.original_filename);
  form.append(
    'mime_type',
    params.mime_type || 'application/octet-stream'
  );
  form.append('original_size', String(params.original_size));
  form.append('iv_b64', params.iv_b64);
  form.append('encryption_mode', params.encryption_mode);

  const res = await fetch(`${API_BASE_URL}/api/files/upload`, {
    method: 'POST',
    body: form,
  });

  return handleResponse<EncryptedFileItem>(res);
}

// --------------------------------------------------
// FILE DOWNLOAD
// --------------------------------------------------

export async function downloadCiphertextFile(
  fileId: string,
  vaultId: string
): Promise<ArrayBuffer> {
  if (!vaultId) {
    throw new Error('A vault must be selected before downloading.');
  }

  const params = new URLSearchParams({
    vault_id: vaultId,
  });

  const res = await fetch(
    `${API_BASE_URL}/api/files/${encodeURIComponent(fileId)}/download?${params.toString()}`,
    { cache: 'no-store' }
  );

  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }

  return await res.arrayBuffer();
}

// --------------------------------------------------
// FILE DELETE
// --------------------------------------------------

export async function deleteEncryptedFile(
  fileId: string,
  vaultId: string
): Promise<{ deleted: boolean; id: string }> {
  if (!vaultId) {
    throw new Error('A vault must be selected before deleting.');
  }

  const params = new URLSearchParams({
    vault_id: vaultId,
  });

  const res = await fetch(
    `${API_BASE_URL}/api/files/${encodeURIComponent(fileId)}?${params.toString()}`,
    {
      method: 'DELETE',
    }
  );

  return handleResponse<{ deleted: boolean; id: string }>(res);
}
