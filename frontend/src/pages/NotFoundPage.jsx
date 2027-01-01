import { Link } from 'react-router-dom';
import { Button } from '../components/common/Button.jsx';

export function NotFoundPage() {
  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--bg-app)]">
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-8 text-center space-y-3 max-w-sm">
        <h1 className="text-lg font-semibold">404 - Halaman Tidak Ditemukan</h1>
        <p className="text-xs text-[var(--text-secondary)]">Rute yang Anda tuju tidak tersedia.</p>
        <Link to="/dashboard" className="inline-block"><Button>Kembali ke Dashboard</Button></Link>
      </div>
    </div>
  );
}
