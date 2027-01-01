export function EmptyState({ icon: Icon, title, description, action = null }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)]">
      {Icon && (
        <div className="mb-3 h-10 w-10 rounded-[10px] bg-[var(--brand-tint)] text-[var(--brand-text)] inline-flex items-center justify-center">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
      )}
      <h3 className="font-display text-[16px] font-semibold text-[var(--text-primary)]">{title}</h3>
      {description && <p className="mt-1 text-xs text-[var(--text-secondary)] max-w-md">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

import { Loader2, AlertCircle } from 'lucide-react';
import { Button } from './Button.jsx';

export function LoadingState({ label = 'Memuat data...' }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center" role="status">
      <Loader2 className="h-5 w-5 animate-spin text-[var(--brand-primary)] mb-2" aria-hidden="true" />
      <p className="text-xs font-medium text-[var(--text-secondary)]">{label}</p>
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-6 rounded-2xl border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)]">
      <AlertCircle className="h-5 w-5 text-[var(--status-danger)] mb-2" aria-hidden="true" />
      <p className="text-xs font-semibold text-[var(--status-danger)]">Gagal Memuat Data</p>
      <p className="mt-1 text-xs text-[var(--text-primary)] max-w-lg">{message}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry} className="mt-4">
          Coba Lagi
        </Button>
      )}
    </div>
  );
}
