import { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { FeatureHelpButton } from '../components/common/FeatureHelpButton.jsx';
import {
  TableProperties,
  PlusSquare,
  PencilLine,
  Trash2,
  RefreshCw,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  Webhook,
  KeyRound,
  Send,
} from 'lucide-react';
import { dbpulseApi } from '../services/dbpulseApi.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { MetricCard } from '../components/dashboard/MetricCard.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { Button } from '../components/common/Button.jsx';
import { Pagination } from '../components/common/Pagination.jsx';
import { LoadingState, ErrorState } from '../components/common/States.jsx';
import { formatJakartaDateTime, formatNumber } from '../utils/format.js';

function getApiBase() {
  const configured = import.meta.env.VITE_API_URL;
  if (configured && /^https?:\/\//i.test(configured)) return configured.replace(/\/+$/, '');
  return window.location.origin;
}

export function DataActivityPage() {
  const { addToast } = useToast();
  const setupRef = useRef(null);

  const [activeTab, setActiveTab] = useState('stats');

  // Table stats state
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [projectId, setProjectId] = useState('');
  const [range, setRange] = useState('24h');
  const [page, setPage] = useState(1);
  const [scanningAll, setScanningAll] = useState(false);
  const [scanningId, setScanningId] = useState('');
  const [showSetup, setShowSetup] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  // Webhook real-time state
  const [webhookProjectId, setWebhookProjectId] = useState('');
  const [webhookConfig, setWebhookConfig] = useState(null);
  const [generatedSecret, setGeneratedSecret] = useState('');
  const [webhookEventFilter, setWebhookEventFilter] = useState('');
  const [webhookPage, setWebhookPage] = useState(1);
  const [webhookData, setWebhookData] = useState({ rows: [], total: 0 });
  const [webhookLoading, setWebhookLoading] = useState(false);
  const [webhookBusy, setWebhookBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await dbpulseApi.getDataActivity({
        projectId,
        range,
        page,
        pageSize: 20,
      });
      setData(res);
      if (!webhookProjectId && res?.projectCoverage?.length > 0) {
        setWebhookProjectId(res.projectCoverage[0].project_id);
      }
    } catch (err) {
      setError(err?.message || 'Gagal memuat data aktivitas tabel.');
    } finally {
      setLoading(false);
    }
  }, [projectId, range, page, webhookProjectId]);

  const loadWebhooks = useCallback(async () => {
    setWebhookLoading(true);
    try {
      const evRes = await dbpulseApi.listWebhookEvents({
        projectId: webhookProjectId,
        eventType: webhookEventFilter,
        page: webhookPage,
        pageSize: 20,
      });
      setWebhookData(evRes);
      if (webhookProjectId) {
        const cfg = await dbpulseApi.getWebhookConfig(webhookProjectId);
        setWebhookConfig(cfg);
      } else {
        setWebhookConfig(null);
      }
    } catch (err) {
      addToast({ type: 'error', title: 'Gagal Memuat Webhook', message: err?.message || 'Terjadi kesalahan.' });
    } finally {
      setWebhookLoading(false);
    }
  }, [webhookProjectId, webhookEventFilter, webhookPage, addToast]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (activeTab === 'webhooks') {
      loadWebhooks();
    }
  }, [activeTab, loadWebhooks]);

  const handleScan = async (targetProjectId = '') => {
    if (targetProjectId) setScanningId(targetProjectId);
    else setScanningAll(true);

    try {
      const res = await dbpulseApi.scanDataActivity(targetProjectId);
      const list = res?.results || [];
      const activeCount = list.filter((r) => r.supported).length;
      const missingRpcCount = list.filter((r) => r.reason === 'rpc_not_installed').length;
      const deltaTables = list.reduce((sum, r) => sum + Number(r.deltasDetected || 0), 0);
      const baselineCount = list.filter((r) => r.baselineCreated).length;

      let msg = `${activeCount} proyek aktif dipindai, ${deltaTables} perubahan tabel terdeteksi.`;
      if (baselineCount > 0) msg += ` Baseline awal dibuat untuk ${baselineCount} proyek.`;
      if (missingRpcCount > 0) msg += ` ${missingRpcCount} proyek belum memasang SQL RPC.`;

      addToast({
        type: activeCount > 0 ? 'success' : 'warning',
        title: 'Pemindaian Selesai',
        message: msg,
      });
      await load();
    } catch (err) {
      addToast({ type: 'error', title: 'Gagal Memindai', message: err?.message || 'Terjadi kesalahan saat memindai.' });
    } finally {
      setScanningAll(false);
      setScanningId('');
    }
  };

  const copyText = async (text, tag, successMsg) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(tag);
      addToast({ type: 'success', title: 'Disalin', message: successMsg });
      setTimeout(() => setCopiedKey(''), 2000);
    } catch {
      addToast({ type: 'error', title: 'Gagal Menyalin', message: 'Salin manual dari kotak teks.' });
    }
  };

  const handleCopySql = async () => {
    const sql = data?.setupSql || '';
    if (!sql) return;
    try {
      await navigator.clipboard.writeText(sql);
      setCopiedSql(true);
      addToast({ type: 'success', title: 'SQL Disalin', message: 'Tempel dan jalankan di SQL Editor proyek Supabase target.' });
      setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      addToast({ type: 'error', title: 'Gagal Menyalin', message: 'Salin manual dari kotak kode di bawah.' });
    }
  };

  const handleGenerateSecret = async () => {
    if (!webhookProjectId) return;
    setWebhookBusy(true);
    try {
      const res = await dbpulseApi.generateWebhookSecret(webhookProjectId);
      setGeneratedSecret(res.secret);
      setWebhookConfig({
        project: res.project,
        hasSecret: true,
        secretMasked: res.secretMasked,
        ingestPath: res.ingestPath,
        headerName: res.headerName,
      });
      addToast({
        type: 'success',
        title: 'Webhook Secret Siap',
        message: 'Salin secret sekarang. Secret hanya ditampilkan sekali.',
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Gagal Membuat Secret', message: err?.message || 'Terjadi kesalahan.' });
    } finally {
      setWebhookBusy(false);
    }
  };

  const handleSendTestWebhook = async () => {
    if (!webhookProjectId) return;
    setWebhookBusy(true);
    try {
      await dbpulseApi.sendTestWebhook(webhookProjectId);
      addToast({ type: 'success', title: 'Test Event Masuk', message: 'Event uji coba tersanitasi berhasil dicatat.' });
      await loadWebhooks();
    } catch (err) {
      addToast({ type: 'error', title: 'Gagal Mengirim Test', message: err?.message || 'Terjadi kesalahan.' });
    } finally {
      setWebhookBusy(false);
    }
  };

  const openSetupGuide = () => {
    setShowSetup(true);
    setTimeout(() => {
      setupRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const summary = data?.summary || {};
  const coverage = data?.projectCoverage || [];
  const events = data?.events || [];
  const snapshots = data?.snapshots || [];
  const fullIngestUrl = webhookConfig?.ingestPath ? `${getApiBase()}${webhookConfig.ingestPath}` : '';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-[24px] sm:text-[26px] font-semibold tracking-tight text-[var(--text-primary)]">
              Aktivitas Data
            </h1>
            <FeatureHelpButton featureKey="dataActivity" />
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-0.5">
            Pantau perubahan baris tabel secara agregat maupun event data masuk real-time via Supabase Database Webhook.
          </p>
        </div>
        {activeTab === 'stats' ? (
          <Button size="sm" loading={scanningAll} onClick={() => handleScan('')}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Pindai Semua Proyek
          </Button>
        ) : (
          <Button size="sm" variant="secondary" loading={webhookLoading} onClick={loadWebhooks}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Muat Ulang Feed
          </Button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-[var(--border-color)] pb-3 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('stats')}
          className={`inline-flex items-center gap-2 min-h-[38px] px-4 rounded-[10px] text-xs border whitespace-nowrap transition-colors ${
            activeTab === 'stats'
              ? 'bg-[var(--brand-tint)] text-[var(--brand-text)] border-[var(--hero-border)] font-semibold'
              : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] font-medium'
          }`}
        >
          <TableProperties className="h-3.5 w-3.5" aria-hidden="true" />
          Statistik Tabel
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('webhooks')}
          className={`inline-flex items-center gap-2 min-h-[38px] px-4 rounded-[10px] text-xs border whitespace-nowrap transition-colors ${
            activeTab === 'webhooks'
              ? 'bg-[var(--brand-tint)] text-[var(--brand-text)] border-[var(--hero-border)] font-semibold'
              : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] font-medium'
          }`}
        >
          <Webhook className="h-3.5 w-3.5" aria-hidden="true" />
          Webhook Real-Time
        </button>
      </div>

      {activeTab === 'webhooks' ? (
        <div className="space-y-5">
          {/* Webhook Configuration */}
          <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-[22px] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="font-display text-[17px] font-semibold text-[var(--text-primary)]">Konfigurasi Webhook Proyek</h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Endpoint terverifikasi dengan secret per proyek (AES-256-GCM). Kolom sensitif seperti password dan token otomatis disensor.
                </p>
              </div>
              <select
                aria-label="Pilih proyek webhook"
                value={webhookProjectId}
                onChange={(e) => {
                  setWebhookProjectId(e.target.value);
                  setGeneratedSecret('');
                  setWebhookPage(1);
                }}
                className="min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 text-xs"
              >
                {coverage.map((c) => (
                  <option key={c.project_id} value={c.project_id}>{c.project_name}</option>
                ))}
              </select>
            </div>

            {webhookConfig && (
              <div className="space-y-3.5 pt-2">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
                  <div className="p-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] space-y-1.5">
                    <div className="text-[var(--text-secondary)] font-medium">Endpoint URL (POST)</div>
                    <div className="flex items-center gap-2">
                      <code className="font-mono-num text-[11px] text-[var(--text-primary)] truncate flex-1">{fullIngestUrl}</code>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => copyText(fullIngestUrl, 'url', 'URL webhook disalin.')}
                      >
                        {copiedKey === 'url' ? <Check className="h-3.5 w-3.5 text-[var(--status-success)]" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                      </Button>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] space-y-1.5">
                    <div className="text-[var(--text-secondary)] font-medium">
                      Header Rahasia: <code className="font-mono-num text-[var(--text-primary)]">x-dbpulse-webhook-secret</code>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num text-[11px] text-[var(--text-primary)]">
                        {webhookConfig.hasSecret ? `Tersimpan: ${webhookConfig.secretMasked}` : 'Belum dibuat'}
                      </span>
                      <StatusBadge status={webhookConfig.hasSecret ? 'healthy' : 'warning'}>
                        {webhookConfig.hasSecret ? 'Aktif' : 'Belum Aktif'}
                      </StatusBadge>
                    </div>
                  </div>
                </div>

                {generatedSecret && (
                  <div className="p-4 rounded-xl border border-[var(--hero-border)] bg-[var(--brand-tint)] space-y-2 text-xs">
                    <div className="font-semibold text-[var(--brand-text)]">Secret Baru (Hanya Ditampilkan Sekali):</div>
                    <div className="flex items-center gap-2">
                      <code className="font-mono-num text-xs text-[var(--text-primary)] bg-[var(--bg-surface)] px-3 py-2 rounded-lg border border-[var(--border-color)] flex-1 truncate">
                        {generatedSecret}
                      </code>
                      <Button size="sm" onClick={() => copyText(generatedSecret, 'sec', 'Webhook secret disalin.')}>
                        {copiedKey === 'sec' ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                        Salin
                      </Button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" loading={webhookBusy} onClick={handleGenerateSecret}>
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                    {webhookConfig.hasSecret ? 'Putar Secret Baru' : 'Buat Webhook Secret'}
                  </Button>
                  <Button size="sm" variant="secondary" loading={webhookBusy} onClick={handleSendTestWebhook}>
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    Kirim Test Event
                  </Button>
                </div>

                <div className="p-3.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-color)] text-xs text-[var(--text-secondary)] space-y-1">
                  <div className="font-semibold text-[var(--text-primary)]">Cara Pasang di Supabase Target (3 Langkah):</div>
                  <ol className="list-decimal list-inside space-y-0.5 leading-relaxed">
                    <li>Deploy backend DBPulse ke server publik (agar Supabase bisa mengirim HTTP POST).</li>
                    <li>Di proyek Supabase target, buka <strong>Database &rarr; Webhooks &rarr; Create a new hook</strong>, pilih tabel & event (<code className="font-mono-num">INSERT / UPDATE / DELETE</code>).</li>
                    <li>Masukkan URL di atas dan tambahkan HTTP Header <code className="font-mono-num">x-dbpulse-webhook-secret</code> berisi secret Anda.</li>
                  </ol>
                </div>
              </div>
            )}
          </section>

          {/* Live Webhook Event Feed */}
          <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]">
            <div className="p-4 border-b border-[var(--border-color)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="font-display text-[17px] font-semibold text-[var(--text-primary)]">Feed Event Real-Time</h2>
                <p className="text-xs text-[var(--text-secondary)]">{webhookData.total} event tercatat (tersanitasi).</p>
              </div>
              <select
                aria-label="Filter tipe event webhook"
                value={webhookEventFilter}
                onChange={(e) => { setWebhookEventFilter(e.target.value); setWebhookPage(1); }}
                className="min-h-[38px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 text-xs"
              >
                <option value="">Semua Tipe</option>
                <option value="INSERT">INSERT</option>
                <option value="UPDATE">UPDATE</option>
                <option value="DELETE">DELETE</option>
                <option value="CUSTOM">CUSTOM</option>
              </select>
            </div>

            {webhookLoading ? (
              <LoadingState label="Memuat event webhook..." />
            ) : webhookData.rows.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--text-secondary)]">
                Belum ada event webhook diterima. Klik <strong>Kirim Test Event</strong> di atas untuk menguji alur penyimpanan & sensor data sensitif.
              </div>
            ) : (
              <>
                <ul className="divide-y divide-[var(--border-color)]">
                  {webhookData.rows.map((ev) => {
                    const summaryEntries = Object.entries(ev.summary || {}).slice(0, 6);
                    return (
                      <li key={ev.id} className="p-4 space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <StatusBadge status={ev.event_type === 'INSERT' ? 'healthy' : ev.event_type === 'DELETE' ? 'danger' : 'warning'}>
                              {ev.event_type}
                            </StatusBadge>
                            <span className="font-semibold text-[var(--text-primary)]">{ev.project?.project_name || '-'}</span>
                            <code className="font-mono-num text-[11px] px-2 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-muted)]">
                              {ev.schema_name}.{ev.table_name}
                            </code>
                            {ev.source === 'dbpulse_test' && (
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-secondary)]">TEST</span>
                            )}
                          </div>
                          <span className="font-mono-num text-[11px] text-[var(--text-secondary)]">{formatJakartaDateTime(ev.received_at)}</span>
                        </div>
                        {summaryEntries.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {summaryEntries.map(([k, v]) => (
                              <span
                                key={k}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--bg-app)] border border-[var(--border-color)] font-mono-num text-[11px] max-w-full"
                              >
                                <span className="text-[var(--text-secondary)]">{k}:</span>
                                <span className={v === '[REDACTED]' ? 'text-[var(--status-warning)] font-semibold' : 'text-[var(--text-primary)] truncate max-w-[180px]'}>
                                  {v === null ? 'null' : String(v)}
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <div className="px-4 pb-4">
                  <Pagination page={webhookPage} pageSize={20} total={webhookData.total} onPageChange={setWebhookPage} />
                </div>
              </>
            )}
          </section>
        </div>
      ) : loading && !data ? (
        <LoadingState label="Memuat statistik aktivitas tabel..." />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <>
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <MetricCard label="Tabel Terpantau" value={formatNumber(summary.tablesMonitored)} icon={TableProperties} />
            <MetricCard label="Insert Masuk" value={formatNumber(summary.inserts)} icon={PlusSquare} tone={(summary.inserts || 0) > 0 ? 'success' : 'default'} />
            <MetricCard label="Update Terdeteksi" value={formatNumber(summary.updates)} icon={PencilLine} />
            <MetricCard label="Delete Terdeteksi" value={formatNumber(summary.deletes)} icon={Trash2} tone={(summary.deletes || 0) > 0 ? 'warning' : 'default'} />
          </section>

          {/* Project Coverage */}
          <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-[22px] shadow-[var(--shadow-card)] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="font-display text-[17px] font-semibold text-[var(--text-primary)]">Cakupan Proyek</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  {summary.activeProjects || 0} dari {coverage.length} proyek sudah mengaktifkan RPC <code className="font-mono text-[11px]">dbpulse_table_stats</code>.
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={openSetupGuide}>
                Panduan SQL RPC
              </Button>
            </div>

            {coverage.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">Belum ada proyek terdaftar di DBPulse.</p>
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)]">
                        <th className="py-2.5 pr-3">Proyek</th>
                        <th className="py-2.5 px-3">Status RPC</th>
                        <th className="py-2.5 px-3">Tabel</th>
                        <th className="py-2.5 px-3">Total Baris</th>
                        <th className="py-2.5 px-3">Delta Periode</th>
                        <th className="py-2.5 px-3">Snapshot Terakhir</th>
                        <th className="py-2.5 pl-3 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-color)]">
                      {coverage.map((c) => (
                        <tr key={c.project_id}>
                          <td className="py-2.5 pr-3">
                            <Link to={`/projects/${c.project_id}`} className="font-semibold text-[var(--text-primary)] hover:text-[var(--brand-text)]">
                              {c.project_name}
                            </Link>
                            <div className="text-[11px] text-[var(--text-secondary)] font-mono-num">{c.project_ref}</div>
                          </td>
                          <td className="py-2.5 px-3">
                            <StatusBadge status={c.rpc_installed ? 'healthy' : 'warning'}>
                              {c.rpc_installed ? 'Aktif' : 'Perlu SQL RPC'}
                            </StatusBadge>
                          </td>
                          <td className="py-2.5 px-3 font-mono-num">{formatNumber(c.table_count)}</td>
                          <td className="py-2.5 px-3 font-mono-num">{formatNumber(c.total_live_rows)}</td>
                          <td className="py-2.5 px-3 font-mono-num whitespace-nowrap">
                            <span className="text-[var(--status-success)] font-medium">+{c.inserts_in_range}</span>
                            <span className="text-[var(--text-secondary)] mx-1.5">~{c.updates_in_range}</span>
                            <span className="text-[var(--status-warning)]">-{c.deletes_in_range}</span>
                          </td>
                          <td className="py-2.5 px-3 font-mono-num text-[var(--text-secondary)] whitespace-nowrap">
                            {formatJakartaDateTime(c.last_captured_at)}
                          </td>
                          <td className="py-2.5 pl-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              {!c.rpc_installed && (
                                <Button variant="secondary" size="sm" onClick={openSetupGuide}>
                                  Setup SQL
                                </Button>
                              )}
                              <Button
                                variant="secondary"
                                size="sm"
                                loading={scanningId === c.project_id}
                                onClick={() => handleScan(c.project_id)}
                                aria-label={`Pindai ${c.project_name}`}
                              >
                                Pindai
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="grid grid-cols-1 gap-3 md:hidden">
                  {coverage.map((c) => (
                    <div key={c.project_id} className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] p-3.5 space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link to={`/projects/${c.project_id}`} className="font-semibold text-[var(--text-primary)] truncate block">
                            {c.project_name}
                          </Link>
                          <div className="text-[11px] text-[var(--text-secondary)] font-mono-num">{c.project_ref}</div>
                        </div>
                        <StatusBadge status={c.rpc_installed ? 'healthy' : 'warning'}>
                          {c.rpc_installed ? 'Aktif' : 'Perlu SQL RPC'}
                        </StatusBadge>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div>
                          <span className="text-[var(--text-secondary)]">Tabel / Baris:</span>{' '}
                          <span className="font-medium font-mono-num">{c.table_count} / {formatNumber(c.total_live_rows)}</span>
                        </div>
                        <div className="text-right font-mono-num">
                          <span className="text-[var(--status-success)] font-medium">+{c.inserts_in_range}</span>{' '}
                          <span className="text-[var(--text-secondary)]">~{c.updates_in_range}</span>{' '}
                          <span className="text-[var(--status-warning)]">-{c.deletes_in_range}</span>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-color)]">
                        <span className="text-[11px] text-[var(--text-secondary)] font-mono-num">{formatJakartaDateTime(c.last_captured_at)}</span>
                        <div className="flex items-center gap-2">
                          {!c.rpc_installed && (
                            <Button variant="secondary" size="sm" onClick={openSetupGuide}>SQL</Button>
                          )}
                          <Button variant="secondary" size="sm" loading={scanningId === c.project_id} onClick={() => handleScan(c.project_id)}>
                            Pindai
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>

          {/* Detected Changes */}
          <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]">
            <div className="p-4 border-b border-[var(--border-color)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="font-display text-[17px] font-semibold text-[var(--text-primary)]">Perubahan Data Terdeteksi</h2>
                <p className="text-xs text-[var(--text-secondary)]">Delta yang dihitung antar snapshot statistik tabel yang valid.</p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  aria-label="Filter proyek"
                  value={projectId}
                  onChange={(e) => { setProjectId(e.target.value); setPage(1); }}
                  className="min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 text-xs"
                >
                  <option value="">Semua Proyek</option>
                  {coverage.map((c) => (
                    <option key={c.project_id} value={c.project_id}>{c.project_name}</option>
                  ))}
                </select>
                <select
                  aria-label="Filter periode"
                  value={range}
                  onChange={(e) => { setRange(e.target.value); setPage(1); }}
                  className="min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 text-xs"
                >
                  <option value="24h">24 Jam</option>
                  <option value="7d">7 Hari</option>
                  <option value="30d">30 Hari</option>
                </select>
              </div>
            </div>

            {events.length === 0 ? (
              <div className="p-6 text-center text-xs text-[var(--text-secondary)]">
                Belum ada perubahan data baru pada periode ini. Setelah baseline awal tersimpan, setiap insert, update, atau delete akan muncul di sini pada pemindaian berikutnya.
              </div>
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)]">
                        <th className="py-3 px-4">Waktu (WIB)</th>
                        <th className="py-3 px-3">Proyek</th>
                        <th className="py-3 px-3">Tabel</th>
                        <th className="py-3 px-3 text-right">Insert</th>
                        <th className="py-3 px-3 text-right">Update</th>
                        <th className="py-3 px-3 text-right">Delete</th>
                        <th className="py-3 px-4 text-right">Total Baris</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-color)]">
                      {events.map((ev) => (
                        <tr key={ev.id}>
                          <td className="py-2.5 px-4 font-mono-num text-[var(--text-secondary)] whitespace-nowrap">{formatJakartaDateTime(ev.detected_at)}</td>
                          <td className="py-2.5 px-3">
                            <Link to={`/projects/${ev.project_id}`} className="font-medium text-[var(--text-primary)] hover:text-[var(--brand-text)]">
                              {ev.project_name}
                            </Link>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs">{ev.table_name}</td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-[var(--status-success)] font-medium">+{ev.inserts_delta}</td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-[var(--text-secondary)]">~{ev.updates_delta}</td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-[var(--status-warning)]">-{ev.deletes_delta}</td>
                          <td className="py-2.5 px-4 text-right font-mono-num">{formatNumber(ev.live_rows_after)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="divide-y divide-[var(--border-color)] md:hidden">
                  {events.map((ev) => (
                    <div key={ev.id} className="p-4 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <Link to={`/projects/${ev.project_id}`} className="font-semibold text-[var(--text-primary)] truncate">
                          {ev.project_name}
                        </Link>
                        <span className="text-[11px] text-[var(--text-secondary)] font-mono-num shrink-0">{formatJakartaDateTime(ev.detected_at)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <code className="font-mono text-xs text-[var(--text-secondary)]">{ev.table_name}</code>
                        <div className="font-mono-num whitespace-nowrap">
                          <span className="text-[var(--status-success)] font-medium">+{ev.inserts_delta}</span>{' '}
                          <span className="text-[var(--text-secondary)]">~{ev.updates_delta}</span>{' '}
                          <span className="text-[var(--status-warning)]">-{ev.deletes_delta}</span>
                        </div>
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        Total baris setelah perubahan: <span className="font-mono-num font-medium text-[var(--text-primary)]">{formatNumber(ev.live_rows_after)}</span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="px-4 pb-4">
                  <Pagination page={page} pageSize={20} total={data?.totalEvents || 0} onPageChange={setPage} />
                </div>
              </>
            )}
          </section>

          {/* Table Snapshots */}
          <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-[22px] shadow-[var(--shadow-card)] space-y-3">
            <h2 className="font-display text-[17px] font-semibold text-[var(--text-primary)]">Snapshot Tabel Terpantau</h2>
            {snapshots.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">
                Belum ada snapshot tabel. Jalankan SQL RPC pada proyek target lalu klik Pindai Semua Proyek.
              </p>
            ) : (
              <div className="overflow-x-auto max-h-96">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)]">
                      <th className="py-2 pr-3">Proyek</th>
                      <th className="py-2 px-3">Tabel</th>
                      <th className="py-2 px-3 text-right">Baris Aktif</th>
                      <th className="py-2 px-3 text-right">Total Insert</th>
                      <th className="py-2 px-3 text-right">Total Update</th>
                      <th className="py-2 px-3 text-right">Total Delete</th>
                      <th className="py-2 pl-3 text-right">Diambil (WIB)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-color)]">
                    {snapshots.map((s) => (
                      <tr key={`${s.project_id}-${s.schema_name}-${s.table_name}`}>
                        <td className="py-2 pr-3 whitespace-nowrap font-medium">{s.project_name}</td>
                        <td className="py-2 px-3 font-mono text-xs">{s.table_name}</td>
                        <td className="py-2 px-3 text-right font-mono-num">{formatNumber(s.live_rows)}</td>
                        <td className="py-2 px-3 text-right font-mono-num text-[var(--text-secondary)]">{formatNumber(s.total_inserts)}</td>
                        <td className="py-2 px-3 text-right font-mono-num text-[var(--text-secondary)]">{formatNumber(s.total_updates)}</td>
                        <td className="py-2 px-3 text-right font-mono-num text-[var(--text-secondary)]">{formatNumber(s.total_deletes)}</td>
                        <td className="py-2 pl-3 text-right font-mono-num text-[var(--text-secondary)] whitespace-nowrap">{formatJakartaDateTime(s.captured_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Collapsible SQL RPC Setup Guide */}
          <section ref={setupRef} className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowSetup((v) => !v)}
              aria-expanded={showSetup}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-subtle)] transition-colors"
            >
              <div>
                <h2 className="font-display text-[16px] font-semibold text-[var(--text-primary)]">
                  Setup SQL Read-Only (<code className="font-mono text-xs">dbpulse_table_stats</code>)
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Jalankan 1 kali di SQL Editor setiap proyek Supabase target yang berstatus Perlu SQL RPC.
                </p>
              </div>
              {showSetup ? <ChevronUp className="h-4 w-4 text-[var(--text-secondary)] shrink-0" aria-hidden="true" /> : <ChevronDown className="h-4 w-4 text-[var(--text-secondary)] shrink-0" aria-hidden="true" />}
            </button>
            {showSetup && (
              <div className="px-5 pb-5 pt-2 border-t border-[var(--border-color)] space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-[var(--text-secondary)]">
                  <span>Fungsi ini hanya membaca statistik agregat PostgreSQL (<code className="font-mono text-[11px]">pg_stat_user_tables</code>) dengan <code className="font-mono text-[11px]">SECURITY INVOKER</code> dan <code className="font-mono text-[11px]">SET search_path = ''</code>.</span>
                  <Button variant="secondary" size="sm" onClick={handleCopySql}>
                    {copiedSql ? <Check className="h-3.5 w-3.5 text-[var(--status-success)]" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                    {copiedSql ? 'Disalin' : 'Salin SQL'}
                  </Button>
                </div>
                <pre className="p-4 rounded-lg bg-[var(--bg-app)] border border-[var(--border-color)] text-[11px] font-mono overflow-x-auto leading-relaxed text-[var(--text-primary)]">
                  {data?.setupSql || ''}
                </pre>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
