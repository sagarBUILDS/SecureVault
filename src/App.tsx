
import { useCallback, useEffect, useRef, useState } from 'react';

import { ActivityLogPanel } from './components/ActivityLogPanel';
import { ArchitecturePanel } from './components/ArchitecturePanel';
import { EncryptedFilesTable } from './components/EncryptedFilesTable';
import { FileUploadPanel } from './components/FileUploadPanel';
import { HeaderBar } from './components/HeaderBar';
import { PasswordModal } from './components/PasswordModal';
import { VaultControlPanel } from './components/VaultControlPanel';

import {
  computePublicSaltFingerprint,
  createVaultCryptoPayload,
  decryptFileWithKey,
  deriveVaultKey,
  encryptFileWithKey,
  MAX_FILE_BYTES,
  verifyVaultKey,
} from './crypto/vaultCrypto';

import {
  createAdditionalVault,
  deleteEncryptedFile,
  downloadCiphertextFile,
  fetchEncryptedFiles,
  fetchVaults,
  uploadCiphertextFile,
} from './services/api';

import type {
  ActivityEntry,
  ActivityOutcome,
  EncryptedFileItem,
  FileListPayload,
  OperatingMode,
  VaultInfo,
} from './types/vault';

const INACTIVITY_TIMEOUT_SECONDS = 10 * 60;

const EMPTY_FILES_PAYLOAD: FileListPayload = {
  files: [],
  total_encrypted_bytes: 0,
  total_original_bytes: 0,
  max_file_bytes: MAX_FILE_BYTES,
  file_count: 0,
};

type PendingModalAction =
  | { kind: 'UNLOCK_MODE_B' }
  | { kind: 'MODE_A_ENCRYPT'; file: File }
  | { kind: 'MODE_A_DECRYPT'; item: EncryptedFileItem }
  | { kind: 'MODE_B_UNLOCK_AND_ENCRYPT'; file: File }
  | { kind: 'MODE_B_UNLOCK_AND_DECRYPT'; item: EncryptedFileItem };

