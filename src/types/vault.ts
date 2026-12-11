export type OperatingMode = 'MODE_A' | 'MODE_B';

export interface VaultInfo {
  id: string;
  name: string;
  salt_b64: string;
  verifier_iv_b64: string;
  verifier_ciphertext_b64: string;
  kdf_iterations: number;
  kdf_algorithm: string;
  cipher_algorithm: string;
  created_at: string;
}

export interface VaultResponse {
  exists: boolean;
  vault: VaultInfo | null;
}

export interface EncryptedFileItem {
  id: string;
  original_filename: string;
  mime_type: string;
  original_size: number;
  encrypted_size: number;
  iv_b64: string;
  encryption_mode: OperatingMode;
  created_at: string;
}

export interface FileListPayload {
  files: EncryptedFileItem[];
  total_encrypted_bytes: number;
  total_original_bytes: number;
  max_file_bytes: number;
  file_count: number;
}

export interface HealthStatus {
  status: string;
  storage_engine: string;
  max_upload_bytes: number;
  vault_initialized: boolean;
}

export type ActivityOutcome = 'success' | 'info' | 'warning' | 'error';

export interface ActivityEntry {
  id: string;
  timestamp: string;
  action: string;
  detail: string;
  outcome: ActivityOutcome;
}
