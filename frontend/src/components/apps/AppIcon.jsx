import { useState, useEffect } from 'react';

function getInitials(name = '') {
  const words = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'AP';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export function AppIcon({ iconUrl, name = 'App', size = 'md', className = '' }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [iconUrl]);

  const sizeClass = size === 'sm' ? 'w-9 h-9 rounded-[10px] text-xs' : size === 'lg' ? 'w-14 h-14 rounded-2xl text-base' : 'w-11 h-11 rounded-[12px] text-sm';

  if (!iconUrl || failed) {
    return (
      <div
        className={`${sizeClass} shrink-0 flex items-center justify-center bg-[var(--brand-tint)] border border-[var(--hero-border)] font-display font-bold text-[var(--brand-text)] select-none ${className}`}
        aria-hidden="true"
      >
        {getInitials(name)}
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} shrink-0 flex items-center justify-center bg-[var(--bg-subtle)] border border-[var(--border-color)] overflow-hidden p-1 ${className}`}
    >
      <img
        src={iconUrl}
        alt={`Ikon ${name}`}
        width={size === 'sm' ? 36 : size === 'lg' ? 56 : 44}
        height={size === 'sm' ? 36 : size === 'lg' ? 56 : 44}
        loading="lazy"
        onError={() => setFailed(true)}
        className="w-full h-full object-contain rounded-[6px]"
      />
    </div>
  );
}
