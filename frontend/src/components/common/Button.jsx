import { Loader2 } from 'lucide-react';

const VARIANTS = {
  primary: 'bg-[var(--brand-primary)] text-[var(--brand-cta-text)] hover:bg-[var(--brand-hover)] border border-transparent font-semibold',
  secondary: 'bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-strong)] hover:bg-[var(--bg-surface)] font-medium',
  danger: 'bg-[var(--status-danger-solid)] text-white dark:text-[#1a0806] hover:opacity-90 border border-transparent font-semibold',
  ghost: 'bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] border border-transparent font-medium',
};

const SIZES = {
  sm: 'min-h-[38px] sm:min-h-[34px] px-3 py-1.5 text-xs gap-1.5',
  md: 'min-h-[42px] sm:min-h-[40px] px-4 py-2 text-sm gap-2',
  lg: 'min-h-[44px] px-[18px] py-2.5 text-sm gap-2',
};

export function Button({ children, variant = 'primary', size = 'md', loading = false, disabled = false, type = 'button', className = '', ...props }) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center rounded-[10px] transition-[background-color,color,border-color,opacity,transform] duration-150 active:scale-[0.985] disabled:opacity-55 ${VARIANTS[variant] || VARIANTS.primary} ${SIZES[size] || SIZES.md} ${className}`}
      {...props}
    >
      {loading && <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />}
      {children}
    </button>
  );
}
