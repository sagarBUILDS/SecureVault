import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import express from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';

const PORT = 3000;
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ROOT_DIR = process.cwd();
const STORAGE_DIR = path.resolve(ROOT_DIR, 'encrypted-storage');
const DB_PATH = path.resolve(ROOT_DIR, 'securevault.db');

function ensureStorageDir() {
  if (!fs.existsSync(STORAGE_DIR)) {
    fs.mkdirSync(STORAGE_DIR, { recursive: true });
  }
}

function validateUuid(fileId: string): string {
  if (!UUID_RE.test(fileId)) {
    throw new Error('Invalid UUID file identifier.');
  }
  return fileId.toLowerCase();
}

function resolveSafeCiphertextPath(fileId: string): string {
  const safeId = validateUuid(fileId);
  ensureStorageDir();
  const candidate = path.resolve(STORAGE_DIR, `${safeId}.enc`);
  if (!candidate.startsWith(STORAGE_DIR + path.sep)) {
    throw new Error('Resolved path escaped storage directory.');
  }
  return candidate;
}

function sanitizeDisplayFilename(filename: string): string {
  const base = String(filename || '').replace(/\\/g, '/').split('/').pop() ?? '';
  const cleaned = [...base].filter((ch) => ch >= ' ' && ch !== '\x7f').join('').trim();
  if (!cleaned) return 'untitled.bin';
  return cleaned.slice(0, 255);
}

function decodeExactBase64(b64: string, expectedBytes?: number, minBytes = 1): Buffer {
  if (typeof b64 !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(b64)) {
    throw new Error('Invalid base64 string.');
  }
  const buf = Buffer.from(b64, 'base64');
  if (expectedBytes !== undefined && buf.length !== expectedBytes) {
    throw new Error(`Expected ${expectedBytes} bytes, got ${buf.length}.`);
  }
  if (buf.length < minBytes) {
    throw new Error(`Expected at least ${minBytes} bytes, got ${buf.length}.`);
  }
  return buf;
}

ensureStorageDir();
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec(`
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
  );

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
  );
`);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
});

