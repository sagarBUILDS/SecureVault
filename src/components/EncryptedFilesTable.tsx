import { useMemo, useState } from 'react';
import { Download, FileKey2, Search, Trash2 } from 'lucide-react';
import { formatBytes } from '../crypto/vaultCrypto';
import type { EncryptedFileItem } from '../types/vault';

interface EncryptedFilesTableProps {
  files: EncryptedFileItem[];
  isLoading: boolean;
  activeFileId: string | null;
  decryptError: string | null;
  onDownloadAndDecrypt: (file: EncryptedFileItem) => Promise<void>;
  onDeleteFile: (file: EncryptedFileItem) => Promise<void>;
}

type ModeFilter = 'ALL' | 'MODE_A' | 'MODE_B';

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function EncryptedFilesTable({
  files,
  isLoading,
  activeFileId,
  decryptError,
  onDownloadAndDecrypt,
  onDeleteFile,
}: EncryptedFilesTableProps) {
  const [query, setQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<ModeFilter>('ALL');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredFiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    return files.filter((file) => {
      if (modeFilter !== 'ALL' && file.encryption_mode !== modeFilter) {
        return false;
      }
      if (!q) return true;
      return (
        file.original_filename.toLowerCase().includes(q) ||
        file.id.toLowerCase().includes(q) ||
        file.mime_type.toLowerCase().includes(q)
      );
    });
  }, [files, query, modeFilter]);

  return (
    <section id="files" className="rounded-xl border border-slate-800 bg-[#0D1526] p-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">Encrypted Files</h2>
          <p className="mt-0.5 text-sm text-slate-400">
            Stored on disk as UUID ciphertext blobs. Download decrypts and authenticates locally.
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter files..."
              aria-label="Filter encrypted files"
              className="w-full sm:w-56 rounded-lg border border-slate-700 bg-[#060B18] pl-9 pr-3 py-1.5 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>

          <div className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-[#060B18] p-1">
            {(['ALL', 'MODE_A', 'MODE_B'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setModeFilter(tab)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  modeFilter === tab
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab === 'ALL' ? 'All' : tab === 'MODE_A' ? 'Mode A' : 'Mode B'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {decryptError && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200"
        >
          {decryptError}
        </div>
      )}

      {isLoading ? (
        <div className="mt-6 space-y-2">
          {[1, 2, 3].map((row) => (
            <div
              key={row}
              className="h-11 rounded-lg border border-slate-800/80 bg-[#060B18] animate-pulse"
            />
          ))}
        </div>
      ) : filteredFiles.length === 0 ? (
        <div className="mt-6 rounded-xl border border-slate-800/80 bg-[#060B18] px-6 py-10 text-center">
          <FileKey2 className="mx-auto h-8 w-8 text-slate-500" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium text-slate-200">
            {files.length === 0
              ? 'No encrypted files stored yet'
              : 'No encrypted files match your filter'}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {files.length === 0
              ? 'Select a file above to encrypt it with AES-256-GCM and upload ciphertext.'
              : 'Try clearing the search query or switching the mode filter.'}
          </p>
        </div>
      ) : (
        <div className="mt-5 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
                <th className="py-2.5 pr-4">File</th>
                <th className="py-2.5 px-3 text-right">Plaintext</th>
                <th className="py-2.5 px-3 text-right">Ciphertext</th>
                <th className="py-2.5 px-3">12-Byte IV</th>
                <th className="py-2.5 px-3">Encrypted In</th>
                <th className="py-2.5 px-3">Uploaded</th>
                <th className="py-2.5 pl-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filteredFiles.map((file) => {
                const isBusy = activeFileId === file.id;
                const isConfirmingDelete = confirmDeleteId === file.id;

                return (
                  <tr
                    key={file.id}
                    className="hover:bg-[#111C33]/70 transition-colors"
                  >
                    <td className="py-3 pr-4">
                      <div className="max-w-[240px] truncate font-medium text-slate-100" title={file.original_filename}>
                        {file.original_filename}
                      </div>
                      <div className="text-xs text-slate-400 truncate max-w-[240px]">
                        {file.mime_type} · <span className="font-mono">{file.id.slice(0, 8)}</span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap">
                      {formatBytes(file.original_size)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-slate-200 tabular-nums whitespace-nowrap">
                      {formatBytes(file.encrypted_size)}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-slate-400 whitespace-nowrap" title={file.iv_b64}>
                      {file.iv_b64.slice(0, 12)}…
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-300 whitespace-nowrap">
                      {file.encryption_mode === 'MODE_A' ? 'Mode A' : 'Mode B'}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
                      {formatTimestamp(file.created_at)}
                    </td>
                    <td className="py-3 pl-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onDownloadAndDecrypt(file)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/40 bg-blue-600/15 px-3 py-1.5 text-xs font-medium text-blue-300 hover:bg-blue-600/25 hover:text-white transition-colors whitespace-nowrap disabled:opacity-50"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isBusy ? 'Decrypting...' : 'Download & Decrypt'}</span>
                        </button>

                        {isConfirmingDelete ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                await onDeleteFile(file);
                                setConfirmDeleteId(null);
                              }}
                              className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-500 transition-colors whitespace-nowrap"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(file.id)}
                            aria-label={`Delete ${file.original_filename}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-transparent px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:border-red-500/50 hover:text-red-300 transition-colors whitespace-nowrap disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
