import { StatusBadge } from '../common/StatusBadge.jsx';

export function SystemHealthPanel({ status }) {
  const rows = status
    ? [status.backend, status.database, status.scheduler, status.worker, status.supabaseIntegration].filter(Boolean)
    : [];

  return (
    <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-[22px] shadow-[var(--shadow-card)]">
      <h2 className="font-display text-[17px] font-semibold text-[var(--text-primary)] mb-3">System Health</h2>
      {rows.length === 0 ? (
        <p className="text-xs text-[var(--text-secondary)]">Memuat status komponen sistem...</p>
      ) : (
        <ul className="divide-y divide-[var(--border-color)]">
          {rows.map((item) => (
            <li key={item.label} className="py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-[var(--text-primary)]">{item.label}</div>
                <div className="text-xs text-[var(--text-secondary)] truncate">{item.detail}</div>
              </div>
              <StatusBadge status={item.status} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
