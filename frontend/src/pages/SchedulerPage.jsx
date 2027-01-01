import { useState, useEffect, useCallback } from 'react';
import { Play, Pause, Info } from 'lucide-react';
import { dbpulseApi } from '../services/dbpulseApi.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { Button } from '../components/common/Button.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { FeatureHelpButton } from '../components/common/FeatureHelpButton.jsx';
import { LoadingState, ErrorState } from '../components/common/States.jsx';
import { formatJakartaDateTime, formatInterval } from '../utils/format.js';

const PRESET_INTERVALS = [
  { value: 5, label: '5 menit' },
  { value: 10, label: '10 menit' },
  { value: 15, label: '15 menit' },
  { value: 30, label: '30 menit' },
  { value: 60, label: '1 jam' },
  { value: 180, label: '3 jam' },
  { value: 360, label: '6 jam' },
  { value: 720, label: '12 jam' },
  { value: 1440, label: '24 jam' },
];

export function SchedulerPage() {
  const { addToast } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [jobTab, setJobTab] = useState('upcoming');
  const [intervalMinutes, setIntervalMinutes] = useState(360);
  const [customInterval, setCustomInterval] = useState('');
  const [scope, setScope] = useState('global');
  const [groupName, setGroupName] = useState('Umum');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await dbpulseApi.getScheduler();
      setData(res);
      if (res?.settings?.default_interval_minutes) {
        setIntervalMinutes(res.settings.default_interval_minutes);
      }
    } catch (err) {
      setError(err?.message || 'Gagal memuat scheduler.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSaveSchedule = async (isPaused = false) => {
    setBusy(true);
    try {
      const chosen = customInterval ? Number(customInterval) : Number(intervalMinutes);
      await dbpulseApi.updateScheduler({
        scope,
        groupName: scope === 'group' ? groupName : null,
        intervalMinutes: chosen,
        isPaused,
      });
      addToast({ type: 'success', title: 'Jadwal Disimpan', message: `Interval ${formatInterval(chosen)} (${isPaused ? 'Dijeda' : 'Aktif'}).` });
      await load();
    } catch (err) {
      addToast({ type: 'error', title: 'Gagal', message: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleRunNow = async () => {
    setBusy(true);
    try {
      const res = await dbpulseApi.runSchedulerNow();
      addToast({
        type: 'success',
        title: 'Scheduler Tick Selesai',
        message: `${res.enqueued} dijadwalkan, ${res.processed} diproses, ${res.synced} integrasi disinkronkan.`,
      });
      await load();
    } catch (err) {
      addToast({ type: 'error', title: 'Gagal', message: err.message });
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingState label="Memuat status scheduler dan antrean..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  const list = data?.[jobTab] || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-[24px] sm:text-[26px] font-semibold tracking-tight text-[var(--text-primary)]">Scheduler & Queue</h1>
            <FeatureHelpButton featureKey="scheduler" />
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-0.5">Atur interval otomatis independen dari browser menggunakan worker atau GitHub Actions Cron.</p>
        </div>
        <Button size="sm" loading={busy} onClick={handleRunNow}>
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
          Run Now
        </Button>
      </div>

      <div className="p-4 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-color)] flex items-start gap-2.5 text-xs text-[var(--text-secondary)]">
        <Info className="h-4 w-4 text-[var(--brand-text)] shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          Scheduler DBPulse berjalan di sisi server via <code className="font-semibold">POST /api/scheduler/run</code> (header <code className="font-semibold">X-Scheduler-Secret</code>) dan background worker terpisah. Pada paket gratis (misalnya GitHub Actions Cron), interval minimum 5 menit dan dapat mengalami delay beberapa menit.
        </span>
      </div>

      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-[22px] shadow-[var(--shadow-card)] space-y-4">
        <h2 className="font-display text-[16px] font-semibold">Konfigurasi Jadwal</h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1">Scope</label>
            <select value={scope} onChange={(e) => setScope(e.target.value)} className="w-full min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 text-sm">
              <option value="global">Global Schedule</option>
              <option value="group">Group Schedule</option>
            </select>
          </div>
          {scope === 'group' && (
            <div>
              <label className="block text-xs font-medium mb-1">Nama Group</label>
              <input type="text" value={groupName} onChange={(e) => setGroupName(e.target.value)} className="w-full min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 text-sm" />
            </div>
          )}
          <div>
            <label className="block text-xs font-medium mb-1">Interval Preset</label>
            <select value={intervalMinutes} onChange={(e) => { setIntervalMinutes(Number(e.target.value)); setCustomInterval(''); }} className="w-full min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 text-sm">
              {PRESET_INTERVALS.map((p) => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Custom (menit, min 5)</label>
            <input type="number" min={5} max={10080} value={customInterval} onChange={(e) => setCustomInterval(e.target.value)} placeholder="Opsional" className="w-full min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 text-sm" />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" loading={busy} onClick={() => handleSaveSchedule(false)}>Simpan & Resume</Button>
          <Button size="sm" variant="secondary" loading={busy} onClick={() => handleSaveSchedule(true)}>
            <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            Pause Monitoring
          </Button>
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]">
        <div className="p-3 border-b border-[var(--border-color)] flex items-center gap-2 overflow-x-auto no-scrollbar">
          {[
            { id: 'upcoming', label: `Upcoming (${(data?.upcoming || []).length})` },
            { id: 'pending', label: `Pending (${(data?.pending || []).length})` },
            { id: 'running', label: `Running (${(data?.running || []).length})` },
            { id: 'failed', label: `Failed (${(data?.failed || []).length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setJobTab(t.id)}
              className={`min-h-[40px] sm:min-h-[36px] px-3.5 rounded-[10px] text-xs whitespace-nowrap transition-colors border ${
                jobTab === t.id
                  ? 'bg-[var(--brand-tint)] text-[var(--brand-text)] border-[var(--hero-border)] font-semibold'
                  : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] font-medium'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {list.length === 0 ? (
          <p className="p-6 text-center text-xs text-[var(--text-secondary)]">Tidak ada item pada kategori {jobTab}.</p>
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-[var(--border-color)]">
              {list.map((row) => (
                <div key={row.id} className="p-4 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--text-primary)] truncate">{row.project_name || row.projects?.project_name || '-'}</span>
                    <StatusBadge status={jobTab === 'upcoming' ? row.current_health_status : row.status} />
                  </div>
                  <p className="text-[var(--text-secondary)]">
                    {jobTab === 'upcoming'
                      ? `Tiap ${formatInterval(row.interval_minutes)}`
                      : `Attempt ${row.attempts}/${row.max_attempts}${row.error_message ? ` - ${row.error_message}` : ''}`}
                  </p>
                  <div className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                    {formatJakartaDateTime(jobTab === 'upcoming' ? row.next_check_at : row.scheduled_for || row.finished_at)}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)]">
                    <th className="py-2.5 px-4">Proyek</th>
                    <th className="py-2.5 px-3">Detail</th>
                    <th className="py-2.5 px-3">Waktu</th>
                    <th className="py-2.5 px-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-color)]">
                  {list.map((row) => (
                    <tr key={row.id}>
                      <td className="py-2.5 px-4 font-semibold">{row.project_name || row.projects?.project_name || '-'}</td>
                      <td className="py-2.5 px-3 text-[var(--text-secondary)]">
                        {jobTab === 'upcoming'
                          ? `Tiap ${formatInterval(row.interval_minutes)}`
                          : `Attempt ${row.attempts}/${row.max_attempts}${row.error_message ? ` - ${row.error_message}` : ''}`}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums text-[var(--text-secondary)]">
                        {formatJakartaDateTime(jobTab === 'upcoming' ? row.next_check_at : row.scheduled_for || row.finished_at)}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <StatusBadge status={jobTab === 'upcoming' ? row.current_health_status : row.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
