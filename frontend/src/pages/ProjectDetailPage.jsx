import { useState, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, Play, KeyRound, RefreshCw, Copy, Check, Table2 } from 'lucide-react';
import { dbpulseApi } from '../services/dbpulseApi.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { ResponseTimeChart } from '../components/charts/Charts.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { FeatureHelpButton } from '../components/common/FeatureHelpButton.jsx';
import { Button } from '../components/common/Button.jsx';
import { ProjectModal } from '../components/forms/ProjectModal.jsx';
import { LoadingState, ErrorState } from '../components/common/States.jsx';
import { formatJakartaDateTime, formatMs, formatInterval, formatNumber } from '../utils/format.js';

export function ProjectDetailPage() {
  const { id } = useParams();
  const { addToast } = useToast();
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [scanningStats, setScanningStats] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await dbpulseApi.getProject(id);
      setDetail(res);
    } catch (err) {
      setError(err?.message || 'Gagal memuat detail proyek.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleManualCheck = async () => {
    setChecking(true);
    try {
      const res = await dbpulseApi.checkProject(id);
      addToast({
        type: res.result.healthStatus === 'healthy' ? 'success' : 'error',
        title: 'Pemeriksaan Selesai',
        message: `Status: ${res.result.healthStatus} (${formatMs(res.result.responseTimeMs)})`,
      });
      await load();
    } catch (err) {
      addToast({ type: 'error', title: 'Gagal', message: err.message });
    } finally {
      setChecking(false);
    }
  };

  const handleScanDataActivity = async () => {
    setScanningStats(true);
    try {
      const res = await dbpulseApi.scanDataActivity(id);
      const item = res?.results?.[0];
      if (item?.supported) {
        addToast({
          type: 'success',
          title: 'Statistik Tabel Diperbarui',
          message: item.baselineCreated
            ? `Baseline awal dibuat untuk ${item.tablesScanned} tabel.`
            : `${item.tablesScanned} tabel dipindai, ${item.deltasDetected} perubahan terdeteksi.`,
        });
      } else {
        addToast({
          type: 'warning',
          title: 'RPC Belum Terpasang',
          message: 'Jalankan SQL dbpulse_table_stats di SQL Editor proyek ini terlebih dahulu.',
        });
      }
      await load();
    } catch (err) {
      addToast({ type: 'error', title: 'Gagal Memindai', message: err?.message || 'Gagal memindai data tabel.' });
    } finally {
      setScanningStats(false);
    }
  };

  const handleCopySql = async () => {
    const sql = detail?.tableStatsSetupSql || '';
    if (!sql) return;
    try {
      await navigator.clipboard.writeText(sql);
      setCopiedSql(true);
      addToast({ type: 'success', title: 'SQL Disalin', message: 'Tempel dan jalankan di SQL Editor proyek ini.' });
      setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      addToast({ type: 'error', title: 'Gagal Menyalin', message: 'Salin manual dari kotak kode.' });
    }
  };

  const handleSaveEdit = async (form) => {
    setSaving(true);
    try {
      await dbpulseApi.updateProject(id, form);
      setEditOpen(false);
      addToast({ type: 'success', title: 'Disimpan', message: 'Perubahan proyek dan kredensial tersimpan.' });
      await load();
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState label="Memuat detail proyek..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  const p = detail?.project;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link to="/projects" className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-surface)]">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="font-display text-[22px] sm:text-[24px] font-semibold tracking-tight truncate">{p.project_name}</h1>
              <FeatureHelpButton featureKey="projectDetail" />
              <StatusBadge status={p.current_health_status} />
            </div>
            <p className="font-mono-num text-xs text-[var(--text-secondary)] truncate">{p.project_url}</p>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2">
          <Link to={`/explorer?projectId=${p.id}`} className="col-span-2 sm:col-span-1">
            <Button variant="secondary" size="sm" className="w-full sm:w-auto">
              <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
              Table Explorer
            </Button>
          </Link>
          <Button variant="secondary" size="sm" onClick={() => setEditOpen(true)}>
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            Edit & Credential
          </Button>
          <Button size="sm" loading={checking} onClick={handleManualCheck}>
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            Manual Check
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5">
          <div className="text-[var(--text-secondary)]">Response Time</div>
          <div className="mt-2 font-mono-num text-2xl font-semibold">{formatMs(p.last_response_time_ms)}</div>
        </div>
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5">
          <div className="text-[var(--text-secondary)]">Last Successful Check</div>
          <div className="mt-2 font-mono-num text-sm font-semibold">{formatJakartaDateTime(p.last_successful_check_at)}</div>
        </div>
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5">
          <div className="text-[var(--text-secondary)]">Next Scheduled Check</div>
          <div className="mt-2 font-mono-num text-sm font-semibold">{formatJakartaDateTime(p.next_check_at)}</div>
        </div>
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5">
          <div className="text-[var(--text-secondary)]">Credential Status</div>
          <div className="mt-2 flex items-center gap-2">
            <StatusBadge status={p.credential?.credential_status} />
            <span className="font-mono-num text-[11px] text-[var(--text-secondary)] truncate">{p.credential?.api_key_masked || p.credential?.db_url_masked || '-'}</span>
          </div>
        </div>
      </div>

      <ResponseTimeChart data={detail?.responseChart || []} dataKey="responseTimeMs" title="Response Time History (ms)" />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-[22px]">
          <h2 className="font-display text-[16px] font-semibold mb-3">Monitoring History</h2>
          {(detail?.logs || []).length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">Belum ada riwayat pemeriksaan.</p>
          ) : (
            <>
              <div className="md:hidden divide-y divide-[var(--border-color)] max-h-80 overflow-y-auto">
                {detail.logs.map((l) => (
                  <div key={l.id} className="py-2.5 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge status={l.health_status} />
                      <span className="font-mono-num text-[11px] font-medium">{formatMs(l.response_time_ms)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                      <span className="tabular-nums">{formatJakartaDateTime(l.checked_at)}</span>
                      <span className="capitalize">{l.trigger_source}</span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="hidden md:block overflow-x-auto max-h-80">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)]">
                      <th className="py-2 pr-2">Waktu</th>
                      <th className="py-2 px-2">Status</th>
                      <th className="py-2 px-2">Response</th>
                      <th className="py-2 pl-2 text-right">Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-color)]">
                    {detail.logs.map((l) => (
                      <tr key={l.id}>
                        <td className="py-2 pr-2 tabular-nums text-[var(--text-secondary)]">{formatJakartaDateTime(l.checked_at)}</td>
                        <td className="py-2 px-2"><StatusBadge status={l.health_status} /></td>
                        <td className="py-2 px-2 tabular-nums">{formatMs(l.response_time_ms)}</td>
                        <td className="py-2 pl-2 text-right capitalize">{l.trigger_source}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-[22px] space-y-4">
          <div>
            <h2 className="font-display text-[16px] font-semibold mb-2">Informasi Proyek</h2>
            <dl className="grid grid-cols-2 gap-2.5 text-xs">
              <div><dt className="text-[var(--text-secondary)]">Reference</dt><dd className="font-mono-num font-medium mt-0.5">{p.project_ref}</dd></div>
              <div><dt className="text-[var(--text-secondary)]">Environment</dt><dd className="font-medium capitalize mt-0.5">{p.environment}</dd></div>
              <div><dt className="text-[var(--text-secondary)]">Check Mode</dt><dd className="font-mono-num font-medium mt-0.5">{p.check_mode}</dd></div>
              <div><dt className="text-[var(--text-secondary)]">Interval</dt><dd className="font-mono-num font-medium mt-0.5">{formatInterval(p.interval_minutes)}</dd></div>
            </dl>
          </div>
          <div className="pt-3 border-t border-[var(--border-color)]">
            <h2 className="font-display text-[16px] font-semibold mb-2">Error & Warning Logs</h2>
            {(detail?.errorLogs || []).length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">Tidak ada error atau warning terbaru.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {detail.errorLogs.slice(0, 8).map((e) => (
                  <li key={e.id} className="p-2.5 rounded-lg bg-[var(--bg-subtle)]">
                    <div className="flex justify-between gap-2">
                      <StatusBadge status={e.health_status} />
                      <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">{formatJakartaDateTime(e.checked_at)}</span>
                    </div>
                    <p className="mt-1 text-[var(--text-primary)]">{e.error_message || '-'}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-[22px] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="font-display text-[16px] font-semibold">Aktivitas Data Tabel</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Deteksi perubahan baris agregat (<code className="font-mono text-[11px]">pg_stat_user_tables</code>) tanpa membaca isi data pribadi pengguna.
            </p>
          </div>
          <Button variant="secondary" size="sm" loading={scanningStats} onClick={handleScanDataActivity}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Pindai Data Tabel
          </Button>
        </div>

        {(detail?.tableSnapshots || []).length === 0 ? (
          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <p className="text-xs text-[var(--text-secondary)]">
                Belum ada snapshot tabel untuk proyek ini. Pasang fungsi read-only <code className="font-mono text-[11px]">dbpulse_table_stats()</code> di SQL Editor proyek Supabase target lalu klik Pindai Data Tabel.
              </p>
              <Button variant="secondary" size="sm" onClick={handleCopySql}>
                {copiedSql ? <Check className="h-3.5 w-3.5 text-[var(--status-success)]" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                {copiedSql ? 'Disalin' : 'Salin SQL'}
              </Button>
            </div>
            <pre className="p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[11px] font-mono overflow-x-auto leading-relaxed">
              {detail?.tableStatsSetupSql || ''}
            </pre>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <h3 className="text-xs font-semibold text-[var(--text-secondary)] mb-2">Snapshot Tabel ({detail.tableSnapshots.length})</h3>
              <div className="md:hidden divide-y divide-[var(--border-color)] max-h-64 overflow-y-auto">
                {detail.tableSnapshots.map((s) => (
                  <div key={`${s.schema_name}.${s.table_name}`} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-mono font-medium truncate">{s.table_name}</div>
                      <div className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                        Ins {formatNumber(s.total_inserts)} · Upd {formatNumber(s.total_updates)} · Del {formatNumber(s.total_deletes)}
                      </div>
                    </div>
                    <span className="font-mono-num font-semibold shrink-0">{formatNumber(s.live_rows)}</span>
                  </div>
                ))}
              </div>
              <div className="hidden md:block overflow-x-auto max-h-64">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)]">
                      <th className="py-2 pr-2">Tabel</th>
                      <th className="py-2 px-2 text-right">Baris</th>
                      <th className="py-2 px-2 text-right">Ins / Upd / Del</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-color)]">
                    {detail.tableSnapshots.map((s) => (
                      <tr key={`${s.schema_name}.${s.table_name}`}>
                        <td className="py-2 pr-2 font-mono text-xs">{s.table_name}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{formatNumber(s.live_rows)}</td>
                        <td className="py-2 px-2 text-right tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
                          {formatNumber(s.total_inserts)} / {formatNumber(s.total_updates)} / {formatNumber(s.total_deletes)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-[var(--text-secondary)] mb-2">Perubahan Terbaru</h3>
              {(detail?.dataActivityEvents || []).length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)] py-2">
                  Baseline awal sudah tersimpan. Perubahan insert, update, atau delete akan tampil di sini pada pemindaian berikutnya.
                </p>
              ) : (
                <>
                  <div className="md:hidden divide-y divide-[var(--border-color)] max-h-64 overflow-y-auto">
                    {detail.dataActivityEvents.map((ev) => (
                      <div key={ev.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-mono font-medium truncate">{ev.table_name}</div>
                          <div className="tabular-nums text-[11px] text-[var(--text-secondary)]">{formatJakartaDateTime(ev.detected_at)}</div>
                        </div>
                        <div className="font-mono-num shrink-0 whitespace-nowrap">
                          <span className="text-[var(--status-success)] font-medium">+{ev.inserts_delta}</span>{' '}
                          <span className="text-[var(--text-secondary)]">~{ev.updates_delta}</span>{' '}
                          <span className="text-[var(--status-warning)]">-{ev.deletes_delta}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="hidden md:block overflow-x-auto max-h-64">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)]">
                          <th className="py-2 pr-2">Waktu</th>
                          <th className="py-2 px-2">Tabel</th>
                          <th className="py-2 pl-2 text-right">Delta</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-color)]">
                        {detail.dataActivityEvents.map((ev) => (
                          <tr key={ev.id}>
                            <td className="py-2 pr-2 tabular-nums text-[var(--text-secondary)] whitespace-nowrap">{formatJakartaDateTime(ev.detected_at)}</td>
                            <td className="py-2 px-2 font-mono text-xs">{ev.table_name}</td>
                            <td className="py-2 pl-2 text-right tabular-nums whitespace-nowrap">
                              <span className="text-[var(--status-success)] font-medium">+{ev.inserts_delta}</span>{' '}
                              <span className="text-[var(--text-secondary)]">~{ev.updates_delta}</span>{' '}
                              <span className="text-[var(--status-warning)]">-{ev.deletes_delta}</span>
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
        )}
      </div>

      <ProjectModal open={editOpen} onClose={() => setEditOpen(false)} initialData={p} onSave={handleSaveEdit} submitting={saving} />
    </div>
  );
}
