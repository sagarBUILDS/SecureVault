import { useRef, useState } from 'react';
import { FileLock2, ShieldCheck, Upload } from 'lucide-react';
import { formatBytes, MAX_FILE_BYTES } from '../crypto/vaultCrypto';
import type { OperatingMode } from '../types/vault';

interface FileUploadPanelProps {
  vaultExists: boolean;
  mode: OperatingMode;
  isUnlocked: boolean;
  isEncrypting: boolean;
  uploadError: string | null;
  onEncryptAndUpload: (file: File) => Promise<void>;
}

export function FileUploadPanel({
  vaultExists,
  mode,
  isUnlocked,
  isEncrypting,
  uploadError,
  onEncryptAndUpload,
}: FileUploadPanelProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const pickFile = (file: File | undefined | null) => {
    setLocalError(null);
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setSelectedFile(null);
      setLocalError(
        `File is ${formatBytes(file.size)}, which exceeds the 10 MB (${formatBytes(MAX_FILE_BYTES)}) limit.`
      );
      return;
    }
    setSelectedFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (!vaultExists || isEncrypting) return;
    const dropped = e.dataTransfer.files?.[0];
    pickFile(dropped);
  };

  const handleUploadClick = async () => {
    if (!selectedFile || !vaultExists || isEncrypting) return;
    setLocalError(null);
    try {
      await onEncryptAndUpload(selectedFile);
      setSelectedFile(null);
      if (inputRef.current) {
        inputRef.current.value = '';
      }
    } catch {
      // Error surfaced via uploadError prop and Activity Log
    }
  };

  const actionLabel =
    mode === 'MODE_A'
      ? 'Prompt Password, Encrypt & Upload'
      : isUnlocked
        ? 'Encrypt & Upload'
        : 'Unlock Vault & Upload';

  return (
    <section id="upload" className="rounded-xl border border-slate-800 bg-[#0D1526] p-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">
            Encrypt &amp; Upload File
          </h2>
          <p className="mt-0.5 text-sm text-slate-400">
            Encrypted in your browser with AES-256-GCM and a fresh 12-byte IV before upload.
          </p>
        </div>
        <span className="text-xs font-mono text-slate-400 tabular-nums whitespace-nowrap">
          Max upload size: {formatBytes(MAX_FILE_BYTES)}
        </span>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (vaultExists && !isEncrypting) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`mt-5 rounded-xl border border-dashed p-6 transition-colors ${
          isDragging
            ? 'border-blue-500 bg-blue-600/10'
            : 'border-slate-700 bg-[#060B18]'
        } ${!vaultExists ? 'opacity-60' : ''}`}
      >
        <input
          ref={inputRef}
          type="file"
          id="file-upload-input"
          disabled={!vaultExists || isEncrypting}
          onChange={(e) => pickFile(e.target.files?.[0])}
          className="sr-only"
        />

        <div className="flex flex-col items-center text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-blue-600/15 text-blue-400">
            <Upload className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="mt-3 text-sm font-medium text-slate-200">
            {selectedFile ? selectedFile.name : 'Drop a file here, or choose from your device'}
          </p>
          <p className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            {selectedFile
              ? `${formatBytes(selectedFile.size)} · ${selectedFile.type || 'application/octet-stream'}`
              : 'Any file type up to 10 MB · Plaintext never leaves your browser'}
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            <label
              htmlFor="file-upload-input"
              className={`cursor-pointer rounded-lg border border-slate-700 bg-[#0D1526] px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap ${
                !vaultExists || isEncrypting ? 'pointer-events-none opacity-50' : ''
              }`}
            >
              Choose File
            </label>

            {selectedFile && (
              <button
                type="button"
                onClick={handleUploadClick}
                disabled={!vaultExists || isEncrypting}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <FileLock2 className="h-4 w-4" aria-hidden="true" />
                <span>{isEncrypting ? 'Encrypting & Uploading...' : actionLabel}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {(localError || uploadError) && (
        <p role="alert" className="mt-3 text-sm text-red-400">
          {localError || uploadError}
        </p>
      )}

      <div className="mt-4 flex items-center gap-2 text-xs text-slate-400">
        <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
        <span>
          Server receives ciphertext binary + 16-byte authentication tag only.
        </span>
      </div>
    </section>
  );
}
