import { useState, useEffect, useCallback } from 'react';
import { PlugZap, RefreshCw, Download, FlaskConical } from 'lucide-react';
import { dbpulseApi } from '../services/dbpulseApi.js';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { Button } from '../components/common/Button.jsx';
import { Modal } from '../components/common/Modal.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { FeatureHelpButton } from '../components/common/FeatureHelpButton.jsx';
import { LoadingState, ErrorState } from '../components/common/States.jsx';
import { formatJakartaDateTime } from '../utils/format.js';

export function SupabaseIntegrationPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const isDemo = Boolean(user?.is_demo);
  const [integrations, setIntegrations] = useState([]);
  const [syncLogs, setSyncLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [accountLabel, setAccountLabel] = useState('');
  const [pat, setPat] = useState('');
  const [syncHours, setSyncHours] = useState(24);
  const [testing, setTesting] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [syncingId, setSyncingId] = useState(null);

  const [importModalInteg, setImportModalInteg] = useState(null);
  const [remoteProjects, setRemoteProjects] = useState([]);
  const [selectedRefs, setSelectedRefs] = useState([]);
  const [loadingRemote, setLoadingRemote] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await dbpulseApi.listIntegrations();
      setIntegrations(res.integrations || []);
      setSyncLogs(res.syncLogs || []);
    } catch (err) {
      setError(err?.message || 'Gagal memuat integrasi Supabase.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleTest = async () => {
    if (!pat.trim()) return;
    setTesting(true);
    try {
      const res = await dbpulseApi.testIntegrationPat(pat.trim());
      addToast({ type: 'success', title: 'Koneksi Berhasil', message: res.message });
    } catch (err) {
      addToast({ type: 'error', title: 'Koneksi Gagal', message: err.message });
    } finally {
      setTesting(false);
    }
  };

  const handleConnect = async (e) => {
    e.preventDefault();
    setConnecting(true);
    try {
      const res = await dbpulseApi.connectIntegration({
        accountLabel: accountLabel.trim() || 'Akun Supabase',
        pat: pat.trim(),
        autoSyncEnabled: true,
        syncIntervalHours: Number(syncHours) || 24,
      });
      setAccountLabel('');
      setPat('');
      addToast({
        type: 'success',
        title: 'Akun Terhubung',
        message: `${res.remoteProjectCount} proyek ditemukan. PAT disimpan terenkripsi AES-256-GCM.`,
      });
      await load();
    } catch (err) {
      addToast({ type: 'error', title: 'Gagal Menghubungkan', message: err.message });
    } finally {
      setConnecting(false);
    }
  };

  const openImportModal = async (integ) => {
    setImportModalInteg(integ);
    setLoadingRemote(true);
    setRemoteProjects([]);
    setSelectedRefs([]);
    try {
      const res = await dbpulseApi.fetchRemoteProjects(integ.id);
      setRemoteProjects(res.projects || []);
      setSelectedRefs((res.projects || []).filter((p) => !p.already_imported).map((p) => p.project_ref));
    } catch (err) {
      addToast({ type: 'error', title: 'Gagal Memuat Proyek', message: err.message });
    } finally {
      setLoadingRemote(false);
    }
  };

  const handleImport = async () => {
    if (!importModalInteg || selectedRefs.length === 0) return;
    setConnecting(true);
    try {
      const res = await dbpulseApi.importProjects(importModalInteg.id, selectedRefs);
      addToast({
        type: 'success',
        title: 'Import Selesai',
        message: `${res.importedCount} proyek baru diimport, ${res.updatedCount} diperbarui.`,
      });
      setImportModalInteg(null);
      await load();
    } catch (err) {
      addToast({ type: 'error', title: 'Import Gagal', message: err.message });
    } finally {
      setConnecting(false);
    }
  };

  const handleSync = async (integ) => {
    setSyncingId(integ.id);
    try {
      const res = await dbpulseApi.syncIntegration(integ.id);
      addToast({
        type: 'success',
        title: 'Sinkronisasi Selesai',
        message: `${res.remoteCount} proyek di akun, ${res.importedCount} baru, ${res.updatedCount} diperbarui.`,
      });
      await load();
    } catch (err) {
      addToast({ type: 'error', title: 'Sinkronisasi Gagal', message: err.message });
    } finally {
      setSyncingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="font-display text-[24px] sm:text-[26px] font-semibold tracking-tight text-[var(--text-primary)]">Supabase Integration</h1>
          <FeatureHelpButton featureKey="integration" />
        </div>
        <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-0.5">
          Hubungkan akun Supabase dengan Personal Access Token (PAT). PAT dienkripsi AES-256-GCM di backend. Sinkronisasi tidak pernah menghapus proyek lokal secara otomatis.
        </p>
      </div>

      {isDemo && (
        <div className="rounded-xl border border-[var(--status-warning)]/30 bg-[var(--status-warning-bg)] px-4 py-3 flex items-start gap-2.5 text-xs text-[var(--text-primary)]">
          <FlaskConical className="h-4 w-4 mt-0.5 shrink-0 text-[var(--status-warning)]" aria-hidden="true" />
          <p className="leading-relaxed">
            Menyimpan Personal Access Token (PAT) dinonaktifkan pada akun Demo demi keamanan bersama. Daftar akun pribadi gratis untuk menghubungkan akun Supabase Anda sendiri.
          </p>
        </div>
      )}

      {/* Connect Form */}
      <form onSubmit={handleConnect} className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-[22px] shadow-[var(--shadow-card)] space-y-4">
        <div className="flex items-center gap-2 font-display text-[16px] font-semibold">
          <PlugZap className="h-4 w-4 text-[var(--brand-text)]" aria-hidden="true" />
          Connect Account
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <div>
            <label className="block text-xs font-medium mb-1">Label Akun</label>
            <input
              type="text"
              required
              value={accountLabel}
              onChange={(e) => setAccountLabel(e.target.value)}
              placeholder="Contoh: Supabase Utama"
              className="w-full min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Personal Access Token (PAT)</label>
            <input
              type="password"
              required
              value={pat}
              onChange={(e) => setPat(e.target.value)}
              placeholder="sbp_..."
              className="w-full min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Auto Sync Interval (jam)</label>
            <input
              type="number"
              min={1}
              max={168}
              value={syncHours}
              onChange={(e) => setSyncHours(e.target.value)}
              className="w-full min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 text-sm"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" loading={testing} disabled={!pat.trim()} onClick={handleTest}>
            Test Connection
          </Button>
          <Button type="submit" loading={connecting} disabled={!pat.trim() || !accountLabel.trim()}>
            Connect & Simpan PAT
          </Button>
        </div>
      </form>

      {loading ? (
        <LoadingState label="Memuat akun integrasi..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {integrations.map((integ) => (
            <div key={integ.id} className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-[22px] space-y-3 shadow-[var(--shadow-card)]">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-[16px] font-semibold">{integ.account_label}</h2>
                  <p className="font-mono-num text-[11px] text-[var(--text-secondary)] mt-0.5">Token tersimpan: {integ.pat_masked}</p>
                </div>
                <StatusBadge status={integ.status} />
              </div>
              <dl className="grid grid-cols-2 gap-2 text-xs text-[var(--text-secondary)]">
                <div>Auto Sync: <strong className="font-mono-num text-[var(--text-primary)]">{integ.auto_sync_enabled ? `Tiap ${integ.sync_interval_hours} jam` : 'Nonaktif'}</strong></div>
                <div>Last Sync: <strong className="font-mono-num text-[var(--text-primary)]">{formatJakartaDateTime(integ.last_sync_at)}</strong></div>
              </dl>
              <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--border-color)]">
                <Button size="sm" onClick={() => openImportModal(integ)}>
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Import Projects
                </Button>
                <Button size="sm" variant="secondary" loading={syncingId === integ.id} onClick={() => handleSync(integ)}>
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Manual Sync
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Sync History */}
      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-[22px] shadow-[var(--shadow-card)]">
        <h2 className="font-display text-[16px] font-semibold mb-3">Sync History</h2>
        {syncLogs.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">Belum ada riwayat sinkronisasi.</p>
        ) : (
          <>
            <div className="md:hidden divide-y divide-[var(--border-color)]">
              {syncLogs.map((l) => (
                <div key={l.id} className="py-3 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold capitalize">{l.trigger_source}</span>
                    <StatusBadge status={l.status} />
                  </div>
                  <div className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                    Remote {l.remote_count} · Baru {l.imported_count} · Update {l.updated_count}
                  </div>
                  <div className="tabular-nums text-[11px] text-[var(--text-secondary)]">{formatJakartaDateTime(l.started_at)}</div>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)]">
                    <th className="py-2 pr-3">Waktu</th>
                    <th className="py-2 px-3">Source</th>
                    <th className="py-2 px-3">Remote / Baru / Update</th>
                    <th className="py-2 pl-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-color)]">
                  {syncLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2.5 pr-3 tabular-nums text-[var(--text-secondary)]">{formatJakartaDateTime(l.started_at)}</td>
                      <td className="py-2.5 px-3 capitalize">{l.trigger_source}</td>
                      <td className="py-2.5 px-3 tabular-nums">{l.remote_count} / {l.imported_count} / {l.updated_count}</td>
                      <td className="py-2.5 pl-3 text-right"><StatusBadge status={l.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <Modal open={Boolean(importModalInteg)} onClose={() => setImportModalInteg(null)} title="Import Proyek Supabase" maxWidth="max-w-xl">
        {loadingRemote ? (
          <LoadingState label="Mengambil daftar proyek dari Supabase Management API..." />
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs">
              <span>{remoteProjects.length} proyek tersedia</span>
              <button
                type="button"
                className="font-semibold text-[var(--brand-primary)] hover:underline"
                onClick={() =>
                  setSelectedRefs(
                    selectedRefs.length === remoteProjects.length ? [] : remoteProjects.map((r) => r.project_ref)
                  )
                }
              >
                {selectedRefs.length === remoteProjects.length ? 'Hapus Pilihan' : 'Select All'}
              </button>
            </div>
            <ul className="divide-y divide-[var(--border-color)] max-h-72 overflow-y-auto border border-[var(--border-color)] rounded-lg">
              {remoteProjects.map((rp) => (
                <li key={rp.project_ref} className="p-3 flex items-center justify-between gap-3 text-xs">
                  <label className="flex items-center gap-2.5 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      checked={selectedRefs.includes(rp.project_ref)}
                      onChange={() =>
                        setSelectedRefs((prev) =>
                          prev.includes(rp.project_ref)
                            ? prev.filter((x) => x !== rp.project_ref)
                            : [...prev, rp.project_ref]
                        )
                      }
                    />
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{rp.project_name}</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">{rp.project_ref} ({rp.region})</div>
                    </div>
                  </label>
                  <StatusBadge status={rp.remote_status === 'ACTIVE_HEALTHY' ? 'healthy' : 'paused'}>{rp.remote_status}</StatusBadge>
                </li>
              ))}
            </ul>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setImportModalInteg(null)}>Batal</Button>
              <Button loading={connecting} disabled={selectedRefs.length === 0} onClick={handleImport}>
                Import Selected ({selectedRefs.length})
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
