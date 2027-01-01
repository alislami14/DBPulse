import { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Table2, RefreshCw, ShieldCheck, KeyRound, ChevronLeft, ChevronRight, Trash2, FlaskConical } from 'lucide-react';
import { dbpulseApi } from '../services/dbpulseApi.js';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { Button } from '../components/common/Button.jsx';
import { Modal } from '../components/common/Modal.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { FeatureHelpButton } from '../components/common/FeatureHelpButton.jsx';
import { LoadingState, ErrorState } from '../components/common/States.jsx';
import { formatNumber } from '../utils/format.js';

function formatCellPreview(val) {
  if (val === null || val === undefined) return 'null';
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (typeof val === 'object') {
    const str = JSON.stringify(val);
    return str.length > 60 ? `${str.slice(0, 60)}...` : str;
  }
  const str = String(val);
  return str.length > 60 ? `${str.slice(0, 60)}...` : str;
}

export function TableExplorerPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { addToast } = useToast();
  const isDemo = Boolean(user?.is_demo);

  const [projects, setProjects] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState(searchParams.get('projectId') || '');
  const [explorerMeta, setExplorerMeta] = useState(null);
  const [selectedTable, setSelectedTable] = useState('');
  const [tableData, setTableData] = useState(null);
  const [limit, setLimit] = useState(20);
  const [offset, setOffset] = useState(0);
  const [loadingTables, setLoadingTables] = useState(true);
  const [loadingRows, setLoadingRows] = useState(false);
  const [error, setError] = useState('');

  const [explorerKeyInput, setExplorerKeyInput] = useState('');
  const [savingKey, setSavingKey] = useState(false);
  const [cellModal, setCellModal] = useState(null);

  useEffect(() => {
    dbpulseApi
      .listProjects({ page: 1, pageSize: 100 })
      .then((res) => {
        const list = res.rows || [];
        setProjects(list);
        if (!selectedProjectId && list.length > 0) {
          setSelectedProjectId(list[0].id);
        }
      })
      .catch(() => {});
  }, [selectedProjectId]);

  const loadTables = useCallback(async () => {
    if (!selectedProjectId) {
      setLoadingTables(false);
      return;
    }
    setLoadingTables(true);
    setError('');
    setSelectedTable('');
    setTableData(null);
    setOffset(0);
    try {
      const res = await dbpulseApi.listExplorerTables(selectedProjectId);
      setExplorerMeta(res);
      if (res.explorerConfigured && (res.tables || []).length > 0) {
        setSelectedTable(res.tables[0].table_name);
      }
    } catch (err) {
      setError(err?.message || 'Gagal memuat daftar tabel.');
    } finally {
      setLoadingTables(false);
    }
  }, [selectedProjectId]);

  useEffect(() => {
    loadTables();
  }, [loadTables]);

  const loadRows = useCallback(async () => {
    if (!selectedProjectId || !selectedTable || !explorerMeta?.explorerConfigured) return;
    setLoadingRows(true);
    setError('');
    try {
      const res = await dbpulseApi.previewTableRows(selectedProjectId, selectedTable, { limit, offset });
      setTableData(res);
    } catch (err) {
      setError(err?.message || 'Gagal membaca baris tabel.');
      setTableData(null);
    } finally {
      setLoadingRows(false);
    }
  }, [selectedProjectId, selectedTable, limit, offset, explorerMeta?.explorerConfigured]);

  useEffect(() => {
    loadRows();
  }, [loadRows]);

  const handleSaveKey = async (e) => {
    e.preventDefault();
    if (!selectedProjectId) return;
    setSavingKey(true);
    try {
      await dbpulseApi.saveExplorerCredential(selectedProjectId, explorerKeyInput.trim());
      setExplorerKeyInput('');
      addToast({ type: 'success', title: 'Disimpan Aman', message: 'Explorer Key dienkripsi AES-256-GCM di backend.' });
      await loadTables();
    } catch (err) {
      addToast({ type: 'error', title: 'Gagal Menyimpan', message: err?.message || 'Terjadi kesalahan.' });
    } finally {
      setSavingKey(false);
    }
  };

  const handleClearKey = async () => {
    if (!selectedProjectId) return;
    setSavingKey(true);
    try {
      await dbpulseApi.saveExplorerCredential(selectedProjectId, '');
      addToast({ type: 'success', title: 'Dihapus', message: 'Explorer Key telah dihapus dari DBPulse.' });
      await loadTables();
    } catch (err) {
      addToast({ type: 'error', title: 'Gagal Menghapus', message: err?.message || 'Terjadi kesalahan.' });
    } finally {
      setSavingKey(false);
    }
  };

  const totalCount = tableData?.totalCount;
  const hasPrev = offset > 0;
  const hasNext = totalCount !== null && totalCount !== undefined
    ? offset + limit < totalCount
    : (tableData?.rows?.length || 0) === limit;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-[24px] sm:text-[26px] font-semibold tracking-tight text-[var(--text-primary)]">
              Table Explorer
            </h1>
            <FeatureHelpButton featureKey="explorer" />
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-0.5">
            Preview baris tabel khusus administrator (strict read-only). Kolom password, token, dan secret otomatis disensor.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Pilih proyek database"
            value={selectedProjectId}
            onChange={(e) => {
              const id = e.target.value;
              setSelectedProjectId(id);
              setSearchParams(id ? { projectId: id } : {});
            }}
            className="min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs sm:text-sm"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.project_name}</option>
            ))}
          </select>
          <Button variant="secondary" size="md" onClick={() => (selectedTable ? loadRows() : loadTables())}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Muat Ulang
          </Button>
        </div>
      </div>

      {isDemo && (
        <div className="rounded-xl border border-[var(--status-warning)]/30 bg-[var(--status-warning-bg)] px-4 py-3 flex items-start gap-2.5 text-xs text-[var(--text-primary)]">
          <FlaskConical className="h-4 w-4 mt-0.5 shrink-0 text-[var(--status-warning)]" aria-hidden="true" />
          <p className="leading-relaxed">
            Menyimpan kunci akses Table Explorer (<code>service_role</code>) dinonaktifkan pada akun Demo demi keamanan bersama. Daftar akun pribadi gratis untuk memeriksa tabel database Anda secara read-only.
          </p>
        </div>
      )}

      {/* Security & Source Banner */}
      {explorerMeta && (
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 text-[var(--brand-text)] shrink-0" aria-hidden="true" />
            <span className="text-[var(--text-muted)]">
              Mode akses:{' '}
              <strong className="text-[var(--text-primary)]">
                {explorerMeta.credentialSource === 'self_db'
                  ? 'Database Internal DBPulse (Otomatis)'
                  : explorerMeta.credentialSource === 'explorer_key'
                    ? `Explorer Key Terenkripsi (${explorerMeta.explorerKeyMasked})`
                    : explorerMeta.credentialSource === 'postgres'
                      ? 'PostgreSQL READ ONLY Transaction'
                      : 'Belum Dikonfigurasi (Opt-In)'}
              </strong>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={explorerMeta.explorerConfigured ? 'healthy' : 'warning'}>
              {explorerMeta.explorerConfigured ? 'Read-Only Siap' : 'Perlu Kredensial'}
            </StatusBadge>
            {explorerMeta.credentialSource === 'explorer_key' && (
              <Button size="sm" variant="ghost" loading={savingKey} onClick={handleClearKey} className="text-[var(--status-danger)]">
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Hapus Key
              </Button>
            )}
          </div>
        </div>
      )}

      {loadingTables ? (
        <LoadingState label="Memuat daftar tabel proyek..." />
      ) : !explorerMeta?.explorerConfigured ? (
        <form onSubmit={handleSaveKey} className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 space-y-4 max-w-2xl">
          <div className="flex items-center gap-2 font-display text-[17px] font-semibold">
            <KeyRound className="h-4 w-4 text-[var(--brand-text)]" aria-hidden="true" />
            Aktifkan Table Explorer untuk {explorerMeta?.project?.project_name}
          </div>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Untuk melihat isi baris tabel dari proyek Supabase lain (yang dilindungi RLS), masukkan <strong>Secret / service_role key</strong> proyek tersebut. Key akan dienkripsi dengan <strong>AES-256-GCM</strong> di server DBPulse dan hanya dipakai untuk permintaan <code className="font-mono-num">GET</code> read-only. Anda dapat menghapusnya kapan saja.
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="password"
              required
              value={explorerKeyInput}
              onChange={(e) => setExplorerKeyInput(e.target.value)}
              placeholder="sb_secret_... atau service_role key"
              className="flex-1 min-h-[42px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3.5 text-sm font-mono-num"
            />
            <Button type="submit" loading={savingKey}>Simpan Terenkripsi</Button>
          </div>
        </form>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-4">
          {/* Tables List */}
          <aside className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3 h-fit max-h-[640px] overflow-y-auto">
            <div className="px-2 pb-2 mb-1 border-b border-[var(--border-color)] text-[11px] font-semibold text-[var(--text-secondary)]">
              Tabel Public ({explorerMeta.tables.length})
            </div>
            {explorerMeta.tables.length === 0 ? (
              <p className="px-2 py-4 text-xs text-[var(--text-secondary)]">
                Belum ada daftar tabel. Jalankan Pindai di halaman Data Activity terlebih dahulu.
              </p>
            ) : (
              <ul className="space-y-1">
                {explorerMeta.tables.map((t) => {
                  const active = selectedTable === t.table_name;
                  return (
                    <li key={t.table_name}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTable(t.table_name);
                          setOffset(0);
                        }}
                        className={`w-full flex items-center justify-between gap-2 min-h-[38px] px-2.5 rounded-[10px] text-left text-xs transition-colors ${
                          active
                            ? 'bg-[var(--brand-tint)] text-[var(--brand-text)] font-semibold'
                            : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <Table2 className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
                          <span className="font-mono-num truncate">{t.table_name}</span>
                        </span>
                        {t.live_rows !== null && (
                          <span className="font-mono-num text-[10px] text-[var(--text-secondary)] shrink-0">
                            {formatNumber(t.live_rows)}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>

          {/* Rows Preview Grid */}
          <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] min-w-0 flex flex-col">
            <div className="p-4 border-b border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-[16px] font-semibold text-[var(--text-primary)] font-mono-num">
                  {selectedTable || 'Pilih tabel'}
                </h2>
                <p className="text-xs text-[var(--text-secondary)] font-mono-num mt-0.5">
                  {totalCount !== null && totalCount !== undefined
                    ? `Total ${formatNumber(totalCount)} baris · Menampilkan ${offset + 1} - ${offset + (tableData?.rows?.length || 0)}`
                    : `${tableData?.rows?.length || 0} baris dimuat`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Jumlah baris per halaman"
                  value={limit}
                  onChange={(e) => { setLimit(Number(e.target.value)); setOffset(0); }}
                  className="min-h-[36px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-2.5 text-xs font-mono-num"
                >
                  <option value={20}>20 baris</option>
                  <option value={50}>50 baris</option>
                </select>
              </div>
            </div>

            {error ? (
              <div className="p-4"><ErrorState message={error} onRetry={loadRows} /></div>
            ) : loadingRows ? (
              <LoadingState label={`Membaca tabel ${selectedTable}...`} />
            ) : !tableData || tableData.rows.length === 0 ? (
              <div className="p-10 text-center text-xs text-[var(--text-secondary)]">
                Tabel ini belum memiliki baris data.
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)] bg-[var(--bg-app)]/60">
                        {tableData.columns.map((col) => (
                          <th key={col} className="py-2.5 px-3 font-mono-num font-semibold whitespace-nowrap">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-color)]">
                      {tableData.rows.map((row, idx) => (
                        <tr key={row.id || idx} className="hover:bg-[var(--bg-subtle)]/50 transition-colors">
                          {tableData.columns.map((col) => {
                            const val = row[col];
                            const isRedacted = val === '[REDACTED]';
                            return (
                              <td key={col} className="py-2.5 px-3 font-mono-num whitespace-nowrap max-w-[260px] truncate">
                                {isRedacted ? (
                                  <span className="px-1.5 py-0.5 rounded bg-[var(--status-warning-bg)] text-[var(--status-warning)] text-[10px] font-semibold">
                                    [REDACTED]
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setCellModal({ column: col, value: val })}
                                    className="text-left text-[var(--text-primary)] hover:text-[var(--brand-text)] truncate max-w-[240px] block"
                                    title="Klik untuk melihat isi lengkap"
                                  >
                                    {formatCellPreview(val)}
                                  </button>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="p-4 border-t border-[var(--border-color)] flex items-center justify-between gap-2">
                  <span className="font-mono-num text-xs text-[var(--text-secondary)]">
                    Offset: {offset}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button variant="secondary" size="sm" disabled={!hasPrev} onClick={() => setOffset(Math.max(0, offset - limit))}>
                      <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      Sebelumnya
                    </Button>
                    <Button variant="secondary" size="sm" disabled={!hasNext} onClick={() => setOffset(offset + limit)}>
                      Berikutnya
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* Cell Detail Modal */}
      <Modal
        open={Boolean(cellModal)}
        onClose={() => setCellModal(null)}
        title={`Nilai Kolom: ${cellModal?.column || ''}`}
        maxWidth="max-w-lg"
      >
        <pre className="p-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] text-xs font-mono-num whitespace-pre-wrap break-all max-h-96 overflow-y-auto text-[var(--text-primary)]">
          {cellModal?.value === null || cellModal?.value === undefined
            ? 'null'
            : typeof cellModal?.value === 'object'
              ? JSON.stringify(cellModal.value, null, 2)
              : String(cellModal?.value)}
        </pre>
      </Modal>
    </div>
  );
}
