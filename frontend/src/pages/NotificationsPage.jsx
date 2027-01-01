import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Bell, CheckCheck, Check } from 'lucide-react';
import { dbpulseApi } from '../services/dbpulseApi.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { Button } from '../components/common/Button.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { FeatureHelpButton } from '../components/common/FeatureHelpButton.jsx';
import { LoadingState, ErrorState, EmptyState } from '../components/common/States.jsx';
import { formatJakartaDateTime } from '../utils/format.js';

export function NotificationsPage() {
  const { refreshHeader } = useOutletContext() || {};
  const { addToast } = useToast();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [rows, setRows] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await dbpulseApi.listNotifications(unreadOnly);
      setRows(res.rows || []);
      setUnreadCount(res.unreadCount || 0);
    } catch (err) {
      setError(err?.message || 'Gagal memuat notifikasi.');
    } finally {
      setLoading(false);
    }
  }, [unreadOnly]);

  useEffect(() => {
    load();
  }, [load]);

  const requestBrowserNotif = async () => {
    if (!('Notification' in window)) {
      addToast({ type: 'error', message: 'Browser Anda tidak mendukung notifikasi desktop.' });
      return;
    }
    const perm = await Notification.requestPermission();
    addToast({ type: perm === 'granted' ? 'success' : 'info', message: `Status izin notifikasi browser: ${perm}` });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-[24px] sm:text-[26px] font-semibold tracking-tight text-[var(--text-primary)]">Notifications</h1>
            <FeatureHelpButton featureKey="notifications" />
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-0.5">Notifikasi otomatis menggunakan deduplication dan cooldown agar tidak mengirim alert berulang berlebihan.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={requestBrowserNotif}>Aktifkan Browser Notification</Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={unreadCount === 0}
            onClick={async () => {
              await dbpulseApi.markAllNotificationsRead();
              await load();
              refreshHeader?.();
            }}
          >
            <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Mark All Read
          </Button>
        </div>
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setUnreadOnly(false)}
          className={`min-h-[36px] px-3.5 rounded-[10px] text-xs border transition-colors ${
            !unreadOnly
              ? 'bg-[var(--brand-tint)] text-[var(--brand-text)] border-[var(--hero-border)] font-semibold'
              : 'bg-[var(--bg-surface)] border-[var(--border-color)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] font-medium'
          }`}
        >
          Semua
        </button>
        <button
          type="button"
          onClick={() => setUnreadOnly(true)}
          className={`min-h-[36px] px-3.5 rounded-[10px] text-xs border transition-colors ${
            unreadOnly
              ? 'bg-[var(--brand-tint)] text-[var(--brand-text)] border-[var(--hero-border)] font-semibold'
              : 'bg-[var(--bg-surface)] border-[var(--border-color)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] font-medium'
          }`}
        >
          Unread ({unreadCount})
        </button>
      </div>

      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]">
        {loading ? (
          <LoadingState label="Memuat notifikasi..." />
        ) : error ? (
          <div className="p-4"><ErrorState message={error} onRetry={load} /></div>
        ) : rows.length === 0 ? (
          <div className="p-4">
            <EmptyState icon={Bell} title="Tidak ada notifikasi" description="Notifikasi nyata akan muncul saat ada kegagalan, pemulihan, latensi tinggi, atau masalah integrasi." />
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border-color)]">
            {rows.map((n) => (
              <li key={n.id} className={`p-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 ${!n.is_read ? 'bg-[var(--brand-tint)]/35' : ''}`}>
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold">{n.title}</span>
                    <StatusBadge status={n.severity} />
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">{n.message}</p>
                  <p className="font-mono-num text-[11px] text-[var(--text-secondary)]">{formatJakartaDateTime(n.created_at)}</p>
                </div>
                {!n.is_read && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={async () => {
                      await dbpulseApi.markNotificationRead(n.id);
                      await load();
                      refreshHeader?.();
                    }}
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Read
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
