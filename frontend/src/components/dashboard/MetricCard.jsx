export function MetricCard({ label, value, subtitle, icon: Icon, tone = 'default' }) {
  const color =
    tone === 'success'
      ? 'text-[var(--status-success)]'
      : tone === 'warning'
        ? 'text-[var(--status-warning)]'
        : tone === 'danger'
          ? 'text-[var(--status-danger)]'
          : 'text-[var(--text-primary)]';

  return (
    <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--text-secondary)]">{label}</span>
        {Icon && <Icon className="h-4 w-4 text-[var(--text-secondary)] shrink-0" aria-hidden="true" />}
      </div>
      <div className={`mt-2.5 font-mono-num text-[26px] font-semibold leading-tight tracking-tight ${color}`}>{value}</div>
      {subtitle && <p className="mt-1.5 text-xs text-[var(--text-secondary)]">{subtitle}</p>}
    </div>
  );
}
