import { useState, useEffect } from 'react';
import { Modal } from '../common/Modal.jsx';
import { Button } from '../common/Button.jsx';

export function ProjectModal({ open, onClose, initialData = null, onSave, submitting = false }) {
  const isEdit = Boolean(initialData);
  const [form, setForm] = useState({
    project_name: '',
    project_ref: '',
    project_url: '',
    environment: 'production',
    group_name: 'Umum',
    check_mode: 'rest_rpc',
    interval_minutes: 360,
    monitoring_enabled: true,
    api_key: '',
    db_url: '',
    rpc_endpoint: 'dbpulse_ping',
    rest_table_probe: '',
  });
  const [err, setErr] = useState('');

  useEffect(() => {
    if (open) {
      setErr('');
      setForm({
        project_name: initialData?.project_name || '',
        project_ref: initialData?.project_ref || '',
        project_url: initialData?.project_url || '',
        environment: initialData?.environment || 'production',
        group_name: initialData?.group_name || 'Umum',
        check_mode: initialData?.check_mode || 'rest_rpc',
        interval_minutes: initialData?.interval_minutes || 360,
        monitoring_enabled: initialData ? initialData.monitoring_enabled !== false : true,
        api_key: '',
        db_url: '',
        rpc_endpoint: initialData?.credential?.rpc_endpoint || 'dbpulse_ping',
        rest_table_probe: initialData?.credential?.rest_table_probe || '',
      });
    }
  }, [open, initialData]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.project_name.trim() || !form.project_url.trim()) {
      setErr('Nama proyek dan Project URL wajib diisi.');
      return;
    }
    setErr('');
    try {
      await onSave(form);
    } catch (error) {
      setErr(error?.message || 'Gagal menyimpan proyek.');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit Proyek Supabase' : 'Tambah Proyek Supabase'}
      description="Credential dienkripsi dengan AES-256-GCM di backend dan tidak pernah ditampilkan kembali secara utuh."
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {err && <div className="p-2.5 rounded-lg bg-[#FEF3F2] dark:bg-[#D94A4A]/15 text-xs text-[var(--status-danger)]">{err}</div>}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium mb-1">Project Name</label>
            <input
              type="text"
              value={form.project_name}
              onChange={(e) => setForm((f) => ({ ...f, project_name: e.target.value }))}
              placeholder="Contoh: ALFinance Prod"
              className="w-full min-h-[38px] rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Project Reference (opsional)</label>
            <input
              type="text"
              value={form.project_ref}
              onChange={(e) => setForm((f) => ({ ...f, project_ref: e.target.value }))}
              placeholder="Otomatis dari URL"
              className="w-full min-h-[38px] rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] px-3 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium mb-1">Project URL</label>
          <input
            type="url"
            value={form.project_url}
            onChange={(e) => setForm((f) => ({ ...f, project_url: e.target.value }))}
            placeholder="https://abcdefgh.supabase.co"
            className="w-full min-h-[38px] rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] px-3 text-sm"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <label className="block text-xs font-medium mb-1">Environment</label>
            <select
              value={form.environment}
              onChange={(e) => setForm((f) => ({ ...f, environment: e.target.value }))}
              className="w-full min-h-[38px] rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] px-3 text-sm"
            >
              <option value="production">Production</option>
              <option value="staging">Staging</option>
              <option value="development">Development</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Group</label>
            <input
              type="text"
              value={form.group_name}
              onChange={(e) => setForm((f) => ({ ...f, group_name: e.target.value }))}
              className="w-full min-h-[38px] rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Interval (menit)</label>
            <input
              type="number"
              min={5}
              max={10080}
              value={form.interval_minutes}
              onChange={(e) => setForm((f) => ({ ...f, interval_minutes: Number(e.target.value) }))}
              className="w-full min-h-[38px] rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] px-3 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium mb-1">Metode Pemeriksaan (Read-Only)</label>
          <select
            value={form.check_mode}
            onChange={(e) => setForm((f) => ({ ...f, check_mode: e.target.value }))}
            className="w-full min-h-[38px] rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] px-3 text-sm"
          >
            <option value="rest_rpc">Supabase REST / RPC Read-Only</option>
            <option value="postgres">PostgreSQL Direct (SELECT 1)</option>
          </select>
        </div>

        {form.check_mode === 'rest_rpc' ? (
          <div className="space-y-3 p-3.5 rounded-lg bg-[var(--bg-subtle)]">
            <div>
              <label className="block text-xs font-medium mb-1">
                Anon / Publishable Key {initialData?.credential?.has_api_key ? `(tersimpan: ${initialData.credential.api_key_masked})` : ''}
              </label>
              <input
                type="password"
                value={form.api_key}
                onChange={(e) => setForm((f) => ({ ...f, api_key: e.target.value }))}
                placeholder={isEdit ? 'Kosongkan jika tidak mengubah key' : 'sb_publishable_... atau anon key'}
                className="w-full min-h-[38px] rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">RPC Ping (opsional)</label>
                <input
                  type="text"
                  value={form.rpc_endpoint}
                  onChange={(e) => setForm((f) => ({ ...f, rpc_endpoint: e.target.value }))}
                  placeholder="dbpulse_ping"
                  className="w-full min-h-[38px] rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Tabel Probe Read-Only (opsional)</label>
                <input
                  type="text"
                  value={form.rest_table_probe}
                  onChange={(e) => setForm((f) => ({ ...f, rest_table_probe: e.target.value }))}
                  placeholder="Contoh: profiles (LIMIT 1)"
                  className="w-full min-h-[38px] rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-sm"
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="p-3.5 rounded-lg bg-[var(--bg-subtle)]">
            <label className="block text-xs font-medium mb-1">
              PostgreSQL Connection String {initialData?.credential?.has_db_url ? `(tersimpan: ${initialData.credential.db_url_masked})` : ''}
            </label>
            <input
              type="password"
              value={form.db_url}
              onChange={(e) => setForm((f) => ({ ...f, db_url: e.target.value }))}
              placeholder={isEdit ? 'Kosongkan jika tidak mengubah' : 'postgresql://postgres:...@db.ref.supabase.co:5432/postgres'}
              className="w-full min-h-[38px] rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-sm"
            />
          </div>
        )}

        <label className="flex items-center gap-2 text-xs text-[var(--text-primary)]">
          <input
            type="checkbox"
            checked={form.monitoring_enabled}
            onChange={(e) => setForm((f) => ({ ...f, monitoring_enabled: e.target.checked }))}
            className="h-4 w-4 accent-[var(--brand-primary)]"
          />
          Aktifkan monitoring untuk proyek ini
        </label>

        <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-color)]">
          <Button variant="secondary" onClick={onClose} disabled={submitting}>Batal</Button>
          <Button type="submit" loading={submitting}>{isEdit ? 'Simpan Perubahan' : 'Tambah Proyek'}</Button>
        </div>
      </form>
    </Modal>
  );
}
