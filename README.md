# SecureVault

**Your files. Your keys. Your privacy.**

SecureVault is an educational zero-knowledge MVP web application that encrypts files inside the browser using the Web Crypto API (`AES-256-GCM` + `PBKDF2-SHA256`) before uploading ciphertext to a FastAPI + SQLite backend.

> **Security Scope Notice:** SecureVault is a beginner-friendly MVP built using standard browser Web Crypto APIs. It has not undergone an independent third-party security audit and should not be marketed as production-certified security software.

---

## Features

- Browser-side file encryption using AES-256-GCM.
- Password-based key derivation using PBKDF2-SHA256.
- Multiple independent vaults.
- Two operating modes: Mode A and Mode B.
- Automatic vault locking after 10 minutes of inactivity in Mode B.
- Encrypted file storage through a FastAPI backend.
- SQLite-based vault and file metadata management.
- File download and browser-side decryption.
- Authentication failure detection for tampered ciphertext.
- Maximum file upload size of 10 MB.

---

## Project Structure

```text
securevault/
├── backend/
│   ├── main.py                  # FastAPI endpoints and CORS
│   ├── database.py              # SQLite schema and database connections
│   ├── models.py                # Pydantic validation models
│   ├── storage.py               # UUID-based encrypted file storage
│   ├── requirements.txt         # Python dependencies
│   └── test_api.py              # Backend API tests
├── src/
│   ├── components/
│   │   ├── ActivityLogPanel.tsx
│   │   ├── ArchitecturePanel.tsx
│   │   ├── EncryptedFilesTable.tsx
│   │   ├── FileUploadPanel.tsx
│   │   ├── HeaderBar.tsx
│   │   ├── PasswordModal.tsx
│   │   └── VaultControlPanel.tsx
│   ├── crypto/
│   │   └── vaultCrypto.ts       # Web Crypto encryption and key derivation
│   ├── services/
│   │   └── api.ts               # FastAPI REST client
│   ├── types/
│   │   └── vault.ts             # TypeScript interfaces
│   ├── App.tsx                  # Dashboard and vault lifecycle
│   ├── index.css                # Application styling
│   └── main.tsx                 # React entry point
├── server.ts                    # Express/Vite development server
├── index.html                   # HTML application shell
├── package.json                 # Frontend dependencies and scripts
├── vite.config.ts               # Vite configuration
├── .gitignore                   # Excluded local and sensitive files
└── README.md
```

---

## Cryptographic Specification

### 1. Key Derivation

- Algorithm: PBKDF2
- Hash function: SHA-256
- Iterations: 600,000
- Salt: Random 16-byte vault salt
- Derived key length: 256 bits

### 2. File Encryption

- Algorithm: AES-256-GCM
- Initialization vector: Fresh random 12-byte IV per file
- Authentication tag: 128 bits
- Derived CryptoKey: Non-extractable

### 3. Operating Modes

**Mode A — Password Every Time**

- Requests the master password before each encryption or decryption operation.
- Derives the encryption key when required.
- Uses the key for that operation and releases the reference afterward.

**Mode B — Unlock Once**

- Requests the master password once to unlock the vault.
- Keeps the non-extractable CryptoKey in JavaScript memory.
- Supports multiple encryption and decryption operations.
- Provides a manual Lock Vault control.
- Automatically locks after 10 minutes of inactivity.

Both modes use the same vault salt, iteration count, and AES-256-GCM ciphertext format. Files encrypted in either mode can be decrypted in the other mode using the correct password.

---

## Visible Metadata Disclosure

SecureVault encrypts file contents in the browser before uploading them. However, not all information is encrypted.

### Information that is never sent to the backend

- Master password.
- Derived 256-bit CryptoKey.
- Plaintext file contents.

### Information stored by the backend

**Vault metadata:**
- Vault name.
- Random 16-byte salt (`salt_b64`).
- Verifier IV (`verifier_iv_b64`).
- Verifier ciphertext (`verifier_ciphertext_b64`).
- PBKDF2 iteration count.

**File metadata:**
- File UUID.
- Original filename.
- MIME type.
- Original file size.
- Encrypted file size.
- Encryption IV.
- Encryption mode.
- Creation timestamp.

**Encrypted file contents:**

Raw ciphertext is stored on disk in the `encrypted-storage/` directory using UUID-based filenames.

---

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript |
| Build Tool | Vite |
| Styling | Tailwind CSS |
| Cryptography | Browser Web Crypto API |
| Encryption | AES-256-GCM |
| Key Derivation | PBKDF2-SHA256 |
| Backend | Python, FastAPI |
| Database | SQLite |
| Validation | Pydantic |
| Testing | Pytest |

