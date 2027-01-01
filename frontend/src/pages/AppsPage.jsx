import { useState, useEffect, useCallback } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { FeatureHelpButton } from '../components/common/FeatureHelpButton.jsx';
import {
  Plus,
  Search,
  ExternalLink,
  RefreshCw,
  Edit3,
  Trash2,
  Star,
  Database,
  LayoutGrid,
  Sparkles,
  Globe,
  Activity,
} from 'lucide-react';
import { dbpulseApi } from '../services/dbpulseApi.js';
import { useDebounce } from '../hooks/useDebounce.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { AppIcon } from '../components/apps/AppIcon.jsx';
import { Button } from '../components/common/Button.jsx';
import { Modal } from '../components/common/Modal.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { EmptyState, LoadingState, ErrorState } from '../components/common/States.jsx';
import { formatMs, safeExternalUrl } from '../utils/format.js';

const CATEGORY_PRESETS = ['Keuangan', 'Akademik', 'Sosial Media', 'Monitoring', 'Portofolio', 'Produktivitas', 'Umum'];

const EMPTY_FORM = {
  app_url: '',
  app_name: '',
  category: 'Umum',
  description: '',
  project_id: '',
  icon_url: '',
  is_pinned: false,
};

function getHostname(url = '') {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

export function AppsPage() {
  const { refreshHeader } = useOutletContext() || {};
  const { addToast } = useToast();

  const [apps, setApps] = useState([]);
  const [categories, setCategories] = useState([]);
  const [total, setTotal] = useState(0);
  const [projects, setProjects] = useState([]);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);
  const [activeCategory, setActiveCategory] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [resolving, setResolving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [refreshingId, setRefreshingId] = useState('');
  const [checkingId, setCheckingId] = useState('');
  const [checkingAll, setCheckingAll] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [appsRes, projRes] = await Promise.all([
        dbpulseApi.listApps({ search: debouncedSearch, category: activeCategory }),
        dbpulseApi.listProjects({ page: 1, pageSize: 100 }),
      ]);
      setApps(appsRes.rows || []);
      setCategories(appsRes.categories || []);
      setTotal(appsRes.total || 0);
      setProjects(projRes.rows || []);
    } catch (err) {
      setError(err?.message || 'Gagal memuat daftar aplikasi.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, activeCategory]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreateModal = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEditModal = (app) => {
    setEditing(app);
    setForm({
      app_url: app.app_url || '',
      app_name: app.app_name || '',
      category: app.category || 'Umum',
      description: app.description || '',
      project_id: app.project_id || '',
      icon_url: app.icon_url || '',
      is_pinned: Boolean(app.is_pinned),
    });
    setModalOpen(true);
  };

  const handleResolveMeta = async () => {
    const raw = form.app_url.trim();
    if (!raw) return;
    setResolving(true);
    try {
      const meta = await dbpulseApi.resolveAppMeta(raw);
      setForm((prev) => ({
        ...prev,
        icon_url: meta.icon_url || prev.icon_url,
        app_name: prev.app_name || (meta.title ? meta.title.slice(0, 60) : ''),
        description: prev.description || meta.description || '',
      }));
      addToast({
        type: meta.reachable ? 'success' : 'info',
        title: meta.reachable ? 'Ikon & Info Ditemukan' : 'Metadata Parsial',
        message: meta.reachable
          ? `Ikon diambil dari ${meta.domain}.`
          : meta.error || 'Situs tidak merespons penuh, fallback favicon digunakan.',
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Gagal Mengambil Info', message: err?.message || 'Pastikan URL diawali https://' });
    } finally {
      setResolving(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        app_url: form.app_url.trim(),
        app_name: form.app_name.trim(),
        category: form.category.trim() || 'Umum',
        description: form.description.trim(),
        project_id: form.project_id || null,
        icon_url: form.icon_url.trim() || '',
        is_pinned: Boolean(form.is_pinned),
      };
      if (editing) {
        await dbpulseApi.updateApp(editing.id, payload);
        addToast({ type: 'success', title: 'Diperbarui', message: `${payload.app_name || 'Aplikasi'} berhasil disimpan.` });
      } else {
        const res = await dbpulseApi.createApp(payload);
        addToast({ type: 'success', title: 'Ditambahkan', message: `${res.app.app_name} ditambahkan ke My Apps.` });
      }
      setModalOpen(false);
      await load();
      refreshHeader?.();
    } catch (err) {
      addToast({ type: 'error', title: 'Gagal Menyimpan', message: err?.message || 'Terjadi kesalahan.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleTogglePin = async (app) => {
    try {
      await dbpulseApi.updateApp(app.id, { is_pinned: !app.is_pinned });
      addToast({
        type: 'success',
        title: !app.is_pinned ? 'Disematkan' : 'Pin Dilepas',
        message: !app.is_pinned
          ? `${app.app_name} tampil di bagian atas & Dashboard.`
          : `${app.app_name} dilepas dari daftar pin.`,
      });
      await load();
    } catch (err) {
      addToast({ type: 'error', title: 'Gagal', message: err.message });
    }
  };

  const handleRefreshIcon = async (app) => {
    setRefreshingId(app.id);
    try {
      const res = await dbpulseApi.refreshAppIcon(app.id);
      addToast({
        type: res.meta?.reachable ? 'success' : 'info',
        title: 'Ikon Diperbarui',
        message: `Ikon ${app.app_name} diperbarui dari ${getHostname(app.app_url)}.`,
      });
      await load();
    } catch (err) {
      addToast({ type: 'error', title: 'Gagal Refresh Ikon', message: err.message });
    } finally {
      setRefreshingId('');
    }
  };

  const handleCheckUptime = async (app) => {
    setCheckingId(app.id);
    try {
      const res = await dbpulseApi.checkAppUptime(app.id);
      const p = res?.probe;
      addToast({
        type: p?.uptime_status === 'online' ? 'success' : p?.uptime_status === 'degraded' ? 'info' : 'error',
        title: `Uptime: ${app.app_name}`,
        message: p?.uptime_status === 'down'
          ? `Down (${p.last_uptime_error || 'tidak terjangkau'})`
          : `${p?.uptime_status} (HTTP ${p?.last_http_status} · ${formatMs(p?.last_response_time_ms)})`,
      });
      await load();
    } catch (err) {
      addToast({ type: 'error', title: 'Cek Uptime Gagal', message: err?.message || 'Terjadi kesalahan.' });
    } finally {
      setCheckingId('');
    }
  };

  const handleCheckAllUptime = async () => {
    setCheckingAll(true);
    try {
      const res = await dbpulseApi.checkAllAppsUptime();
      addToast({
        type: res.down > 0 ? 'error' : 'success',
        title: 'Pemeriksaan Uptime Selesai',
        message: `${res.online} online, ${res.degraded} lambat, ${res.down} down dari ${res.checked} web.`,
      });
      await load();
    } catch (err) {
      addToast({ type: 'error', title: 'Gagal Cek Semua Web', message: err?.message || 'Terjadi kesalahan.' });
    } finally {
      setCheckingAll(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSubmitting(true);
    try {
      await dbpulseApi.deleteApp(deleteTarget.id);
      addToast({ type: 'success', title: 'Dihapus', message: `${deleteTarget.app_name} dihapus dari daftar My Apps.` });
      setDeleteTarget(null);
      await load();
      refreshHeader?.();
    } catch (err) {
      addToast({ type: 'error', title: 'Gagal Menghapus', message: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-[24px] sm:text-[26px] font-semibold tracking-tight text-[var(--text-primary)]">
              Daftar Aplikasi Web
            </h1>
            <FeatureHelpButton featureKey="apps" />
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-0.5">
            Katalog dan peluncur cepat semua web yang Anda buat, lengkap dengan ikon otomatis dari link masing-masing situs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="lg" loading={checkingAll} disabled={apps.length === 0} onClick={handleCheckAllUptime}>
            {!checkingAll && <Activity className="h-4 w-4" aria-hidden="true" />}
            Cek Semua Web
          </Button>
          <Button size="lg" onClick={openCreateModal}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Tambah Aplikasi
          </Button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="h-4 w-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama aplikasi, domain, kategori, atau database..."
            className="w-full min-h-[42px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] pl-10 pr-3 text-sm text-[var(--text-primary)]"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setActiveCategory('')}
            className={`min-h-[38px] px-3.5 rounded-[10px] text-xs border whitespace-nowrap transition-colors ${
              activeCategory === ''
                ? 'bg-[var(--brand-tint)] text-[var(--brand-text)] border-[var(--hero-border)] font-semibold'
                : 'border-transparent bg-[var(--bg-app)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] font-medium'
            }`}
          >
            Semua ({total})
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={`min-h-[38px] px-3.5 rounded-[10px] text-xs border whitespace-nowrap transition-colors ${
                activeCategory === cat
                  ? 'bg-[var(--brand-tint)] text-[var(--brand-text)] border-[var(--hero-border)] font-semibold'
                  : 'border-transparent bg-[var(--bg-app)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] font-medium'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* App Cards Grid */}
      {loading ? (
        <LoadingState label="Memuat daftar aplikasi web..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : apps.length === 0 ? (
        <EmptyState
          icon={LayoutGrid}
          title={search || activeCategory ? 'Aplikasi tidak ditemukan' : 'Belum ada aplikasi web'}
          description={
            search || activeCategory
              ? 'Coba ubah kata kunci pencarian atau pilih kategori lain.'
              : 'Tambahkan link web Anda untuk otomatis mengambil ikon dan membukanya cepat dari DBPulse.'
          }
          action={!search && !activeCategory && <Button onClick={openCreateModal}>Tambah Aplikasi Pertama</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {apps.map((app) => (
            <article
              key={app.id}
              className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 flex flex-col justify-between gap-4 hover:border-[var(--hero-border)] transition-colors"
            >
              <div className="space-y-3.5">
                <div className="flex items-start gap-3.5">
                  <AppIcon iconUrl={app.icon_url} name={app.app_name} size="md" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="font-display text-[17px] font-semibold text-[var(--text-primary)] truncate">
                        {app.app_name}
                      </h2>
                      <button
                        type="button"
                        onClick={() => handleTogglePin(app)}
                        aria-label={app.is_pinned ? `Lepas pin ${app.app_name}` : `Sematkan ${app.app_name}`}
                        title={app.is_pinned ? 'Disematkan di Dashboard' : 'Sematkan ke Dashboard'}
                        className={`min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg transition-colors shrink-0 ${
                          app.is_pinned
                            ? 'text-[var(--status-warning)] bg-[var(--status-warning-bg)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                        }`}
                      >
                        <Star className={`h-4 w-4 ${app.is_pinned ? 'fill-current' : ''}`} aria-hidden="true" />
                      </button>
                    </div>
                    <div className="font-mono-num text-xs text-[var(--text-secondary)] truncate flex items-center gap-1.5 mt-0.5">
                      <Globe className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
                      <span className="truncate">{getHostname(app.app_url)}</span>
                    </div>
                  </div>
                </div>

                {app.description && (
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed line-clamp-2">
                    {app.description}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge
                    status={
                      app.uptime_status === 'online'
                        ? 'healthy'
                        : app.uptime_status === 'degraded'
                          ? 'warning'
                          : app.uptime_status === 'down'
                            ? 'danger'
                            : 'unknown'
                    }
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <span>
                        {app.uptime_status === 'online'
                          ? 'Online'
                          : app.uptime_status === 'degraded'
                            ? 'Lambat'
                            : app.uptime_status === 'down'
                              ? 'Down'
                              : 'Belum dicek'}
                      </span>
                      {app.last_http_status && (
                        <span className="font-mono-num text-[10px] opacity-85">
                          {app.last_http_status}
                          {app.last_response_time_ms !== null ? ` · ${app.last_response_time_ms}ms` : ''}
                        </span>
                      )}
                    </span>
                  </StatusBadge>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--bg-subtle)] border border-[var(--border-color)] text-[var(--text-muted)]">
                    {app.category || 'Umum'}
                  </span>
                  {app.project && (
                    <Link
                      to={`/projects/${app.project.id}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--bg-app)] border border-[var(--border-color)] hover:border-[var(--hero-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                    >
                      <Database className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="truncate max-w-[120px]">{app.project.project_name}</span>
                      <StatusBadge status={app.project.current_health_status} className="!py-0 !px-1.5 !text-[10px]" />
                      {app.project.last_response_time_ms !== null && (
                        <span className="font-mono-num text-[10px]">{formatMs(app.project.last_response_time_ms)}</span>
                      )}
                    </Link>
                  )}
                </div>
              </div>

              <div className="pt-3.5 border-t border-[var(--border-color)] flex items-center justify-between gap-2">
                <a
                  href={safeExternalUrl(app.app_url) || '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3.5 rounded-[10px] bg-[var(--brand-primary)] text-[var(--brand-cta-text)] hover:bg-[var(--brand-hover)] text-xs font-semibold transition-colors"
                >
                  Buka Web
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>

                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={checkingId === app.id}
                    onClick={() => handleCheckUptime(app)}
                    aria-label={`Cek uptime ${app.app_name}`}
                    title="Cek uptime website"
                  >
                    {checkingId !== app.id && <Activity className="h-3.5 w-3.5" aria-hidden="true" />}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={refreshingId === app.id}
                    onClick={() => handleRefreshIcon(app)}
                    aria-label={`Muat ulang ikon ${app.app_name}`}
                    title="Muat ulang ikon dari situs"
                  >
                    {refreshingId !== app.id && <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => openEditModal(app)}
                    aria-label={`Edit ${app.app_name}`}
                    title="Edit aplikasi"
                  >
                    <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setDeleteTarget(app)}
                    aria-label={`Hapus ${app.app_name}`}
                    title="Hapus dari daftar"
                    className="text-[var(--status-danger)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Aplikasi Web' : 'Tambah Aplikasi Web'}
        description="Masukkan URL aplikasi, lalu klik Ambil Ikon & Info untuk menarik favicon, nama, dan deskripsi otomatis."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          {/* Live icon preview */}
          <div className="flex items-center gap-3.5 p-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)]">
            <AppIcon iconUrl={form.icon_url} name={form.app_name || getHostname(form.app_url) || 'App'} size="lg" />
            <div className="min-w-0 flex-1">
              <div className="font-display text-sm font-semibold text-[var(--text-primary)] truncate">
                {form.app_name || 'Nama Aplikasi'}
              </div>
              <div className="font-mono-num text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                {form.app_url ? getHostname(form.app_url) : 'ikon diambil otomatis dari link'}
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="app-url" className="block font-medium mb-1">URL Website</label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="app-url"
                type="url"
                required
                value={form.app_url}
                onChange={(e) => setForm({ ...form, app_url: e.target.value })}
                placeholder="https://nama-aplikasi.vercel.app"
                className="flex-1 min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 text-sm"
              />
              <Button
                variant="secondary"
                loading={resolving}
                disabled={!form.app_url.trim()}
                onClick={handleResolveMeta}
              >
                {!resolving && <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
                Ambil Ikon
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="app-name" className="block font-medium mb-1">Nama Aplikasi</label>
              <input
                id="app-name"
                type="text"
                value={form.app_name}
                onChange={(e) => setForm({ ...form, app_name: e.target.value })}
                placeholder="Kosongkan untuk otomatis"
                className="w-full min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="app-category" className="block font-medium mb-1">Kategori</label>
              <input
                id="app-category"
                type="text"
                list="dbpulse-app-categories"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                placeholder="Umum"
                className="w-full min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 text-sm"
              />
              <datalist id="dbpulse-app-categories">
                {CATEGORY_PRESETS.map((c) => <option key={c} value={c} />)}
              </datalist>
            </div>
          </div>

          <div>
            <label htmlFor="app-desc" className="block font-medium mb-1">Deskripsi (opsional)</label>
            <textarea
              id="app-desc"
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Ringkasan fungsi aplikasi web ini..."
              className="w-full rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 py-2 text-sm resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="app-project" className="block font-medium mb-1">Database Supabase (opsional)</label>
              <select
                id="app-project"
                value={form.project_id}
                onChange={(e) => setForm({ ...form, project_id: e.target.value })}
                className="w-full min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 text-sm"
              >
                <option value="">Tidak terhubung</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.project_name}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="app-icon-url" className="block font-medium mb-1">URL Ikon (otomatis)</label>
              <input
                id="app-icon-url"
                type="url"
                value={form.icon_url}
                onChange={(e) => setForm({ ...form, icon_url: e.target.value })}
                placeholder="Otomatis dari link web"
                className="w-full min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 text-sm font-mono-num"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 p-3 rounded-[10px] border border-[var(--border-color)] bg-[var(--bg-app)]">
            <input
              type="checkbox"
              checked={form.is_pinned}
              onChange={(e) => setForm({ ...form, is_pinned: e.target.checked })}
              className="h-4 w-4 accent-[var(--brand-primary)]"
            />
            <span className="font-medium text-[var(--text-primary)]">Sematkan di bagian atas & Dashboard</span>
          </label>

          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-color)]">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Batal</Button>
            <Button type="submit" loading={submitting}>
              {editing ? 'Simpan Perubahan' : 'Tambahkan Aplikasi'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation */}
      <Modal open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} title="Hapus Aplikasi dari Daftar">
        <p className="text-xs text-[var(--text-secondary)] mb-4">
          Menghapus <strong className="text-[var(--text-primary)]">{deleteTarget?.app_name}</strong> hanya menghapus shortcut dari DBPulse. Website dan database asli Anda tidak akan terpengaruh.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteTarget(null)}>Batal</Button>
          <Button variant="danger" loading={submitting} onClick={handleDelete}>Hapus</Button>
        </div>
      </Modal>
    </div>
  );
}
