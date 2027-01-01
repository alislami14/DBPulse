export function BrandLogo({ compact = false }) {
  return (
    <div className="inline-flex items-center gap-3 select-none">
      <img
        src="/dbpulse-192.png"
        alt="DBPulse"
        width="38"
        height="38"
        className="w-[38px] h-[38px] rounded-[11px] object-cover shrink-0 border border-[var(--hero-border)]"
      />
      {!compact && (
        <div className="leading-tight min-w-0">
          <div className="font-display text-[18px] font-bold tracking-tight text-[var(--text-primary)]">DBPulse</div>
          <div className="text-[12px] text-[var(--text-secondary)] truncate">Supabase Monitor</div>
        </div>
      )}
    </div>
  );
}
