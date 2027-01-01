import { useState, useEffect } from 'react';
import { dbpulseApi } from '../services/dbpulseApi.js';
import { useTheme } from '../contexts/ThemeContext.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { Button } from '../components/common/Button.jsx';
import { FeatureHelpButton } from '../components/common/FeatureHelpButton.jsx';
import { LoadingState } from '../components/common/States.jsx';

const TABS = [
  { id: 'general', label: 'General' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'monitoring', label: 'Monitoring' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'security', label: 'Security' },
  { id: 'data', label: 'Data' },
];

const INPUT_CLASS =
  'w-full min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 text-sm text-[var(--text-primary)]';

export function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { user, updateUserLocal } = useAuth();
  const { addToast } = useToast();
  const [tab, setTab] = useState('general');
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const isDemo = Boolean(user?.is_demo);
  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    setFullName(user?.full_name || '');
  }, [user?.full_name]);

  useEffect(() => {
    dbpulseApi
      .getSettings()
      .then((res) => setSettings(res.settings))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (patch) => {
    if (isDemo) {
      addToast({ type: 'info', title: 'Mode Demo', message: 'Pengaturan akun Demo bersifat read-only.' });
      return;
    }
    setSaving(true);
    try {
      const res = await dbpulseApi.updateSettings(patch);
      setSettings(res.settings);
      addToast({ type: 'success', title: 'Pengaturan Disimpan', message: 'Perubahan berhasil diterapkan.' });
    } catch (err) {
      addToast({ type: 'error', title: 'Gagal Menyimpan', message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleProfileSave = async (e) => {
    e.preventDefault();
    if (isDemo) return;
    setSaving(true);
    try {
      const res = await dbpulseApi.updateProfile({ full_name: fullName.trim() });
      if (res?.user) updateUserLocal(res.user);
      addToast({ type: 'success', title: 'Profil Diperbarui', message: 'Nama lengkap berhasil disimpan.' });
    } catch (err) {
      addToast({ type: 'error', title: 'Gagal Menyimpan', message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handlePassword = async (e) => {
    e.preventDefault();
    if (isDemo) return;
    setSaving(true);
    try {
      await dbpulseApi.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      addToast({ type: 'success', title: 'Berhasil', message: 'Password berhasil diperbarui.' });
    } catch (err) {
      addToast({ type: 'error', title: 'Gagal', message: err.message });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState label="Memuat pengaturan sistem..." />;

  return (
    <div className="space-y-5">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="font-display text-[24px] sm:text-[26px] font-semibold tracking-tight text-[var(--text-primary)]">Settings</h1>
          <FeatureHelpButton featureKey="settings" />
        </div>
        <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-0.5">Konfigurasi umum, tampilan, default monitoring, notifikasi, dan keamanan DBPulse.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[210px_1fr] gap-5">
        <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`min-h-[40px] px-3.5 rounded-[10px] text-left text-xs whitespace-nowrap transition-colors ${
                tab === t.id
                  ? 'bg-[var(--brand-tint)] text-[var(--brand-text)] font-semibold'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] font-medium'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>

        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-[22px] shadow-[var(--shadow-card)] space-y-5">
          {tab === 'general' && settings && (
            <div className="space-y-4 max-w-md text-xs">
              <h2 className="font-display text-[16px] font-semibold">General Settings</h2>
              <div>
                <label className="block font-medium mb-1">
                  Application Name {!isAdmin && <span className="text-[var(--text-secondary)] font-normal">(Global)</span>}
                </label>
                <input
                  value={settings.app_name || ''}
                  disabled={!isAdmin || isDemo}
                  onChange={(e) => setSettings({ ...settings, app_name: e.target.value })}
                  className={`${INPUT_CLASS} disabled:opacity-60`}
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Language</label>
                <select value={settings.language || 'id'} disabled={isDemo} onChange={(e) => setSettings({ ...settings, language: e.target.value })} className={`${INPUT_CLASS} disabled:opacity-60`}>
                  <option value="id">Bahasa Indonesia</option>
                  <option value="en">English</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Timezone</label>
                <input value={settings.timezone || 'Asia/Jakarta'} disabled={isDemo} onChange={(e) => setSettings({ ...settings, timezone: e.target.value })} className={`${INPUT_CLASS} disabled:opacity-60`} />
              </div>
              <div>
                <label className="block font-medium mb-1">Date Format</label>
                <input value={settings.date_format || 'DD MMM YYYY HH:mm'} disabled={isDemo} onChange={(e) => setSettings({ ...settings, date_format: e.target.value })} className={`${INPUT_CLASS} disabled:opacity-60`} />
              </div>
              <Button loading={saving} disabled={isDemo} onClick={() => handleSave({ ...(isAdmin ? { app_name: settings.app_name } : {}), language: settings.language, timezone: settings.timezone, date_format: settings.date_format })}>Simpan</Button>
            </div>
          )}

          {tab === 'appearance' && (
            <div className="space-y-4 max-w-md">
              <h2 className="font-display text-[16px] font-semibold">Appearance</h2>
              <div className="grid grid-cols-3 gap-2.5">
                {[
                  { id: 'light', label: 'Light' },
                  { id: 'dark', label: 'Dark' },
                  { id: 'system', label: 'System' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setTheme(m.id);
                      if (!isDemo) {
                        handleSave({ theme_default: m.id });
                      }
                    }}
                    className={`min-h-[44px] rounded-[10px] border text-xs font-semibold transition-colors ${
                      theme === m.id
                        ? 'border-[var(--hero-border)] bg-[var(--brand-tint)] text-[var(--brand-text)]'
                        : 'border-[var(--border-strong)] bg-[var(--bg-app)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === 'monitoring' && settings && (
            <div className="space-y-4 max-w-md text-xs">
              <h2 className="font-display text-[16px] font-semibold">Monitoring Defaults</h2>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block font-medium mb-1">Default Interval (mnt)</label><input type="number" value={settings.default_interval_minutes} onChange={(e) => setSettings({ ...settings, default_interval_minutes: Number(e.target.value) })} className={INPUT_CLASS} /></div>
                <div><label className="block font-medium mb-1">Timeout (ms)</label><input type="number" value={settings.timeout_ms} onChange={(e) => setSettings({ ...settings, timeout_ms: Number(e.target.value) })} className={INPUT_CLASS} /></div>
                <div><label className="block font-medium mb-1">Max Retry</label><input type="number" value={settings.max_retries} onChange={(e) => setSettings({ ...settings, max_retries: Number(e.target.value) })} className={INPUT_CLASS} /></div>
                <div><label className="block font-medium mb-1">Concurrency {!isAdmin && <span className="text-[var(--text-secondary)] font-normal">(Global)</span>}</label><input type="number" disabled={!isAdmin || isDemo} value={settings.concurrency} onChange={(e) => setSettings({ ...settings, concurrency: Number(e.target.value) })} className={`${INPUT_CLASS} disabled:opacity-60`} /></div>
              </div>
              <div><label className="block font-medium mb-1">Warning Threshold (ms)</label><input type="number" disabled={isDemo} value={settings.warning_threshold_ms} onChange={(e) => setSettings({ ...settings, warning_threshold_ms: Number(e.target.value) })} className={`${INPUT_CLASS} disabled:opacity-60`} /></div>
              <Button loading={saving} disabled={isDemo} onClick={() => handleSave({ default_interval_minutes: settings.default_interval_minutes, timeout_ms: settings.timeout_ms, max_retries: settings.max_retries, ...(isAdmin ? { concurrency: settings.concurrency } : {}), warning_threshold_ms: settings.warning_threshold_ms })}>Simpan Konfigurasi</Button>
            </div>
          )}

          {tab === 'notifications' && settings && (
            <div className="space-y-4 max-w-md text-xs">
              <h2 className="font-display text-[16px] font-semibold">Alert & Notifications</h2>
              <label className="flex items-center justify-between p-3.5 rounded-[10px] border border-[var(--border-color)] bg-[var(--bg-app)]"><span>Failure Alerts</span><input type="checkbox" checked={Boolean(settings.failure_alerts)} onChange={(e) => setSettings({ ...settings, failure_alerts: e.target.checked })} /></label>
              <label className="flex items-center justify-between p-3.5 rounded-[10px] border border-[var(--border-color)] bg-[var(--bg-app)]"><span>Recovery Alerts</span><input type="checkbox" checked={Boolean(settings.recovery_alerts)} onChange={(e) => setSettings({ ...settings, recovery_alerts: e.target.checked })} /></label>
              <div><label className="block font-medium mb-1">Cooldown Alert (menit)</label><input type="number" value={settings.alert_cooldown_minutes} onChange={(e) => setSettings({ ...settings, alert_cooldown_minutes: Number(e.target.value) })} className={INPUT_CLASS} /></div>
              <div><label className="block font-medium mb-1">Email Alert (opsional)</label><input type="email" value={settings.alert_email || ''} onChange={(e) => setSettings({ ...settings, alert_email: e.target.value })} placeholder="admin@domain.com" className={INPUT_CLASS} /></div>
              <Button loading={saving} disabled={isDemo} onClick={() => handleSave({ failure_alerts: settings.failure_alerts, recovery_alerts: settings.recovery_alerts, alert_cooldown_minutes: settings.alert_cooldown_minutes, alert_email: settings.alert_email || '' })}>Simpan</Button>
            </div>
          )}

          {tab === 'security' && (
            <div className="space-y-5 max-w-md text-xs">
              <div>
                <h2 className="font-display text-[16px] font-semibold">Profil Akun</h2>
                <p className="mt-1.5 text-[var(--text-secondary)]">
                  Email:{' '}
                  <strong className="font-mono-num text-[var(--text-primary)]">
                    {user?.email ? user.email.replace(/@users\.dbpulse\.app$/i, '') : '-'}
                  </strong>{' '}
                  | Role:{' '}
                  <strong className="text-[var(--text-primary)]">
                    {isDemo ? 'Akun Demo' : isAdmin ? 'Administrator' : 'Pengguna'}
                  </strong>
                </p>
                <p className="mt-1 text-[var(--text-secondary)]">Enkripsi kredensial: AES-256-GCM server-side (secret tidak pernah dikirim ke browser).</p>
              </div>

              <form onSubmit={handleProfileSave} className="space-y-3 pt-4 border-t border-[var(--border-color)]">
                <h3 className="font-display text-[15px] font-semibold">Nama Lengkap</h3>
                <input
                  type="text"
                  required
                  minLength={2}
                  disabled={isDemo}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nama lengkap Anda"
                  className={`${INPUT_CLASS} disabled:opacity-60`}
                />
                <Button type="submit" loading={saving} disabled={isDemo}>Simpan Profil</Button>
              </form>

              <form onSubmit={handlePassword} className="space-y-3 pt-4 border-t border-[var(--border-color)]">
                <h3 className="font-display text-[15px] font-semibold">Change Password</h3>
                {isDemo ? (
                  <p className="rounded-[10px] border border-[var(--status-warning)]/30 bg-[var(--status-warning-bg)] px-3.5 py-2.5 text-xs text-[var(--text-primary)]">
                    Password akun Demo dikunci agar tetap bisa dicoba semua pengunjung. Daftar akun pribadi gratis untuk mengatur password Anda sendiri.
                  </p>
                ) : (
                  <>
                    <input
                      type="password"
                      required
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Password saat ini"
                      className={INPUT_CLASS}
                    />
                    <input
                      type="password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Password baru minimal 8 karakter"
                      className={INPUT_CLASS}
                    />
                    <Button type="submit" loading={saving}>Perbarui Password</Button>
                  </>
                )}
              </form>
            </div>
          )}

          {tab === 'data' && settings && (
            <div className="space-y-4 max-w-md text-xs">
              <h2 className="font-display text-[16px] font-semibold">Data & Retention</h2>
              <div>
                <label className="block font-medium mb-1">Log Retention (hari)</label>
                <input type="number" min={7} max={365} value={settings.log_retention_days} onChange={(e) => setSettings({ ...settings, log_retention_days: Number(e.target.value) })} className={INPUT_CLASS} />
              </div>
              <p className="text-[var(--text-secondary)]">Seluruh data konfigurasi dan riwayat disimpan di database Supabase PostgreSQL milik DBPulse. Gunakan ekspor Excel/PDF pada menu Activity Logs dan Analytics untuk arsip laporan.</p>
              <Button loading={saving} disabled={isDemo} onClick={() => handleSave({ log_retention_days: settings.log_retention_days })}>Simpan Retensi</Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
