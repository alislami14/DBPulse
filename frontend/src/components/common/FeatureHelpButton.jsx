import { useState } from 'react';
import { HelpCircle, CheckCircle2, ShieldCheck } from 'lucide-react';
import { Modal } from './Modal.jsx';
import { FEATURE_GUIDES } from '../../utils/featureGuides.js';

export function FeatureHelpButton({ featureKey, className = '' }) {
  const [open, setOpen] = useState(false);
  const guide = FEATURE_GUIDES[featureKey];

  if (!guide) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Fungsi fitur ${guide.title}`}
        aria-expanded={open}
        title={`Lihat fungsi ${guide.title}`}
        className={`shrink-0 inline-flex items-center justify-center min-h-[36px] min-w-[36px] sm:min-h-[30px] sm:min-w-[30px] rounded-full border border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:border-[var(--hero-border)] hover:bg-[var(--brand-tint)] hover:text-[var(--brand-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] transition-colors active:scale-95 ${className}`}
      >
        <HelpCircle className="h-4 w-4" aria-hidden="true" />
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Tentang ${guide.title}`}
        description="Penjelasan singkat kegunaan fitur ini di DBPulse."
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Fungsi Utama
            </h3>
            <p className="text-sm leading-relaxed text-[var(--text-primary)]">
              {guide.summary}
            </p>
          </div>

          {Array.isArray(guide.points) && guide.points.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Yang Bisa Dilakukan
              </h3>
              <ul className="space-y-2">
                {guide.points.map((point) => (
                  <li key={point} className="flex items-start gap-2.5 text-sm leading-snug text-[var(--text-secondary)]">
                    <CheckCircle2
                      className="h-4 w-4 mt-0.5 shrink-0 text-[var(--brand-text)]"
                      aria-hidden="true"
                    />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {guide.tip && (
            <div className="rounded-xl border border-[var(--hero-border)] bg-[var(--brand-tint)] px-3.5 py-3 flex items-start gap-2.5">
              <ShieldCheck
                className="h-4 w-4 mt-0.5 shrink-0 text-[var(--brand-text)]"
                aria-hidden="true"
              />
              <div className="space-y-0.5 min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--brand-text)]">
                  Tips & Keamanan
                </p>
                <p className="text-xs leading-relaxed text-[var(--text-primary)]">
                  {guide.tip}
                </p>
              </div>
            </div>
          )}
        </div>
      </Modal>
    </>
  );
}