async function startServer() {
  const app = express();
  // app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    const row = db.prepare('SELECT COUNT(*) AS cnt FROM vaults').get() as { cnt: number };
    res.json({
      status: 'ok',
      storage_engine: 'sqlite',
      max_upload_bytes: MAX_UPLOAD_BYTES,
      vault_initialized: Boolean(row && row.cnt > 0),
    });
  });

  app.get('/api/vault', (_req, res) => {
    const row = db
      .prepare(
        `SELECT id, name, salt_b64, verifier_iv_b64, verifier_ciphertext_b64,
                kdf_iterations, kdf_algorithm, cipher_algorithm, created_at
         FROM vaults
         ORDER BY created_at ASC
         LIMIT 1`
      )
      .get();

    if (!row) {
      res.json({ exists: false, vault: null });
      return;
    }

    res.json({ exists: true, vault: row });
  });

  app.post('/api/vault', express.json({ limit: '1mb' }), (req, res) => {
    const existing = db.prepare('SELECT id FROM vaults LIMIT 1').get();
    if (existing) {
      res.status(409).json({ detail: 'A vault already exists on this instance.' });
      return;
    }

    const { name, salt_b64, verifier_iv_b64, verifier_ciphertext_b64, kdf_iterations } =
      req.body ?? {};

    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (!cleanName || cleanName.length > 80) {
      res.status(400).json({ detail: 'Vault name must be between 1 and 80 characters.' });
      return;
    }

    if (typeof kdf_iterations !== 'number' || kdf_iterations < 600000 || kdf_iterations > 2000000) {
      res.status(400).json({ detail: 'kdf_iterations must be at least 600000.' });
      return;
    }

    try {
      decodeExactBase64(salt_b64, 16);
      decodeExactBase64(verifier_iv_b64, 12);
      decodeExactBase64(verifier_ciphertext_b64, undefined, 16);
    } catch (err) {
      res.status(400).json({
        detail: err instanceof Error ? err.message : 'Invalid cryptographic parameters.',
      });
      return;
    }

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();

    db.prepare(
      `INSERT INTO vaults (
        id, name, salt_b64, verifier_iv_b64, verifier_ciphertext_b64,
        kdf_iterations, kdf_algorithm, cipher_algorithm, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      cleanName,
      salt_b64,
      verifier_iv_b64,
      verifier_ciphertext_b64,
      kdf_iterations,
      'PBKDF2-SHA256',
      'AES-256-GCM',
      createdAt
    );

    res.status(201).json({
      id,
      name: cleanName,
      salt_b64,
      verifier_iv_b64,
      verifier_ciphertext_b64,
      kdf_iterations,
      kdf_algorithm: 'PBKDF2-SHA256',
      cipher_algorithm: 'AES-256-GCM',
      created_at: createdAt,
    });
  });

  app.post('/api/files/upload', (req, res) => {
    upload.single('file')(req, res, (multerErr) => {
      if (multerErr) {
        if (multerErr instanceof multer.MulterError && multerErr.code === 'LIMIT_FILE_SIZE') {
          res.status(413).json({ detail: 'Ciphertext exceeds 10 MB upload limit.' });
          return;
        }
        res.status(400).json({ detail: 'Invalid upload payload.' });
        return;
      }

const requestedVaultId = String(req.body?.vault_id || '').trim();

let safeVaultId: string;

try {
  safeVaultId = validateUuid(requestedVaultId);
} catch {
  res.status(400).json({ detail: 'A valid vault_id is required.' });
  return;
}

const vault = db
  .prepare('SELECT id FROM vaults WHERE id = ?')
  .get(safeVaultId) as { id: string } | undefined;

if (!vault) {
  res.status(404).json({ detail: 'Selected vault was not found.' });
  return;
}


      if (!req.file || !req.file.buffer) {
        res.status(400).json({ detail: 'Ciphertext file is required.' });
        return;
      }

      const ciphertext = req.file.buffer;
      if (ciphertext.length < 16) {
        res.status(400).json({
          detail: 'Ciphertext must include at least a 16-byte (128-bit) AES-GCM authentication tag.',
        });
        return;
      }

      const originalFilename = sanitizeDisplayFilename(req.body?.original_filename);
      const mimeTypeRaw = String(req.body?.mime_type || 'application/octet-stream').trim();
      const mimeType = (mimeTypeRaw || 'application/octet-stream').slice(0, 128);
      const originalSize = Number(req.body?.original_size);
      const ivB64 = String(req.body?.iv_b64 || '');
      const encryptionMode = String(req.body?.encryption_mode || 'MODE_A');

      if (encryptionMode !== 'MODE_A' && encryptionMode !== 'MODE_B') {
        res.status(400).json({ detail: 'Invalid encryption_mode.' });
        return;
      }

      if (!Number.isInteger(originalSize) || originalSize < 0 || originalSize > MAX_UPLOAD_BYTES) {
        res.status(400).json({ detail: 'Invalid original_size.' });
        return;
      }

      try {
        decodeExactBase64(ivB64, 12);
      } catch (err) {
        res.status(400).json({
          detail: err instanceof Error ? `Invalid IV: ${err.message}` : 'Invalid IV.',
        });
        return;
      }

      const fileId = crypto.randomUUID();
      const destPath = resolveSafeCiphertextPath(fileId);
      fs.writeFileSync(destPath, ciphertext);

      const createdAt = new Date().toISOString();
      db.prepare(
        `INSERT INTO encrypted_files (
          id, vault_id, original_filename, mime_type, original_size,
          encrypted_size, iv_b64, encryption_mode, storage_filename, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        fileId,
        safeVaultId,
        originalFilename,
        mimeType,           
        originalSize,
        ciphertext.length,
        ivB64,
        encryptionMode,
        path.basename(destPath),
        createdAt
      );

      res.status(201).json({
        id: fileId,
        original_filename: originalFilename,
        mime_type: mimeType,
        original_size: originalSize,
        encrypted_size: ciphertext.length,
        iv_b64: ivB64,
        encryption_mode: encryptionMode,
        created_at: createdAt,
      });
    });
  });

  app.get('/api/files', (_req, res) => {
    const files = db
      .prepare(
        `SELECT id, original_filename, mime_type, original_size, encrypted_size,
                iv_b64, encryption_mode, created_at
         FROM encrypted_files
         ORDER BY created_at DESC`
      )
      .all() as Array<{
      id: string;
      original_filename: string;
      mime_type: string;
      original_size: number;
      encrypted_size: number;
      iv_b64: string;
      encryption_mode: 'MODE_A' | 'MODE_B';
      created_at: string;
    }>;

    const totalEncryptedBytes = files.reduce((acc, f) => acc + f.encrypted_size, 0);
    const totalOriginalBytes = files.reduce((acc, f) => acc + f.original_size, 0);

    res.json({
      files,
      total_encrypted_bytes: totalEncryptedBytes,
      total_original_bytes: totalOriginalBytes,
      max_file_bytes: MAX_UPLOAD_BYTES,
      file_count: files.length,
    });
  });

  app.get('/api/files/:fileId/download', (req, res) => {
    let safeId: string;
    let filePath: string;
    try {
      safeId = validateUuid(req.params.fileId);
      filePath = resolveSafeCiphertextPath(safeId);
    } catch (err) {
      res.status(400).json({ detail: err instanceof Error ? err.message : 'Invalid file ID.' });
      return;
    }

    const row = db
      .prepare(
        `SELECT id, original_filename, mime_type, iv_b64
         FROM encrypted_files
         WHERE id = ?`
      )
      .get(safeId) as { id: string; original_filename: string; mime_type: string; iv_b64: string } | undefined;

    if (!row || !fs.existsSync(filePath)) {
      res.status(404).json({ detail: 'Encrypted file not found.' });
      return;
    }

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${safeId}.enc"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-File-IV', row.iv_b64);
    res.sendFile(filePath);
  });

  app.delete('/api/files/:fileId', (req, res) => {
    let safeId: string;
    let filePath: string;
    try {
      safeId = validateUuid(req.params.fileId);
      filePath = resolveSafeCiphertextPath(safeId);
    } catch (err) {
      res.status(400).json({ detail: err instanceof Error ? err.message : 'Invalid file ID.' });
      return;
    }

    const row = db.prepare('SELECT id FROM encrypted_files WHERE id = ?').get(safeId);
    if (!row) {
      res.status(404).json({ detail: 'Encrypted file not found.' });
      return;
    }

    db.prepare('DELETE FROM encrypted_files WHERE id = ?').run(safeId);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    res.json({ deleted: true, id: safeId });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('/{*path}', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SecureVault server listening on http://localhost:${PORT}`);
  });
}

startServer();
