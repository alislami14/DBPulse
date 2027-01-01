import { useState, useEffect, useCallback } from 'react';
import { Play, Pause, RotateCcw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { dbpulseApi } from '../services/dbpulseApi.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { Button } from '../components/common/Button.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { FeatureHelpButton } from '../components/common/FeatureHelpButton.jsx';
import { LoadingState, ErrorState } from '../components/common/States.jsx';
import { formatJakartaDateTime, formatMs } from '../utils/format.js';

export function MonitoringPage() {
  const { addToast } = useToast();
  const [projects, setProjects] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [m, l] = await Promise.all([dbpulseApi.listMonitoring(), dbpulseApi.monitoringLogs({ page: 1, pageSize: 20 })]);
      setProjects(m.projects || []);
      setLogs(l.rows || []);
    } catch (err) {
      setError(err?.message || 'Gagal memuat monitoring.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const runAction = async (fn, successMsg) => {
    setBusy(true);
    try {
      await fn();
      addToast({ type: 'success', title: 'Selesai', message: successMsg });
      await load();
    } catch (err) {
      addToast({ type: 'error', title: 'Gagal', message: err.message });
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingState label="Memuat status monitoring..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-[24px] sm:text-[26px] font-semibold tracking-tight text-[var(--text-primary)]">Monitoring</h1>
            <FeatureHelpButton featureKey="monitoring" />
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-0.5">Pemeriksaan read-only langsung ke database target. Request gagal tidak pernah diasumsikan sebagai paused tanpa verifikasi Management API.</p>
        </div>
        <div className="grid grid-cols-3 sm:flex sm:flex-wrap gap-2">
          <Button size="sm" loading={busy} onClick={() => runAction(() => dbpulseApi.runAllMonitoring(), 'Pemeriksaan seluruh proyek aktif selesai.')}>
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            Run All
          </Button>
          <Button size="sm" variant="secondary" loading={busy} onClick={() => runAction(() => dbpulseApi.pauseMonitoring(), 'Seluruh monitoring dijeda.')}>
            <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            Pause All
          </Button>
          <Button size="sm" variant="secondary" loading={busy} onClick={() => runAction(() => dbpulseApi.resumeMonitoring(), 'Seluruh monitoring dilanjutkan.')}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Resume All
          </Button>
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)] overflow-hidden">
        {/* Mobile Card List */}
        <div className="md:hidden divide-y divide-[var(--border-color)]">
          {projects.length === 0 ? (
            <p className="p-6 text-center text-xs text-[var(--text-secondary)]">Belum ada proyek yang dimonitor.</p>
          ) : projects.map((p) => (
            <div key={p.id} className="p-4 space-y-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link to={`/projects/${p.id}`} className="font-semibold text-sm text-[var(--text-primary)] hover:text-[var(--brand-text)] block truncate">
                    {p.project_name}
                  </Link>
                  {p.last_error_message && (
                    <div className="text-[11px] text-[var(--status-danger)] mt-0.5 line-clamp-2">{p.last_error_message}</div>
                  )}
                </div>
                <StatusBadge status={p.current_health_status} />
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px] bg-[var(--bg-subtle)]/70 rounded-xl p-2.5">
                <div>
                  <span className="text-[var(--text-secondary)] block">Mode / HTTP</span>
                  <span className="font-mono-num font-medium">{p.check_mode} · {p.last_http_status || '-'}</span>
                </div>
                <div>
                  <span className="text-[var(--text-secondary)] block">Response</span>
                  <span className="font-mono-num font-medium">{formatMs(p.last_response_time_ms)}</span>
                </div>
                <div className="col-span-2">
                  <span className="text-[var(--text-secondary)] block">Last Checked</span>
                  <span className="font-mono-num text-[var(--text-muted)]">{formatJakartaDateTime(p.last_checked_at)}</span>
                </div>
              </div>
              <Button size="sm" variant="secondary" loading={busy} className="w-full" onClick={() => runAction(() => dbpulseApi.checkProject(p.id), `Check ${p.project_name} selesai.`)}>
                Check Sekarang
              </Button>
            </div>
          ))}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)]">
                <th className="py-3 px-4">Proyek</th>
                <th className="py-3 px-3">Mode</th>
                <th className="py-3 px-3">Health</th>
                <th className="py-3 px-3">HTTP</th>
                <th className="py-3 px-3">Response</th>
                <th className="py-3 px-3">Last Checked</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-color)]">
              {projects.length === 0 ? (
                <tr><td colSpan={7} className="p-6 text-center text-[var(--text-secondary)]">Belum ada proyek yang dimonitor.</td></tr>
              ) : projects.map((p) => (
                <tr key={p.id} className="hover:bg-[var(--bg-subtle)]/50 transition-colors">
                  <td className="py-3 px-4">
                    <Link to={`/projects/${p.id}`} className="font-semibold hover:text-[var(--brand-text)]">{p.project_name}</Link>
                    {p.last_error_message && <div className="text-[11px] text-[var(--status-danger)] truncate max-w-xs">{p.last_error_message}</div>}
                  </td>
                  <td className="py-3 px-3 font-mono-num text-[var(--text-secondary)]">{p.check_mode}</td>
                  <td className="py-3 px-3"><StatusBadge status={p.current_health_status} /></td>
                  <td className="py-3 px-3 font-mono-num">{p.last_http_status || '-'}</td>
                  <td className="py-3 px-3 font-mono-num">{formatMs(p.last_response_time_ms)}</td>
                  <td className="py-3 px-3 font-mono-num text-[var(--text-secondary)]">{formatJakartaDateTime(p.last_checked_at)}</td>
                  <td className="py-3 px-4 text-right">
                    <Button size="sm" variant="secondary" loading={busy} onClick={() => runAction(() => dbpulseApi.checkProject(p.id), `Check ${p.project_name} selesai.`)}>Check</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-[22px] shadow-[var(--shadow-card)]">
        <h2 className="font-display text-[16px] font-semibold mb-3">Log Pemeriksaan Terbaru</h2>
        {/* Mobile Log Cards */}
        <div className="md:hidden divide-y divide-[var(--border-color)]">
          {logs.length === 0 ? (
            <p className="py-4 text-center text-xs text-[var(--text-secondary)]">Belum ada log pemeriksaan.</p>
          ) : logs.map((l) => (
            <div key={l.id} className="py-3 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--text-primary)] truncate">{l.projects?.project_name || '-'}</span>
                <StatusBadge status={l.health_status} />
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-num text-[11px] text-[var(--text-secondary)]">
                <span>{formatJakartaDateTime(l.checked_at)}</span>
                <span>{formatMs(l.response_time_ms)}</span>
                <span>Retry {l.attempts}x</span>
              </div>
              {l.error_message && <p className="text-[11px] text-[var(--status-danger)]">{l.error_message}</p>}
            </div>
          ))}
        </div>

        {/* Desktop Log Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)]">
                <th className="py-2 pr-3">Waktu</th>
                <th className="py-2 px-3">Proyek</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3">Response</th>
                <th className="py-2 px-3">Retry</th>
                <th className="py-2 pl-3">Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-color)]">
              {logs.length === 0 ? (
                <tr><td colSpan={6} className="p-4 text-center text-[var(--text-secondary)]">Belum ada log pemeriksaan.</td></tr>
              ) : logs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 pr-3 font-mono-num text-[var(--text-secondary)]">{formatJakartaDateTime(l.checked_at)}</td>
                  <td className="py-2.5 px-3 font-medium">{l.projects?.project_name || '-'}</td>
                  <td className="py-2.5 px-3"><StatusBadge status={l.health_status} /></td>
                  <td className="py-2.5 px-3 font-mono-num">{formatMs(l.response_time_ms)}</td>
                  <td className="py-2.5 px-3 font-mono-num">{l.attempts}x</td>
                  <td className="py-2 pl-3 text-[var(--text-secondary)] truncate max-w-xs">{l.error_message || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
