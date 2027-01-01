import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Play, Edit3, Trash2, Power, Database } from 'lucide-react';
import { dbpulseApi } from '../services/dbpulseApi.js';
import { useDebounce } from '../hooks/useDebounce.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { ProjectModal } from '../components/forms/ProjectModal.jsx';
import { Modal } from '../components/common/Modal.jsx';
import { Button } from '../components/common/Button.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { FeatureHelpButton } from '../components/common/FeatureHelpButton.jsx';
import { Pagination } from '../components/common/Pagination.jsx';
import { EmptyState, LoadingState, ErrorState } from '../components/common/States.jsx';
import { formatJakartaDateTime, formatMs } from '../utils/format.js';

export function ProjectsPage() {
  const { addToast } = useToast();
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search, 300);
  const [statusFilter, setStatusFilter] = useState('');
  const [envFilter, setEnvFilter] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ rows: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedIds, setSelectedIds] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await dbpulseApi.listProjects({
        search: debounced,
        status: statusFilter,
        environment: envFilter,
        page,
        pageSize: 15,
      });
      setData(res);
      setSelectedIds([]);
    } catch (err) {
      setError(err?.message || 'Gagal memuat daftar proyek.');
    } finally {
      setLoading(false);
    }
  }, [debounced, statusFilter, envFilter, page]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async (form) => {
    setSubmitting(true);
    try {
      if (editing) {
        await dbpulseApi.updateProject(editing.id, form);
        addToast({ type: 'success', title: 'Diperbarui', message: `Proyek "${form.project_name}" disimpan.` });
      } else {
        await dbpulseApi.createProject(form);
        addToast({ type: 'success', title: 'Ditambahkan', message: `Proyek "${form.project_name}" ditambahkan.` });
      }
      setModalOpen(false);
      setEditing(null);
      await load();
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheck = async (p) => {
    setBusyId(p.id);
    try {
      const res = await dbpulseApi.checkProject(p.id);
      addToast({
        type: res.result.healthStatus === 'healthy' ? 'success' : 'error',
        title: `Check: ${p.project_name}`,
        message: `Status: ${res.result.healthStatus} (${formatMs(res.result.responseTimeMs)})`,
      });
      await load();
    } catch (err) {
      addToast({ type: 'error', title: 'Check Gagal', message: err.message });
    } finally {
      setBusyId(null);
    }
  };

  const handleToggle = async (p) => {
    setBusyId(p.id);
    try {
      await dbpulseApi.updateProject(p.id, { monitoring_enabled: !p.monitoring_enabled });
      await load();
    } catch (err) {
      addToast({ type: 'error', title: 'Gagal', message: err.message });
    } finally {
      setBusyId(null);
    }
  };

  const handleBulk = async (action) => {
    if (selectedIds.length === 0) return;
    setSubmitting(true);
    try {
      await dbpulseApi.bulkProjects(selectedIds, action);
      addToast({ type: 'success', title: 'Bulk Action Selesai', message: `${selectedIds.length} proyek diproses (${action}).` });
      await load();
    } catch (err) {
      addToast({ type: 'error', title: 'Bulk Action Gagal', message: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSubmitting(true);
    try {
      await dbpulseApi.deleteProject(deleteTarget.id);
      addToast({ type: 'success', title: 'Dihapus dari DBPulse', message: 'Proyek asli Supabase tidak terpengaruh.' });
      setDeleteTarget(null);
      await load();
    } catch (err) {
      addToast({ type: 'error', title: 'Gagal Menghapus', message: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const toggleAll = () => {
    if (selectedIds.length === data.rows.length) setSelectedIds([]);
    else setSelectedIds(data.rows.map((r) => r.id));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-[24px] sm:text-[26px] font-semibold tracking-tight text-[var(--text-primary)]">Projects</h1>
            <FeatureHelpButton featureKey="projects" />
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-0.5">Kelola seluruh proyek Supabase target beserta status koneksi dan jadwal monitoring.</p>
        </div>
        <Button onClick={() => { setEditing(null); setModalOpen(true); }}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Project
        </Button>
      </div>

      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]">
        <div className="p-4 border-b border-[var(--border-color)] grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Cari nama, ref, atau grup..."
              className="w-full min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] pl-9 pr-3 text-sm"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 text-sm"
          >
            <option value="">Semua Status</option>
            <option value="healthy">Healthy</option>
            <option value="warning">Warning</option>
            <option value="unreachable">Unreachable</option>
            <option value="paused">Paused</option>
            <option value="unknown">Unknown</option>
            <option value="disabled">Disabled</option>
          </select>
          <select
            value={envFilter}
            onChange={(e) => { setEnvFilter(e.target.value); setPage(1); }}
            className="min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 text-sm"
          >
            <option value="">Semua Environment</option>
            <option value="production">Production</option>
            <option value="staging">Staging</option>
            <option value="development">Development</option>
          </select>
        </div>

        {selectedIds.length > 0 && (
          <div className="px-4 py-2.5 bg-[var(--brand-tint)] border-b border-[var(--border-color)] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--brand-text)]">{selectedIds.length} proyek dipilih</span>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" disabled={submitting} onClick={() => handleBulk('check')}>Check Now</Button>
              <Button size="sm" variant="secondary" disabled={submitting} onClick={() => handleBulk('enable')}>Enable</Button>
              <Button size="sm" variant="secondary" disabled={submitting} onClick={() => handleBulk('disable')}>Disable</Button>
              <Button size="sm" variant="danger" disabled={submitting} onClick={() => handleBulk('delete')}>Delete</Button>
            </div>
          </div>
        )}

        {loading ? (
          <LoadingState label="Memuat proyek..." />
        ) : error ? (
          <div className="p-4"><ErrorState message={error} onRetry={load} /></div>
        ) : data.rows.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={Database}
              title="Belum ada proyek Supabase"
              description="Tambahkan proyek secara manual atau import otomatis melalui halaman Supabase Integration."
              action={<Button onClick={() => { setEditing(null); setModalOpen(true); }}>Tambah Proyek Pertama</Button>}
            />
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)]">
                    <th className="py-3 px-4 w-10">
                      <input type="checkbox" checked={selectedIds.length === data.rows.length && data.rows.length > 0} onChange={toggleAll} aria-label="Pilih semua proyek" />
                    </th>
                    <th className="py-3 px-3">Project</th>
                    <th className="py-3 px-3">Env / Method</th>
                    <th className="py-3 px-3">Health</th>
                    <th className="py-3 px-3">Response</th>
                    <th className="py-3 px-3">Last Checked</th>
                    <th className="py-3 px-3">Next Check</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-color)]">
                  {data.rows.map((p) => (
                    <tr key={p.id} className="hover:bg-[var(--bg-subtle)]/50">
                      <td className="py-3 px-4">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(p.id)}
                          onChange={() => setSelectedIds((prev) => prev.includes(p.id) ? prev.filter((id) => id !== p.id) : [...prev, p.id])}
                          aria-label={`Pilih ${p.project_name}`}
                        />
                      </td>
                      <td className="py-3.5 px-3">
                        <Link to={`/projects/${p.id}`} className="font-semibold text-[var(--text-primary)] hover:text-[var(--brand-text)]">
                          {p.project_name}
                        </Link>
                        <div className="font-mono-num text-[11px] text-[var(--text-secondary)]">{p.project_ref}</div>
                      </td>
                      <td className="py-3.5 px-3 capitalize text-[var(--text-secondary)]">
                        <div>{p.environment}</div>
                        <div className="text-[11px]">{p.connection_method}</div>
                      </td>
                      <td className="py-3.5 px-3"><StatusBadge status={p.current_health_status} /></td>
                      <td className="py-3.5 px-3 font-mono-num">{formatMs(p.last_response_time_ms)}</td>
                      <td className="py-3.5 px-3 font-mono-num text-[var(--text-secondary)]">{formatJakartaDateTime(p.last_checked_at)}</td>
                      <td className="py-3.5 px-3 font-mono-num text-[var(--text-secondary)]">{formatJakartaDateTime(p.next_check_at)}</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <Button size="sm" variant="secondary" loading={busyId === p.id} onClick={() => handleCheck(p)} aria-label={`Check ${p.project_name}`}>
                            <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => handleToggle(p)} aria-label="Toggle monitoring" title={p.monitoring_enabled ? 'Disable Monitoring' : 'Enable Monitoring'}>
                            <Power className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => { setEditing(p); setModalOpen(true); }} aria-label="Edit proyek">
                            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(p)} aria-label="Hapus proyek" className="text-[var(--status-danger)]">
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-[var(--border-color)]">
              {data.rows.map((p) => (
                <div key={p.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <Link to={`/projects/${p.id}`} className="font-semibold text-sm text-[var(--text-primary)]">{p.project_name}</Link>
                    <StatusBadge status={p.current_health_status} />
                  </div>
                  <div className="font-mono-num text-xs text-[var(--text-secondary)] flex flex-wrap gap-x-3 gap-y-1">
                    <span>{p.project_ref}</span>
                    <span>{formatMs(p.last_response_time_ms)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="secondary" loading={busyId === p.id} onClick={() => handleCheck(p)}>Manual Check</Button>
                    <Button size="sm" variant="ghost" onClick={() => { setEditing(p); setModalOpen(true); }}>Edit</Button>
                    <Button size="sm" variant="ghost" className="text-[var(--status-danger)] ml-auto" onClick={() => setDeleteTarget(p)}>Hapus</Button>
                  </div>
                </div>
              ))}
            </div>

            <div className="px-4 pb-4">
              <Pagination page={page} pageSize={15} total={data.total} onPageChange={setPage} />
            </div>
          </>
        )}
      </div>

      <ProjectModal open={modalOpen} onClose={() => { setModalOpen(false); setEditing(null); }} initialData={editing} onSave={handleSave} submitting={submitting} />

      <Modal open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} title="Hapus Proyek dari DBPulse">
        <p className="text-xs text-[var(--text-secondary)] mb-4">
          Menghapus <strong className="text-[var(--text-primary)]">{deleteTarget?.project_name}</strong> hanya menghapus konfigurasi & log di DBPulse. Proyek asli di Supabase tidak akan dihapus.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteTarget(null)}>Batal</Button>
          <Button variant="danger" loading={submitting} onClick={handleDelete}>Hapus dari DBPulse</Button>
        </div>
      </Modal>
    </div>
  );
}
