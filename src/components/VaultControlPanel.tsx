
import { useState } from 'react';
import {
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  Unlock,
} from 'lucide-react';

import { formatBytes } from '../crypto/vaultCrypto';
import type { OperatingMode, VaultInfo } from '../types/vault';

interface VaultControlPanelProps {
  vault: VaultInfo | null;
  vaults: VaultInfo[];
  saltFingerprint: string;
  mode: OperatingMode;
  isUnlocked: boolean;
  remainingLockSeconds: number;
  totalEncryptedBytes: number;
  totalOriginalBytes: number;
  fileCount: number;
  maxFileBytes: number;
  isCreatingVault: boolean;
  createError: string | null;
  onCreateVault: (vaultName: string, masterPassword: string) => Promise<void>;
  onSelectVault: (vaultId: string) => void;
  onChangeMode: (nextMode: OperatingMode) => void;
  onRequestUnlock: () => void;
  onLockVault: () => void;
}

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;

  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function VaultControlPanel({
  vault,
  vaults,
  saltFingerprint,
  mode,
  isUnlocked,
  remainingLockSeconds,
  totalEncryptedBytes,
  totalOriginalBytes,
  fileCount,
  maxFileBytes,
  isCreatingVault,
  createError,
  onCreateVault,
  onSelectVault,
  onChangeMode,
  onRequestUnlock,
  onLockVault,
}: VaultControlPanelProps) {
  const [vaultName, setVaultName] = useState('Personal Vault');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  const resetCreateForm = () => {
    setPassword('');
    setConfirmPassword('');
    setValidationError(null);
    setShowPassword(false);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    const trimmedName = vaultName.trim();

    if (!trimmedName) {
      setValidationError('Enter a vault name.');
      return;
    }

    if (trimmedName.length > 80) {
      setValidationError('Vault name cannot exceed 80 characters.');
      return;
    }

    if (password.length < 8) {
      setValidationError('Use a master password of at least 8 characters.');
      return;
    }

    if (password !== confirmPassword) {
      setValidationError('Passwords do not match.');
      return;
    }

    try {
      await onCreateVault(trimmedName, password);
      resetCreateForm();
      setVaultName('Personal Vault');
      setShowCreateForm(false);
    } catch {
      // The parent component displays the creation error.
    }
  };

  const overheadBytes = Math.max(
    0,
    totalEncryptedBytes - totalOriginalBytes
  );

  // --------------------------------------------------
  // CREATE VAULT VIEW
  // --------------------------------------------------

  if (!vault || showCreateForm) {
    return (
      <section
        id="overview"
        className="rounded-xl border border-slate-800 bg-[#0D1526] p-6 sm:p-8"
      >
        <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-6 space-y-4">
            <p className="text-sm font-medium text-blue-400">
              Client-Side Encrypted Vault
            </p>

            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
              Your files. Your keys. Your privacy.
            </h1>

            <p className="text-base text-slate-300 leading-relaxed max-w-xl">
              SecureVault derives a 256-bit AES-GCM key locally in your
              browser using PBKDF2-SHA256 with 600,000 iterations and
              a random 16-byte vault salt. Plaintext files and passwords
              never leave your device.
            </p>

            <div className="pt-2 border-t border-slate-800/80 text-xs text-slate-400 flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span>AES-256-GCM</span>
              <span aria-hidden="true">·</span>
              <span>PBKDF2-SHA256 (600,000 iterations)</span>
              <span aria-hidden="true">·</span>
              <span>12-byte random IV per file</span>
              <span aria-hidden="true">·</span>
              <span>128-bit auth tag</span>
            </div>
          </div>

          <form
            onSubmit={handleCreateSubmit}
            className="lg:col-span-6 space-y-4 rounded-xl border border-slate-800/90 bg-[#060B18] p-6"
          >
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                {vault ? 'Create Another Vault' : 'Create Your First Vault'}
              </h2>

              <p className="mt-1 text-sm text-slate-400">
                Each vault has its own salt, password verifier, and
                independent encryption key. There is no password
                recovery if lost.
              </p>

              {vault && (
                <button
                  type="button"
                  onClick={() => {
                    resetCreateForm();
                    setShowCreateForm(false);
                  }}
                  disabled={isCreatingVault}
                  className="mt-3 rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-50"
                >
                  Cancel
                </button>
              )}
            </div>

            <div>
              <label
                htmlFor="vault-name"
                className="block text-sm font-medium text-slate-200"
              >
                Vault Name
              </label>

              <input
                id="vault-name"
                type="text"
                value={vaultName}
                onChange={(e) => setVaultName(e.target.value)}
                maxLength={80}
                required
                disabled={isCreatingVault}
                placeholder="For example, Personal Vault"
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#0D1526] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>

            <div>
              <label
                htmlFor="create-master-password"
                className="block text-sm font-medium text-slate-200"
              >
                Master Password
              </label>

              <div className="relative mt-1.5">
                <input
                  id="create-master-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                  disabled={isCreatingVault}
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-lg border border-slate-700 bg-[#0D1526] px-3.5 py-2.5 pr-11 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />

                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={
                    showPassword ? 'Hide password' : 'Show password'
                  }
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-200"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="confirm-master-password"
                className="block text-sm font-medium text-slate-200"
              >
                Confirm Master Password
              </label>

              <input
                id="confirm-master-password"
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                required
                disabled={isCreatingVault}
                placeholder="Re-enter master password"
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#0D1526] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>

            {(validationError || createError) && (
              <p role="alert" className="text-sm text-red-400">
                {validationError || createError}
              </p>
            )}

            <button
              type="submit"
              disabled={isCreatingVault}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />

              <span>
                {isCreatingVault
                  ? 'Generating Salt & Deriving Key...'
                  : vault
                    ? 'Create Additional Vault'
                    : 'Create Encrypted Vault'}
              </span>
            </button>
          </form>
        </div>
      </section>
    );
  }

  // --------------------------------------------------
  // ACTIVE VAULT DASHBOARD
  // --------------------------------------------------

  return (
    <section id="overview" className="space-y-6">

      {/* VAULT SELECTOR */}

      <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-[#0D1526] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <label
            htmlFor="vault-selector"
            className="mb-1 block text-sm font-medium text-slate-300"
          >
            Active Vault
          </label>

          <select
            id="vault-selector"
            value={vault.id}
            onChange={(e) => onSelectVault(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-[#060B18] px-3 py-2 text-sm text-white sm:min-w-64"
          >
            {vaults.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => {
            resetCreateForm();
            setShowCreateForm(true);
          }}
          className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
        >
          + Create Another Vault
        </button>
      </div>

      {/* VAULT OVERVIEW */}

      <div className="rounded-xl border border-slate-800 bg-[#0D1526] p-6">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <p className="text-sm font-medium text-blue-400">
              Your files. Your keys. Your privacy.
            </p>

            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {vault.name}
            </h1>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400 font-mono tabular-nums">
              <span>{vault.cipher_algorithm}</span>
              <span aria-hidden="true">·</span>
              <span>{vault.kdf_algorithm}</span>
              <span aria-hidden="true">·</span>
              <span>{vault.kdf_iterations.toLocaleString()} iterations</span>
              <span aria-hidden="true">·</span>
              <span>Salt FP {saltFingerprint || '...'}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {mode === 'MODE_B' ? (
              isUnlocked ? (
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-3.5 py-2 text-sm text-emerald-300">
                    <Unlock
                      className="h-4 w-4 shrink-0 text-emerald-400"
                      aria-hidden="true"
                    />

                    <span className="font-medium whitespace-nowrap">
                      Unlocked in Memory
                    </span>

                    <span aria-hidden="true" className="text-emerald-600">
                      ·
                    </span>

                    <span className="font-mono text-xs tabular-nums text-emerald-200">
                      Auto-lock {formatCountdown(remainingLockSeconds)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={onLockVault}
                    className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Lock className="h-4 w-4" aria-hidden="true" />
                    <span>Lock Vault</span>
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2 rounded-lg border border-slate-700 bg-[#060B18] px-3.5 py-2 text-sm text-slate-300">
                    <Lock
                      className="h-4 w-4 shrink-0 text-slate-400"
                      aria-hidden="true"
                    />

                    <span className="font-medium whitespace-nowrap">
                      Locked · Key Discarded
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={onRequestUnlock}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Unlock className="h-4 w-4" aria-hidden="true" />
                    <span>Unlock Vault</span>
                  </button>
                </div>
              )
            ) : (
              <div className="flex items-center gap-2 rounded-lg border border-blue-500/30 bg-blue-950/25 px-3.5 py-2 text-sm text-blue-200">
                <KeyRound
                  className="h-4 w-4 shrink-0 text-blue-400"
                  aria-hidden="true"
                />

                <span className="font-medium whitespace-nowrap">
                  Zero-Retention · Prompt Every Operation
                </span>
              </div>
            )}
          </div>
        </div>

        {/* OPERATING MODE SELECTOR */}

        <div className="mt-6 pt-6 border-t border-slate-800/80 grid gap-6 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-5">
            <h2 className="text-sm font-semibold text-white">
              Operating Mode
            </h2>

            <p className="mt-1 text-xs text-slate-400 leading-relaxed">
              Both modes produce identical AES-256-GCM ciphertext and
              decrypt each other&apos;s files.
            </p>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onChangeMode('MODE_A')}
              aria-pressed={mode === 'MODE_A'}
              className={`text-left rounded-lg border p-3.5 transition-colors ${
                mode === 'MODE_A'
                  ? 'border-blue-500 bg-blue-600/10 text-white'
                  : 'border-slate-800 bg-[#060B18] text-slate-300 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold whitespace-nowrap">
                  Mode A: Password Every Time
                </span>

                <span className="text-xs font-medium text-blue-400 whitespace-nowrap">
                  {mode === 'MODE_A' ? 'Active' : 'Select'}
                </span>
              </div>

              <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                Derives a fresh key for each upload or download and
                immediately discards it.
              </p>
            </button>

            <button
              type="button"
              onClick={() => onChangeMode('MODE_B')}
              aria-pressed={mode === 'MODE_B'}
              className={`text-left rounded-lg border p-3.5 transition-colors ${
                mode === 'MODE_B'
                  ? 'border-violet-500 bg-violet-600/10 text-white'
                  : 'border-slate-800 bg-[#060B18] text-slate-300 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold whitespace-nowrap">
                  Mode B: Unlock Once
                </span>

                <span className="text-xs font-medium text-violet-400 whitespace-nowrap">
                  {mode === 'MODE_B' ? 'Active' : 'Select'}
                </span>
              </div>

              <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                Holds a non-extractable CryptoKey in RAM. Auto-locks
                after 10 min inactivity.
              </p>
            </button>
          </div>
        </div>

        {/* STORAGE METRICS */}

        <div className="mt-6 pt-6 border-t border-slate-800/80 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <p className="text-xs text-slate-400">Encrypted Files</p>
            <p className="mt-1 font-mono text-xl font-semibold text-white tabular-nums">
              {fileCount}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-400">Ciphertext on Disk</p>
            <p className="mt-1 font-mono text-xl font-semibold text-white tabular-nums">
              {formatBytes(totalEncryptedBytes)}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-400">Original Plaintext</p>
            <p className="mt-1 font-mono text-xl font-semibold text-slate-200 tabular-nums">
              {formatBytes(totalOriginalBytes)}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-400">GCM Tag Overhead</p>
            <p className="mt-1 font-mono text-xl font-semibold text-slate-300 tabular-nums">
              {formatBytes(overheadBytes)}
            </p>

            <p className="text-xs text-slate-500 font-mono tabular-nums">
              Max {formatBytes(maxFileBytes)} / file
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
