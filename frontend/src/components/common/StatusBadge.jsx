const TONES = {
  healthy: 'bg-[var(--status-success-bg)] text-[var(--status-success)]',
  success: 'bg-[var(--status-success-bg)] text-[var(--status-success)]',
  connected: 'bg-[var(--status-success-bg)] text-[var(--status-success)]',
  valid: 'bg-[var(--status-success-bg)] text-[var(--status-success)]',
  warning: 'bg-[var(--status-warning-bg)] text-[var(--status-warning)]',
  missing: 'bg-[var(--status-warning-bg)] text-[var(--status-warning)]',
  unreachable: 'bg-[var(--status-danger-bg)] text-[var(--status-danger)]',
  danger: 'bg-[var(--status-danger-bg)] text-[var(--status-danger)]',
  failed: 'bg-[var(--status-danger-bg)] text-[var(--status-danger)]',
  invalid: 'bg-[var(--status-danger-bg)] text-[var(--status-danger)]',
  paused: 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]',
  disabled: 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]',
  unknown: 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]',
  neutral: 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]',
};

export function StatusBadge({ status, children, className = '' }) {
  const key = String(status || 'neutral').toLowerCase();
  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium capitalize whitespace-nowrap ${TONES[key] || TONES.neutral} ${className}`}>
      {children || status || '-'}
    </span>
  );
}
