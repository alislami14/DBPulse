import { useState, useEffect, useCallback } from 'react';
import { Search, FileSpreadsheet, FileText } from 'lucide-react';
import { dbpulseApi } from '../services/dbpulseApi.js';
import { useDebounce } from '../hooks/useDebounce.js';
import { exportToExcel, exportToPdf } from '../utils/exportService.js';
import { Button } from '../components/common/Button.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { FeatureHelpButton } from '../components/common/FeatureHelpButton.jsx';
import { Pagination } from '../components/common/Pagination.jsx';
import { LoadingState, ErrorState } from '../components/common/States.jsx';
import { formatJakartaDateTime } from '../utils/format.js';

const EVENT_TYPES = [
  'project_created',
  'project_updated',
  'project_deleted',
  'monitoring_started',
  'monitoring_stopped',
  'manual_check',
  'automatic_check',
  'check_failed',
  'check_recovered',
  'sync_started',
  'sync_completed',
  'sync_failed',
  'credential_updated',
  'scheduler_updated',
  'data_activity_detected',
  'webhook_received',
];

export function ActivityLogsPage() {
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search, 300);
  const [eventType, setEventType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ rows: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await dbpulseApi.listActivityLogs({ search: debounced, eventType, from, to, page, pageSize: 20 });
      setData(res);
    } catch (err) {
      setError(err?.message || 'Gagal memuat activity logs.');
    } finally {
      setLoading(false);
    }
  }, [debounced, eventType, from, to, page]);

  useEffect(() => {
    load();
  }, [load]);

  const exportCols = [
    { key: 'created_at', label: 'Waktu (WIB)', accessor: (r) => formatJakartaDateTime(r.created_at) },
    { key: 'event_type', label: 'Event' },
    { key: 'status', label: 'Status' },
    { key: 'message', label: 'Pesan' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-[24px] sm:text-[26px] font-semibold tracking-tight text-[var(--text-primary)]">Activity Logs</h1>
            <FeatureHelpButton featureKey="activityLogs" />
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-0.5">Seluruh event operasional tersanitasi tanpa menyimpan secret atau kredensial.</p>
        </div>
        <div className="grid grid-cols-2 sm:flex gap-2">
          <Button variant="secondary" size="sm" disabled={data.rows.length === 0} onClick={() => exportToExcel({ rows: data.rows, columns: exportCols, sheetName: 'ActivityLogs', fileName: 'dbpulse-activity-logs.xlsx' })}>
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
            Excel
          </Button>
          <Button variant="secondary" size="sm" disabled={data.rows.length === 0} onClick={() => exportToPdf({ title: 'DBPulse Activity Logs', subtitle: `Total baris diekspor: ${data.rows.length}`, columns: exportCols, rows: data.rows, fileName: 'dbpulse-activity-logs.pdf' })}>
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            PDF
          </Button>
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]">
        <div className="p-4 border-b border-[var(--border-color)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input type="search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Cari pesan log..." className="w-full min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] pl-9 pr-3 text-sm" />
          </div>
          <select value={eventType} onChange={(e) => { setEventType(e.target.value); setPage(1); }} className="min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 text-sm">
            <option value="">Semua Event</option>
            {EVENT_TYPES.map((ev) => <option key={ev} value={ev}>{ev}</option>)}
          </select>
          <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className="min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 text-sm" />
          <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} className="min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 text-sm" />
        </div>

        {loading ? (
          <LoadingState label="Memuat log aktivitas..." />
        ) : error ? (
          <div className="p-4"><ErrorState message={error} onRetry={load} /></div>
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-[var(--border-color)]">
              {data.rows.length === 0 ? (
                <p className="p-6 text-center text-xs text-[var(--text-secondary)]">Belum ada aktivitas sesuai filter.</p>
              ) : data.rows.map((r) => (
                <div key={r.id} className="p-4 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-num font-semibold text-[var(--text-primary)] truncate">{r.event_type}</span>
                    <StatusBadge status={r.status} />
                  </div>
                  <p className="text-[var(--text-muted)] leading-relaxed">{r.message}</p>
                  <div className="font-mono-num text-[11px] text-[var(--text-secondary)]">{formatJakartaDateTime(r.created_at)}</div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)]">
                    <th className="py-3 px-4">Waktu</th>
                    <th className="py-3 px-3">Event</th>
                    <th className="py-3 px-3">Pesan</th>
                    <th className="py-3 px-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-color)]">
                  {data.rows.length === 0 ? (
                    <tr><td colSpan={4} className="p-6 text-center text-[var(--text-secondary)]">Belum ada aktivitas sesuai filter.</td></tr>
                  ) : data.rows.map((r) => (
                    <tr key={r.id} className="hover:bg-[var(--bg-subtle)]/50 transition-colors">
                      <td className="py-2.5 px-4 font-mono-num text-[var(--text-secondary)] whitespace-nowrap">{formatJakartaDateTime(r.created_at)}</td>
                      <td className="py-2.5 px-3 font-mono-num font-medium whitespace-nowrap">{r.event_type}</td>
                      <td className="py-2.5 px-3 text-[var(--text-muted)]">{r.message}</td>
                      <td className="py-2.5 px-4 text-right"><StatusBadge status={r.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-4 pb-4"><Pagination page={page} pageSize={20} total={data.total} onPageChange={setPage} /></div>
          </>
        )}
      </div>
    </div>
  );
}
