import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext.jsx';

export function ToastContainer() {
  const { toasts, dismissToast } = useToast();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm pointer-events-none" aria-live="polite">
      {toasts.map((t) => {
        const Icon = t.type === 'success' ? CheckCircle2 : t.type === 'error' ? AlertCircle : Info;
        return (
          <div
            key={t.id}
            className="pointer-events-auto flex items-start gap-2.5 p-3.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--shadow-pop)] text-xs"
          >
            <Icon
              className={`h-4 w-4 shrink-0 mt-0.5 ${
                t.type === 'success' ? 'text-[var(--status-success)]' : t.type === 'error' ? 'text-[var(--status-danger)]' : 'text-[var(--brand-primary)]'
              }`}
              aria-hidden="true"
            />
            <div className="flex-1 min-w-0">
              {t.title && <div className="font-semibold text-[var(--text-primary)]">{t.title}</div>}
              <div className="text-[var(--text-secondary)] mt-0.5 break-words">{t.message}</div>
            </div>
            <button type="button" onClick={() => dismissToast(t.id)} aria-label="Tutup notifikasi" className="text-[var(--text-secondary)]">
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
