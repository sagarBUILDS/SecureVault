/**
 * Client-side Web Crypto API implementation for SecureVault.
 *
 * Cryptographic profile:
 * - Key Derivation: PBKDF2-SHA256, 600,000 iterations, random 16-byte vault salt
 * - Key Output: Non-extractable 256-bit AES-GCM CryptoKey
 * - File Encryption: AES-256-GCM with fresh random 12-byte IV per file and 128-bit auth tag
 */

export const PBKDF2_ITERATIONS = 600_000;
export const VAULT_SALT_BYTES = 16;
export const FILE_IV_BYTES = 12;
export const AES_KEY_BITS = 256;
export const GCM_TAG_BITS = 128;
export const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

const VERIFIER_PLAINTEXT = 'SECUREVAULT_KEY_VERIFIER_V1';

export function assertWebCryptoAvailable(): SubtleCrypto {
  if (typeof window === 'undefined' || !window.crypto || !window.crypto.subtle) {
    throw new Error(
      'Web Crypto API (crypto.subtle) is unavailable. Open SecureVault over HTTPS or localhost.'
    );
  }
  return window.crypto.subtle;
}

export function generateRandomBytes(length: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(length));
  window.crypto.getRandomValues(bytes);
  return bytes;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToUint8Array(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function deriveVaultKey(
  masterPassword: string,
  saltB64: string,
  iterations: number = PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  const subtle = assertWebCryptoAvailable();
  if (!masterPassword) {
    throw new Error('Master password is required.');
  }

  const salt = base64ToUint8Array(saltB64);
  if (salt.byteLength !== VAULT_SALT_BYTES) {
    throw new Error(`Invalid vault salt length: expected ${VAULT_SALT_BYTES} bytes.`);
  }

  const passwordBytes = new TextEncoder().encode(masterPassword);
  const keyMaterial = await subtle.importKey(
    'raw',
    passwordBytes,
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  // Derive a non-extractable 256-bit AES-GCM CryptoKey
  const derivedKey = await subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    {
      name: 'AES-GCM',
      length: AES_KEY_BITS,
    },
    false,
    ['encrypt', 'decrypt']
  );

  // Overwrite temporary password bytes in memory
  passwordBytes.fill(0);

  return derivedKey;
}

export async function createVaultCryptoPayload(masterPassword: string): Promise<{
  salt_b64: string;
  verifier_iv_b64: string;
  verifier_ciphertext_b64: string;
  kdf_iterations: number;
  initialKey: CryptoKey;
}> {
  const subtle = assertWebCryptoAvailable();
  const salt = generateRandomBytes(VAULT_SALT_BYTES);
  const salt_b64 = uint8ArrayToBase64(salt);

  const initialKey = await deriveVaultKey(masterPassword, salt_b64, PBKDF2_ITERATIONS);
  const verifierIv = generateRandomBytes(FILE_IV_BYTES);
  const verifierData = new TextEncoder().encode(VERIFIER_PLAINTEXT);

  const verifierCiphertext = await subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: verifierIv,
      tagLength: GCM_TAG_BITS,
    },
    initialKey,
    verifierData
  );

  return {
    salt_b64,
    verifier_iv_b64: uint8ArrayToBase64(verifierIv),
    verifier_ciphertext_b64: uint8ArrayToBase64(new Uint8Array(verifierCiphertext)),
    kdf_iterations: PBKDF2_ITERATIONS,
    initialKey,
  };
}

export async function verifyVaultKey(
  key: CryptoKey,
  verifierIvB64: string,
  verifierCiphertextB64: string
): Promise<boolean> {
  const subtle = assertWebCryptoAvailable();
  try {
    const iv = base64ToUint8Array(verifierIvB64);
    const ciphertext = base64ToUint8Array(verifierCiphertextB64);
    const decrypted = await subtle.decrypt(
      {
        name: 'AES-GCM',
        iv,
        tagLength: GCM_TAG_BITS,
      },
      key,
      ciphertext
    );
    const decoded = new TextDecoder().decode(decrypted);
    return decoded === VERIFIER_PLAINTEXT;
  } catch {
    return false;
  }
}

export async function encryptFileWithKey(
  file: File,
  key: CryptoKey
): Promise<{
  ciphertextBlob: Blob;
  iv_b64: string;
  original_size: number;
  encrypted_size: number;
}> {
  const subtle = assertWebCryptoAvailable();
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('Selected file exceeds the 10 MB upload limit.');
  }

  const plaintextBuffer = await file.arrayBuffer();
  const iv = generateRandomBytes(FILE_IV_BYTES);

  const ciphertextBuffer = await subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      tagLength: GCM_TAG_BITS,
    },
    key,
    plaintextBuffer
  );

  const ciphertextBlob = new Blob([ciphertextBuffer], {
    type: 'application/octet-stream',
  });

  return {
    ciphertextBlob,
    iv_b64: uint8ArrayToBase64(iv),
    original_size: file.size,
    encrypted_size: ciphertextBuffer.byteLength,
  };
}

export async function decryptFileWithKey(
  ciphertextBuffer: ArrayBuffer,
  ivB64: string,
  key: CryptoKey,
  mimeType: string
): Promise<Blob> {
  const subtle = assertWebCryptoAvailable();
  const iv = base64ToUint8Array(ivB64);
  if (iv.byteLength !== FILE_IV_BYTES) {
    throw new Error(`Invalid IV length: expected ${FILE_IV_BYTES} bytes.`);
  }

  try {
    const plaintextBuffer = await subtle.decrypt(
      {
        name: 'AES-GCM',
        iv,
        tagLength: GCM_TAG_BITS,
      },
      key,
      ciphertextBuffer
    );
    return new Blob([plaintextBuffer], {
      type: mimeType || 'application/octet-stream',
    });
  } catch {
    throw new Error(
      'AES-256-GCM authentication failed: wrong master password or tampered ciphertext.'
    );
  }
}

export async function computePublicSaltFingerprint(saltB64: string): Promise<string> {
  const subtle = assertWebCryptoAvailable();
  const saltBytes = base64ToUint8Array(saltB64);
  const digest = await subtle.digest('SHA-256', saltBytes);
  const hex = Array.from(new Uint8Array(digest))
    .slice(0, 6)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join(':');
  return hex.toUpperCase();
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  return `${value.toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`;
}