---

## Installation and Startup

These instructions are for Windows using PowerShell.

### Prerequisites

Install the following:

- Node.js and npm.
- Python 3.10 or newer.
- Git (optional, for cloning the repository).

### Step 1 — Clone the repository

```powershell
git clone YOUR_REPOSITORY_URL
cd SecureVault
```

If you downloaded the project ZIP instead, extract it and open PowerShell in the extracted project directory.

### Step 2 — Set up the Python backend

Open a PowerShell terminal in the project root:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Start the FastAPI backend:

```powershell
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

Verify that the backend is running by opening:

```text
http://127.0.0.1:8000/api/health
```

You can also access the interactive API documentation at:

```text
http://127.0.0.1:8000/docs
```

### Step 3 — Set up the frontend

Open a second PowerShell terminal in the project root:

```powershell
npm install
```

Start the frontend:

```powershell
npx vite --host 127.0.0.1 --port 5173
```

Open the application:

```text
http://127.0.0.1:5173
```

The frontend communicates directly with the FastAPI backend at:

```text
http://127.0.0.1:8000
```

Both the frontend and backend must be running for the application to work.

### Alternative development command

The project also includes:

```powershell
npm run dev
```

This starts the Express/Vite development server through `server.ts` on port 3000. The FastAPI backend must still be started separately on port 8000. The frontend sends API requests directly to FastAPI.

---

## Functional Verification Checklist

Use this checklist to verify the main application workflows.

1. **Create a vault:** Enter a vault name and master password of at least 8 characters.
2. **Select a vault:** Open an existing vault and unlock it using the correct password.
3. **Encrypt and upload:** Select a file of 10 MB or less and click Encrypt & Upload.
4. **Verify ciphertext storage:** Inspect the encrypted storage directory to confirm that the stored file contains ciphertext rather than plaintext.
5. **Download and decrypt:** Download an encrypted file and decrypt it in the browser.
6. **Wrong password:** Confirm that an incorrect password fails verification.
7. **Tamper detection:** Modify a ciphertext byte and confirm that AES-GCM authentication fails during decryption.
8. **Vault isolation:** Confirm that files belonging to one vault are not displayed in another vault.
9. **Cross-mode compatibility:** Encrypt in Mode A and decrypt in Mode B, then test the reverse.
10. **Persistence:** Restart the application and verify that previously created vaults and encrypted files remain available.

### Run Backend Tests

From the project root:

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
pytest -v
```

---

## Troubleshooting

### PowerShell blocks Activate.ps1

If PowerShell blocks virtual environment activation because of the execution policy, run:

```powershell
Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
```

Then activate the environment again:

```powershell
.\.venv\Scripts\Activate.ps1
```

### crypto.subtle is undefined

The Web Crypto API requires a secure context.

Use:

- `http://localhost`
- `http://127.0.0.1`
- An HTTPS deployment.

Avoid accessing the application over plain HTTP using a LAN IP address.

### Upload rejected with 413

SecureVault currently supports files up to 10 MB (10,485,760 bytes). Files exceeding this limit are rejected.

### CORS errors

Make sure the frontend is running on one of the configured allowed origins:

- `http://localhost:5173`
- `http://127.0.0.1:5173`
- `http://localhost:3000`
- `http://127.0.0.1:3000`

Also verify that the FastAPI backend is running on port 8000.

---

## Data Safety

SecureVault stores vault information in SQLite and encrypted file contents in local storage directories.

**Important:** Do not delete `securevault.db`, `backend/securevault.db`, or any `encrypted-storage/` directory unless you have verified backups and intentionally want to remove that data.

The Git repository excludes local databases, encrypted files, backups, virtual environments, and environment secrets.

Never commit real passwords, API keys, private keys, or personal encrypted data to a public repository.

---

## Security Limitations

SecureVault is an educational MVP, not a formally audited security product.

- Browser compromise, malicious extensions, or cross-site scripting may expose information while a vault is unlocked.
- A non-extractable CryptoKey does not protect against a compromised browser runtime.
- JavaScript cannot guarantee secure physical memory zeroization.
- File metadata such as filenames, MIME types, and file sizes is visible to the backend.
- There is no password recovery mechanism. Losing the master password may permanently prevent file decryption.

Use verified backups and do not rely on this MVP as the sole storage location for important files.

---

## Project Goal

SecureVault demonstrates how browser-side cryptography can reduce the amount of sensitive information exposed to a backend server.

**Your files. Your keys. Your privacy.**