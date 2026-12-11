import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import type { ActivityEntry, ActivityOutcome } from '../types/vault';

interface ActivityLogPanelProps {
  entries: ActivityEntry[];
}

function OutcomeIcon({ outcome }: { outcome: ActivityOutcome }) {
  switch (outcome) {
    case 'success':
      return <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />;
    case 'warning':
      return <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />;
    case 'error':
      return <XCircle className="h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />;
    default:
      return <Info className="h-4 w-4 shrink-0 text-blue-400" aria-hidden="true" />;
  }
}

function outcomeLabel(outcome: ActivityOutcome): string {
  switch (outcome) {
    case 'success':
      return 'Success';
    case 'warning':
      return 'Warning';
    case 'error':
      return 'Failed';
    default:
      return 'Info';
  }
}

export function ActivityLogPanel({ entries }: ActivityLogPanelProps) {
  return (
    <section id="activity" className="rounded-xl border border-slate-800 bg-[#0D1526] p-6">
      <div>
        <h2 className="font-display text-lg font-semibold text-white">Activity Log</h2>
        <p className="mt-0.5 text-sm text-slate-400">
          Real cryptographic and storage events recorded in this session. Passwords and keys are never logged.
        </p>
      </div>

      {entries.length === 0 ? (
        <p className="mt-5 text-sm text-slate-400">No vault activity recorded yet.</p>
      ) : (
        <ul className="mt-5 divide-y divide-slate-800/80">
          {entries.map((entry) => (
            <li key={entry.id} className="flex items-start justify-between gap-4 py-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="mt-0.5">
                  <OutcomeIcon outcome={entry.outcome} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-100">
                    {entry.action}{' '}
                    <span className="text-xs font-normal text-slate-400">
                      · {outcomeLabel(entry.outcome)}
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-400 break-words">{entry.detail}</p>
                </div>
              </div>
              <time
                dateTime={entry.timestamp}
                className="font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0"
              >
                {new Date(entry.timestamp).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
