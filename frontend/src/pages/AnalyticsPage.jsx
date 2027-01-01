import { useState, useEffect, useCallback } from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { dbpulseApi } from '../services/dbpulseApi.js';
import { exportToExcel, exportToPdf } from '../utils/exportService.js';
import { MetricCard } from '../components/dashboard/MetricCard.jsx';
import { ChecksBarChart, ResponseTimeChart, MonitoringActivityChart } from '../components/charts/Charts.jsx';
import { Button } from '../components/common/Button.jsx';
import { FeatureHelpButton } from '../components/common/FeatureHelpButton.jsx';
import { LoadingState, ErrorState } from '../components/common/States.jsx';
import { formatMs, formatNumber } from '../utils/format.js';

export function AnalyticsPage() {
  const [range, setRange] = useState('7d');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [projectId, setProjectId] = useState('');
  const [projects, setProjects] = useState([]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    dbpulseApi.listProjects({ pageSize: 100 }).then((r) => setProjects(r.rows || [])).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await dbpulseApi.getAnalyticsOverview({ range, from, to, projectId });
      setData(res);
    } catch (err) {
      setError(err?.message || 'Gagal memuat analytics.');
    } finally {
      setLoading(false);
    }
  }, [range, from, to, projectId]);

  useEffect(() => {
    load();
  }, [load]);

  const exportCols = [
    { key: 'label', label: 'Periode' },
    { key: 'total', label: 'Total Checks' },
    { key: 'success', label: 'Berhasil' },
    { key: 'failed', label: 'Gagal' },
    { key: 'avgResponseMs', label: 'Avg Response (ms)' },
  ];

  const s = data?.stats || {};

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-[24px] sm:text-[26px] font-semibold tracking-tight text-[var(--text-primary)]">Analytics</h1>
            <FeatureHelpButton featureKey="analytics" />
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-0.5">Performa, tingkat keberhasilan, dan perbandingan kegagalan proyek berbasis data asli.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" disabled={!data?.activitySeries?.length} onClick={() => exportToExcel({ rows: data.activitySeries, columns: exportCols, sheetName: 'Analytics', fileName: 'dbpulse-analytics.xlsx' })}>
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
            Excel
          </Button>
          <Button variant="secondary" size="sm" disabled={!data?.activitySeries?.length} onClick={() => exportToPdf({ title: 'DBPulse Analytics Report', subtitle: `Success Rate: ${s.successRate}% | Avg Response: ${s.avgResponseMs} ms`, columns: exportCols, rows: data.activitySeries, fileName: 'dbpulse-analytics.pdf' })}>
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            PDF
          </Button>
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 flex flex-wrap items-center gap-2.5">
        {['24h', '7d', '14d', '30d', '90d', 'custom'].map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRange(r)}
            className={`min-h-[36px] px-3.5 rounded-[10px] text-xs border transition-colors ${
              range === r
                ? 'bg-[var(--brand-tint)] text-[var(--brand-text)] border-[var(--hero-border)] font-semibold'
                : 'bg-[var(--bg-app)] border-[var(--border-color)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] font-medium'
            }`}
          >
            {r === 'custom' ? 'Custom' : r.toUpperCase()}
          </button>
        ))}
        <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="min-h-[36px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 text-xs ml-auto">
          <option value="">Semua Proyek</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.project_name}</option>)}
        </select>
        {range === 'custom' && (
          <div className="flex gap-2 w-full sm:w-auto">
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="min-h-[36px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-2.5 text-xs" />
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="min-h-[36px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-2.5 text-xs" />
          </div>
        )}
      </div>

      {loading ? (
        <LoadingState label="Menghitung analytics..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
            <MetricCard label="Total Checks" value={formatNumber(s.totalChecks)} />
            <MetricCard label="Success Rate" value={`${s.successRate}%`} tone="success" />
            <MetricCard label="Failure Rate" value={`${s.failureRate}%`} tone={s.failureRate > 0 ? 'danger' : 'default'} />
            <MetricCard label="Avg Response" value={formatMs(s.avgResponseMs)} />
            <MetricCard label="Fastest" value={formatMs(s.fastestResponseMs)} />
            <MetricCard label="Slowest" value={formatMs(s.slowestResponseMs)} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <MonitoringActivityChart data={data?.activitySeries || []} />
            <ResponseTimeChart data={data?.responseSeries || []} />
            <ChecksBarChart data={data?.activitySeries || []} />
            <ChecksBarChart
              title="Project Failure Comparison"
              data={(data?.projectComparison || []).map((c) => ({ label: c.name, success: c.success, failed: c.failed }))}
            />
          </div>
        </>
      )}
    </div>
  );
}