function triggerBrowserDownload(blob: Blob, filename: string) {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = objectUrl;
  link.download = filename;

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export default function App() {
  // --------------------------------------------------
  // VAULT STATE
  // --------------------------------------------------

  const [vaults, setVaults] = useState<VaultInfo[]>([]);
  const [vault, setVault] = useState<VaultInfo | null>(null);
  const [saltFingerprint, setSaltFingerprint] = useState('');

  // Incremented whenever the active vault changes.
  // Prevents older requests from updating the new vault's UI.
  const vaultRequestRef = useRef(0);

  // --------------------------------------------------
  // ENCRYPTED FILE STATE
  // --------------------------------------------------

  const [filesPayload, setFilesPayload] =
    useState<FileListPayload>(EMPTY_FILES_PAYLOAD);

  // --------------------------------------------------
  // OPERATING MODE AND UNLOCK STATE
  // --------------------------------------------------

  const [mode, setMode] = useState<OperatingMode>('MODE_A');

  const unlockedKeyRef = useRef<CryptoKey | null>(null);

  const [isUnlocked, setIsUnlocked] = useState(false);

  const lastActivityRef = useRef<number>(Date.now());

  const [remainingLockSeconds, setRemainingLockSeconds] =
    useState(INACTIVITY_TIMEOUT_SECONDS);

  // --------------------------------------------------
  // ACTIVITY LOG
  // --------------------------------------------------

  const [activityLog, setActivityLog] = useState<ActivityEntry[]>([]);

  const appendActivity = useCallback(
    (
      action: string,
      detail: string,
      outcome: ActivityOutcome = 'info'
    ) => {
      setActivityLog((previous) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          timestamp: new Date().toISOString(),
          action,
          detail,
          outcome,
        },
        ...previous.slice(0, 49),
      ]);
    },
    []
  );

  // --------------------------------------------------
  // APPLICATION STATUS
  // --------------------------------------------------

  const [isBootLoading, setIsBootLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);

  const [isCreatingVault, setIsCreatingVault] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [isEncrypting, setIsEncrypting] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [activeFileId, setActiveFileId] = useState<string | null>(null);
  const [decryptError, setDecryptError] = useState<string | null>(null);

  // --------------------------------------------------
  // PASSWORD MODAL
  // --------------------------------------------------

  const [modalAction, setModalAction] =
    useState<PendingModalAction | null>(null);

  const [modalProcessing, setModalProcessing] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // --------------------------------------------------
  // LOCK VAULT
  // --------------------------------------------------

  const lockVault = useCallback(
    (reason = 'Vault locked. In-memory CryptoKey reference discarded.') => {
      if (unlockedKeyRef.current !== null || isUnlocked) {
        unlockedKeyRef.current = null;
        setIsUnlocked(false);
        setRemainingLockSeconds(INACTIVITY_TIMEOUT_SECONDS);

        appendActivity('Vault locked', reason, 'info');
      }
    },
    [appendActivity, isUnlocked]
  );

  // --------------------------------------------------
  // REFRESH FILES FOR THE CURRENT VAULT
  // --------------------------------------------------

  const refreshFiles = useCallback(
    async (vaultId: string) => {
      const requestId = vaultRequestRef.current;

      const payload = await fetchEncryptedFiles(vaultId);

      // Ignore stale results if the active vault changed.
      if (
        requestId !== vaultRequestRef.current ||
        vault?.id !== vaultId
      ) {
        return payload;
      }

      setFilesPayload(payload);

      return payload;
    },
    [vault?.id]
  );

  // --------------------------------------------------
  // ACTIVATE OR SWITCH VAULT
  // --------------------------------------------------

  const activateVault = useCallback(
    async (nextVault: VaultInfo) => {
      const requestId = ++vaultRequestRef.current;

      // Discard the previous vault's in-memory key.
      unlockedKeyRef.current = null;

      setIsUnlocked(false);
      setRemainingLockSeconds(INACTIVITY_TIMEOUT_SECONDS);

      // Close any pending password prompt.
      setModalAction(null);
      setModalError(null);

      // Clear previous vault information immediately.
      setFilesPayload(EMPTY_FILES_PAYLOAD);
      setSaltFingerprint('');
      setUploadError(null);
      setDecryptError(null);
      setActiveFileId(null);
      setBootError(null);

      // Select the new vault.
      setVault(nextVault);

      try {
        const fingerprint = await computePublicSaltFingerprint(
          nextVault.salt_b64
        );

        if (requestId !== vaultRequestRef.current) return;

        setSaltFingerprint(fingerprint);

        const files = await fetchEncryptedFiles(nextVault.id);

        if (requestId !== vaultRequestRef.current) return;

        setFilesPayload(files);

        appendActivity(
          'Vault selected',
          `${nextVault.name} · ${files.file_count} encrypted file(s) loaded.`,
          'success'
        );
      } catch (err) {
        if (requestId !== vaultRequestRef.current) return;

        const message =
          err instanceof Error
            ? err.message
            : 'Unable to load selected vault.';

        setBootError(message);

        appendActivity(
          'Vault loading failed',
          message,
          'error'
        );
      }
    },
    [appendActivity]
  );

  // --------------------------------------------------
  // SELECT VAULT
  // --------------------------------------------------

  const handleSelectVault = async (vaultId: string) => {
    if (vault?.id === vaultId) return;

    // Prevent switching during active operations.
    if (
      isCreatingVault ||
      isEncrypting ||
      activeFileId !== null ||
      modalProcessing
    ) {
      appendActivity(
        'Vault switch blocked',
        'Finish the current operation before switching vaults.',
        'warning'
      );

      return;
    }

    const selectedVault = vaults.find(
      (item) => item.id === vaultId
    );

    if (!selectedVault) {
      setBootError('Selected vault could not be found.');
      return;
    }

    await activateVault(selectedVault);
  };

  // --------------------------------------------------
  // INITIAL BOOTSTRAP
  // --------------------------------------------------

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      setIsBootLoading(true);
      setBootError(null);

      try {
        const availableVaults = await fetchVaults();

        if (cancelled) return;

        // Keep the oldest vault as the default.
        // This preserves the original vault selection.
        const orderedVaults = [...availableVaults].sort(
          (a, b) =>
            new Date(a.created_at).getTime() -
            new Date(b.created_at).getTime()
        );

        setVaults(orderedVaults);

        if (orderedVaults.length > 0) {
          const initialVault = orderedVaults[0];

          setVault(initialVault);

          const fingerprint = await computePublicSaltFingerprint(
            initialVault.salt_b64
          );

          if (cancelled) return;

          setSaltFingerprint(fingerprint);

          const files = await fetchEncryptedFiles(initialVault.id);

          if (cancelled) return;

          setFilesPayload(files);

          setActivityLog([
            {
              id: 'init-vault',
              timestamp: initialVault.created_at,
              action: 'Vault loaded',
              detail: `${initialVault.name} · ${files.file_count} encrypted file(s) loaded.`,
              outcome: 'success',
            },
          ]);
        } else {
          setVault(null);
          setFilesPayload(EMPTY_FILES_PAYLOAD);
        }
      } catch (err) {
        if (!cancelled) {
          setBootError(
            err instanceof Error
              ? err.message
              : 'Unable to reach SecureVault backend API.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsBootLoading(false);
        }
      }
    }

    bootstrap();

    return () => {
      cancelled = true;
    };
  }, []);

  // --------------------------------------------------
  // MODE B AUTO-LOCK WATCHDOG
  // --------------------------------------------------

  useEffect(() => {
    if (mode !== 'MODE_B' || !isUnlocked) {
      return undefined;
    }

    const markActive = () => {
      lastActivityRef.current = Date.now();

      setRemainingLockSeconds(INACTIVITY_TIMEOUT_SECONDS);
    };

    markActive();

    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'mousemove',
      'scroll',
    ];

    events.forEach((event) =>
      window.addEventListener(event, markActive, {
        passive: true,
      })
    );

    const timer = window.setInterval(() => {
      const elapsed = Math.floor(
        (Date.now() - lastActivityRef.current) / 1000
      );

      const remaining = Math.max(
        0,
        INACTIVITY_TIMEOUT_SECONDS - elapsed
      );

      setRemainingLockSeconds(remaining);

      if (remaining === 0) {
        lockVault(
          'Auto-locked after 10 minutes of inactivity. Key discarded.'
        );
      }
    }, 1000);

    return () => {
      events.forEach((event) =>
        window.removeEventListener(event, markActive)
      );

      window.clearInterval(timer);
    };
  }, [mode, isUnlocked, lockVault]);

  // --------------------------------------------------
  // CREATE AN ADDITIONAL VAULT
  // --------------------------------------------------

  const handleCreateVault = async (
    vaultName: string,
    masterPassword: string
  ) => {
    setIsCreatingVault(true);
    setCreateError(null);
    setBootError(null);

    try {
      // Generate an independent salt and password verifier.
      const cryptoPayload = await createVaultCryptoPayload(
        masterPassword
      );

      const created = await createAdditionalVault({
        name: vaultName,
        salt_b64: cryptoPayload.salt_b64,
        verifier_iv_b64: cryptoPayload.verifier_iv_b64,
        verifier_ciphertext_b64:
          cryptoPayload.verifier_ciphertext_b64,
        kdf_iterations: cryptoPayload.kdf_iterations,
      });

      // Add the new vault to the selector.
      setVaults((previous) => [...previous, created]);

      appendActivity(
        'Vault created',
        `${created.name} initialized with an independent salt and password verifier.`,
        'success'
      );

      // Make the newly created vault active.
      // It starts locked.
      await activateVault(created);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to create vault.';

      setCreateError(message);

      appendActivity(
        'Vault creation failed',
        message,
        'error'
      );
    } finally {
      setIsCreatingVault(false);
    }
  };

  // --------------------------------------------------
  // CHANGE OPERATING MODE
  // --------------------------------------------------

  const handleChangeMode = (nextMode: OperatingMode) => {
    if (nextMode === mode) return;

    // Discard the retained key when changing modes.
    if (mode === 'MODE_B') {
      unlockedKeyRef.current = null;

      setIsUnlocked(false);

      setRemainingLockSeconds(INACTIVITY_TIMEOUT_SECONDS);
    }

    setMode(nextMode);

    appendActivity(
      'Operating mode changed',
      nextMode === 'MODE_A'
        ? 'Mode A active: password prompted before every operation.'
        : 'Mode B active: unlock once to retain the non-extractable CryptoKey for up to 10 minutes.',
      'info'
    );
  };

  // --------------------------------------------------
  // ENCRYPT AND UPLOAD
  // --------------------------------------------------

  const executeEncryptAndUpload = async (
    file: File,
    key: CryptoKey,
    usedMode: OperatingMode,
    targetVaultId: string
  ) => {
    setIsEncrypting(true);
    setUploadError(null);

    try {
      // Encryption happens locally in the browser.
      const encrypted = await encryptFileWithKey(file, key);

      // Only ciphertext is uploaded.
      const stored = await uploadCiphertextFile({
        vaultId: targetVaultId,
        ciphertextBlob: encrypted.ciphertextBlob,
        original_filename: file.name,
        mime_type: file.type || 'application/octet-stream',
        original_size: encrypted.original_size,
        iv_b64: encrypted.iv_b64,
        encryption_mode: usedMode,
      });

      // Refresh only if this vault is still selected.
      if (vault?.id === targetVaultId) {
        await refreshFiles(targetVaultId);
      }

      appendActivity(
        'Encrypted & uploaded',
        `${stored.original_filename} encrypted locally (${usedMode === 'MODE_A' ? 'Mode A' : 'Mode B'}) and stored in vault ${targetVaultId}.`,
        'success'
      );
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Encryption or upload failed.';

      setUploadError(message);

      appendActivity(
        'Upload failed',
        message,
        'error'
      );

      throw err;
    } finally {
      setIsEncrypting(false);
    }
  };

  // --------------------------------------------------
  // DOWNLOAD AND DECRYPT
  // --------------------------------------------------

  const executeDownloadAndDecrypt = async (
    item: EncryptedFileItem,
    key: CryptoKey,
    targetVaultId: string
  ) => {
    setActiveFileId(item.id);
    setDecryptError(null);

    try {
      // Download ciphertext from the selected vault.
      const ciphertextBuffer = await downloadCiphertextFile(
        item.id,
        targetVaultId
      );

      // Decryption and authentication happen locally.
      const plaintextBlob = await decryptFileWithKey(
        ciphertextBuffer,
        item.iv_b64,
        key,
        item.mime_type
      );

      triggerBrowserDownload(
        plaintextBlob,
        item.original_filename
      );

      appendActivity(
        'Downloaded & decrypted',
        `${item.original_filename} authenticated and decrypted locally in the browser.`,
        'success'
      );
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Decryption failed.';

      setDecryptError(message);

      appendActivity(
        'Decryption authentication failed',
        `${item.original_filename}: ${message}`,
        'error'
      );

      throw err;
    } finally {
      setActiveFileId(null);
    }
  };

  // --------------------------------------------------
  // REQUEST ENCRYPTION
  // --------------------------------------------------

  const handleRequestEncryptAndUpload = async (file: File) => {
    setUploadError(null);

    if (!vault) return;

    const targetVaultId = vault.id;

    if (
      mode === 'MODE_B' &&
      isUnlocked &&
      unlockedKeyRef.current
    ) {
      lastActivityRef.current = Date.now();

      await executeEncryptAndUpload(
        file,
        unlockedKeyRef.current,
        'MODE_B',
        targetVaultId
      );

      return;
    }

    setModalError(null);

    setModalAction(
      mode === 'MODE_A'
        ? { kind: 'MODE_A_ENCRYPT', file }
        : { kind: 'MODE_B_UNLOCK_AND_ENCRYPT', file }
    );
  };

  // --------------------------------------------------
  // REQUEST DECRYPTION
  // --------------------------------------------------

  const handleRequestDownloadAndDecrypt = async (
    item: EncryptedFileItem
  ) => {
    setDecryptError(null);

    if (!vault) return;

    const targetVaultId = vault.id;

    if (
      mode === 'MODE_B' &&
      isUnlocked &&
      unlockedKeyRef.current
    ) {
      lastActivityRef.current = Date.now();

      await executeDownloadAndDecrypt(
        item,
        unlockedKeyRef.current,
        targetVaultId
      );

      return;
    }

    setModalError(null);

    setModalAction(
      mode === 'MODE_A'
        ? { kind: 'MODE_A_DECRYPT', item }
        : { kind: 'MODE_B_UNLOCK_AND_DECRYPT', item }
    );
  };

  // --------------------------------------------------
  // DELETE ENCRYPTED FILE
  // --------------------------------------------------

  const handleDeleteFile = async (item: EncryptedFileItem) => {
    if (!vault) return;

    const targetVaultId = vault.id;

    setActiveFileId(item.id);
    setDecryptError(null);

    try {
      await deleteEncryptedFile(item.id, targetVaultId);

      if (vault?.id === targetVaultId) {
        await refreshFiles(targetVaultId);
      }

      appendActivity(
        'Encrypted file deleted',
        `${item.original_filename} removed from vault ${targetVaultId}.`,
        'warning'
      );
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Delete failed.';

      setDecryptError(message);

      appendActivity(
        'Delete failed',
        message,
        'error'
      );
    } finally {
      setActiveFileId(null);
    }
  };

  // --------------------------------------------------
  // PASSWORD VERIFICATION AND MODAL ACTIONS
  // --------------------------------------------------

  const handleModalConfirm = async (masterPassword: string) => {
    if (!vault || !modalAction) return;

    // Capture the selected vault and action before async work.
    const targetVault = vault;
    const action = modalAction;

    setModalProcessing(true);
    setModalError(null);

    try {
      const derivedKey = await deriveVaultKey(
        masterPassword,
        targetVault.salt_b64,
        targetVault.kdf_iterations
      );

      const valid = await verifyVaultKey(
        derivedKey,
        targetVault.verifier_iv_b64,
        targetVault.verifier_ciphertext_b64
      );

      if (!valid) {
        appendActivity(
          'Master password rejected',
          'PBKDF2 key verification failed against the selected vault verifier.',
          'error'
        );

        setModalError(
          'Incorrect master password. Key derivation verification failed.'
        );

        return;
      }

      // MODE B: Unlock only.
      if (action.kind === 'UNLOCK_MODE_B') {
        unlockedKeyRef.current = derivedKey;

        lastActivityRef.current = Date.now();

        setRemainingLockSeconds(INACTIVITY_TIMEOUT_SECONDS);
        setIsUnlocked(true);

        appendActivity(
          'Vault unlocked (Mode B)',
          'Non-extractable 256-bit CryptoKey loaded in memory. Auto-lock set to 10 minutes.',
          'success'
        );

        setModalAction(null);

        return;
      }

      // MODE B: Unlock and encrypt.
      if (action.kind === 'MODE_B_UNLOCK_AND_ENCRYPT') {
        unlockedKeyRef.current = derivedKey;

        lastActivityRef.current = Date.now();

        setRemainingLockSeconds(INACTIVITY_TIMEOUT_SECONDS);
        setIsUnlocked(true);

        appendActivity(
          'Vault unlocked (Mode B)',
          'Non-extractable 256-bit CryptoKey loaded in memory.',
          'success'
        );

        setModalAction(null);

        await executeEncryptAndUpload(
          action.file,
          derivedKey,
          'MODE_B',
          targetVault.id
        );

        return;
      }

      // MODE B: Unlock and decrypt.
      if (action.kind === 'MODE_B_UNLOCK_AND_DECRYPT') {
        unlockedKeyRef.current = derivedKey;

        lastActivityRef.current = Date.now();

        setRemainingLockSeconds(INACTIVITY_TIMEOUT_SECONDS);
        setIsUnlocked(true);

        appendActivity(
          'Vault unlocked (Mode B)',
          'Non-extractable 256-bit CryptoKey loaded in memory.',
          'success'
        );

        setModalAction(null);

        await executeDownloadAndDecrypt(
          action.item,
          derivedKey,
          targetVault.id
        );

        return;
      }

      // MODE A: Encrypt with a one-time key.
      if (action.kind === 'MODE_A_ENCRYPT') {
        setModalAction(null);

        await executeEncryptAndUpload(
          action.file,
          derivedKey,
          'MODE_A',
          targetVault.id
        );

        return;
      }

      // MODE A: Decrypt with a one-time key.
      if (action.kind === 'MODE_A_DECRYPT') {
        setModalAction(null);

        await executeDownloadAndDecrypt(
          action.item,
          derivedKey,
          targetVault.id
        );
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Cryptographic operation failed.';

      setModalError(message);
    } finally {
      setModalProcessing(false);
    }
  };

  // --------------------------------------------------
  // HEADER ACTION
  // --------------------------------------------------

  const handleHeaderPrimaryAction = () => {
    if (!vault) {
      document.getElementById('vault-name')?.focus();
      return;
    }

    if (mode === 'MODE_B') {
      if (isUnlocked) {
        lockVault();
      } else {
        setModalError(null);
        setModalAction({ kind: 'UNLOCK_MODE_B' });
      }

      return;
    }

    document
      .getElementById('upload')
      ?.scrollIntoView({ behavior: 'smooth' });
  };

  // --------------------------------------------------
  // MODAL TEXT
  // --------------------------------------------------

  let modalTitle = 'Enter Master Password';
  let modalDescription = 'Derive your 256-bit key locally to continue.';
  let modalConfirmLabel = 'Continue';

  if (modalAction?.kind === 'UNLOCK_MODE_B') {
    modalTitle = 'Unlock Vault (Mode B)';

    modalDescription =
      'Derives a non-extractable CryptoKey in memory for multiple operations until locked or 10 minutes of inactivity.';

    modalConfirmLabel = 'Unlock Vault';
  } else if (modalAction?.kind === 'MODE_A_ENCRYPT') {
    modalTitle = 'Encrypt & Upload File';

    modalDescription =
      `Derive a one-time key to encrypt "${modalAction.file.name}" with AES-256-GCM before upload.`;

    modalConfirmLabel = 'Encrypt & Upload';
  } else if (modalAction?.kind === 'MODE_A_DECRYPT') {
    modalTitle = 'Decrypt Downloaded File';

    modalDescription =
      `Derive a one-time key to authenticate and decrypt "${modalAction.item.original_filename}".`;

    modalConfirmLabel = 'Decrypt File';
  } else if (modalAction?.kind === 'MODE_B_UNLOCK_AND_ENCRYPT') {
    modalTitle = 'Unlock Vault & Encrypt File';

    modalDescription =
      `Unlock Mode B in memory and encrypt "${modalAction.file.name}" locally before uploading ciphertext.`;

    modalConfirmLabel = 'Unlock & Encrypt';
  } else if (modalAction?.kind === 'MODE_B_UNLOCK_AND_DECRYPT') {
    modalTitle = 'Unlock Vault & Decrypt File';

    modalDescription =
      `Unlock Mode B in memory and decrypt "${modalAction.item.original_filename}" locally.`;

    modalConfirmLabel = 'Unlock & Decrypt';
  }

 // --------------------------------------------------
// UI
// --------------------------------------------------

console.log('SECUREVAULT DEBUG:', {
  activeVault: vault,
  vaultExists: Boolean(vault),
  availableVaults: vaults,
  isBootLoading,
});

return (
    <div className="min-h-screen bg-[#060B18] text-slate-100">
      <HeaderBar
        vaultExists={Boolean(vault)}
        mode={mode}
        isUnlocked={isUnlocked}
        onPrimaryAction={handleHeaderPrimaryAction}
      />

      <main className="mx-auto max-w-[1280px] space-y-6 px-6 py-8">
        {bootError && (
          <div
            role="alert"
            className="rounded-xl border border-red-500/40 bg-red-950/40 p-4 text-sm text-red-200"
          >
            Backend connection error: {bootError}
          </div>
        )}

        {isBootLoading ? (
          <div className="h-56 animate-pulse rounded-xl border border-slate-800 bg-[#0D1526]" />
        ) : (
          <VaultControlPanel
            vault={vault}
            vaults={vaults}
            onSelectVault={handleSelectVault}
            saltFingerprint={saltFingerprint}
            mode={mode}
            isUnlocked={isUnlocked}
            remainingLockSeconds={remainingLockSeconds}
            totalEncryptedBytes={filesPayload.total_encrypted_bytes}
            totalOriginalBytes={filesPayload.total_original_bytes}
            fileCount={filesPayload.file_count}
            maxFileBytes={filesPayload.max_file_bytes}
            isCreatingVault={isCreatingVault}
            createError={createError}
            onCreateVault={handleCreateVault}
            onChangeMode={handleChangeMode}
            onRequestUnlock={() => {
              setModalError(null);
              setModalAction({ kind: 'UNLOCK_MODE_B' });
            }}
            onLockVault={() => lockVault()}
          />
        )}

        <FileUploadPanel
          vaultExists={Boolean(vault)}
          mode={mode}
          isUnlocked={isUnlocked}
          isEncrypting={isEncrypting}
          uploadError={uploadError}
          onEncryptAndUpload={handleRequestEncryptAndUpload}
        />

        <EncryptedFilesTable
          files={filesPayload.files}
          isLoading={isBootLoading}
          activeFileId={activeFileId}
          decryptError={decryptError}
          onDownloadAndDecrypt={handleRequestDownloadAndDecrypt}
          onDeleteFile={handleDeleteFile}
        />

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <ActivityLogPanel entries={activityLog} />
          </div>

          <div className="lg:col-span-6">
            <ArchitecturePanel />
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-800/80 py-6 text-center text-xs text-slate-500">
        SecureVault · Client-Side AES-256-GCM &amp; PBKDF2-SHA256 Zero-Knowledge Storage MVP
      </footer>

      <PasswordModal
        isOpen={Boolean(modalAction)}
        title={modalTitle}
        description={modalDescription}
        confirmLabel={modalConfirmLabel}
        isProcessing={modalProcessing}
        errorMessage={modalError}
        onConfirm={handleModalConfirm}
        onCancel={() => {
          if (!modalProcessing) {
            setModalAction(null);
            setModalError(null);
          }
        }}
      />
    </div>
  );
}
