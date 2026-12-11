import type { OperatingMode } from '../types/vault';

interface HeaderBarProps {
  vaultExists: boolean;
  mode: OperatingMode;
  isUnlocked: boolean;
  onPrimaryAction: () => void;
}

export function HeaderBar({
  vaultExists,
  mode,
  isUnlocked,
  onPrimaryAction,
}: HeaderBarProps) {
  let actionLabel = 'Create Vault';
  if (vaultExists) {
    if (mode === 'MODE_B') {
      actionLabel = isUnlocked ? 'Lock Vault' : 'Unlock Vault';
    } else {
      actionLabel = 'Encrypt File';
    }
  }

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#060B18]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-8 px-6 py-4">
        <a
          href="#overview"
          className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-sm"
        >
          SecureVault
        </a>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300"
        >
          <a
            href="#overview"
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-sm"
          >
            Overview
          </a>
          <a
            href="#upload"
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-sm"
          >
            Encrypt
          </a>
          <a
            href="#files"
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-sm"
          >
            Files
          </a>
          <a
            href="#activity"
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-sm"
          >
            Activity
          </a>
          <a
            href="#architecture"
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-sm"
          >
            Metadata
          </a>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onPrimaryAction}
            className={`px-4 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#060B18] ${
              isUnlocked && mode === 'MODE_B'
                ? 'bg-violet-600 hover:bg-violet-500 text-white focus-visible:ring-violet-400'
                : 'bg-blue-600 hover:bg-blue-500 text-white focus-visible:ring-blue-400'
            }`}
          >
            {actionLabel}
          </button>
        </div>
      </div>
    </header>
  );
}
