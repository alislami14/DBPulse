import { useState, useEffect } from 'react';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import {
  Lock,
  AlertCircle,
  Sun,
  Moon,
  Mail,
  KeyRound,
  Eye,
  EyeOff,
  ShieldCheck,
  Activity,
  Users,
  User,
  Play,
} from 'lucide-react';
import { BrandLogo } from '../components/common/BrandLogo.jsx';
import { Button } from '../components/common/Button.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useTheme } from '../contexts/ThemeContext.jsx';
import { dbpulseApi } from '../services/dbpulseApi.js';

export function LoginPage() {
  const { signIn, signUp, signInDemo } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialMode = searchParams.get('mode') === 'register' ? 'register' : 'login';
  const [mode, setMode] = useState(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [backendState, setBackendState] = useState('checking');

  useEffect(() => {
    const paramMode = searchParams.get('mode') === 'register' ? 'register' : 'login';
    setMode(paramMode);
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    dbpulseApi
      .health()
      .then((res) => {
        if (!active) return;
        setBackendState(res?.status === 'ok' ? 'online' : 'offline');
      })
      .catch(() => {
        if (active) setBackendState('offline');
      });
    return () => {
      active = false;
    };
  }, []);

  const switchMode = (nextMode) => {
    setError('');
    setMode(nextMode);
    if (nextMode === 'register') {
      setSearchParams({ mode: 'register' }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  const dest = location.state?.from?.pathname || '/dashboard';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (mode === 'register') {
      if (fullName.trim().length < 2) {
        setError('Nama lengkap minimal 2 karakter.');
        return;
      }
      if (password.length < 8) {
        setError('Password minimal 8 karakter.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Konfirmasi password tidak cocok.');
        return;
      }
    }

    setBusy(true);
    try {
      if (mode === 'register') {
        await signUp(fullName.trim(), email.trim(), password);
      } else {
        await signIn(email.trim(), password);
      }
      navigate(dest, { replace: true });
    } catch (err) {
      setError(
        err?.message ||
          (mode === 'register'
            ? 'Pendaftaran gagal. Silakan periksa data Anda.'
            : 'Login gagal. Periksa email dan password Anda.')
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDemoLogin = async () => {
    setError('');
    setDemoBusy(true);
    try {
      await signInDemo();
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err?.message || 'Gagal membuka akun Demo. Coba beberapa saat lagi.');
    } finally {
      setDemoBusy(false);
    }
  };

  const statusMeta =
    backendState === 'online'
      ? { label: 'Backend Online', dot: 'var(--status-success-solid)', text: 'var(--status-success)', bg: 'var(--status-success-bg)', pulse: true }
      : backendState === 'offline'
        ? { label: 'Backend Offline', dot: 'var(--status-danger-solid)', text: 'var(--status-danger)', bg: 'var(--status-danger-bg)', pulse: false }
        : { label: 'Memeriksa...', dot: 'var(--text-secondary)', text: 'var(--text-secondary)', bg: 'var(--bg-subtle)', pulse: false };

  return (
    <div className="min-h-[100dvh] lg:h-[100dvh] lg:overflow-hidden grid grid-cols-1 lg:grid-cols-12 bg-[var(--bg-app)] text-[var(--text-primary)]">
      {/* Left Showcase Panel (Desktop) */}
      <aside className="hidden lg:flex lg:col-span-6 xl:col-span-7 lg:h-[100dvh] flex-col justify-between p-8 xl:p-12 border-r border-[var(--hero-border)] bg-[var(--bg-hero)] hero-ambient overflow-y-auto">
        <div className="flex items-center justify-between gap-4">
          <BrandLogo />
          <div
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border border-[var(--hero-border)]"
            style={{ backgroundColor: statusMeta.bg, color: statusMeta.text }}
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${statusMeta.pulse ? 'dbpulse-dot-live' : ''}`}
              style={{ backgroundColor: statusMeta.dot }}
              aria-hidden="true"
            />
            {statusMeta.label}
          </div>
        </div>

        <div className="max-w-xl space-y-6 my-6">
          <div className="space-y-3.5">
            <h2 className="font-display text-[32px] xl:text-[38px] font-bold leading-[1.15] tracking-tight text-[var(--text-primary)]">
              Satu panel kendali untuk seluruh database Supabase Anda.
            </h2>
            <p className="text-sm xl:text-[15px] leading-relaxed text-[var(--text-muted)]">
              Pantau koneksi database secara read-only, jalankan keep-alive terjadwal, deteksi perubahan baris tabel, dan akses cepat seluruh aplikasi web Anda dari satu tempat.
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--hero-border)] bg-[var(--bg-surface)]/85 p-6 space-y-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--brand-text)]">Telemetry Signal</span>
                <span className="font-mono-num text-[var(--text-secondary)]">READ-ONLY PROBE</span>
              </div>
              <svg aria-hidden="true" viewBox="0 0 500 48" preserveAspectRatio="none" className="w-full h-11">
                <path
                  d="M0 30H80L92 30L102 8L116 44L128 30H210L222 30L232 8L246 44L258 30H340L352 30L362 8L376 44L388 30H500"
                  fill="none"
                  stroke="var(--status-success-solid)"
                  strokeOpacity="0.22"
                  strokeWidth="6"
                  vectorEffect="non-scaling-stroke"
                />
                <path
                  d="M0 30H80L92 30L102 8L116 44L128 30H210L222 30L232 8L246 44L258 30H340L352 30L362 8L376 44L388 30H500"
                  fill="none"
                  stroke="var(--status-success-solid)"
                  strokeWidth="2"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            </div>

            <div className="grid grid-cols-1 gap-3.5 pt-4 border-t border-[var(--border-color)] text-xs">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-[10px] bg-[var(--brand-tint)] text-[var(--brand-text)] flex items-center justify-center shrink-0">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <div className="font-semibold text-[var(--text-primary)]">Enkripsi AES-256-GCM Server-Side</div>
                  <p className="text-[var(--text-secondary)] mt-0.5">Kunci API dan PAT proyek target disimpan terenkripsi dan tidak pernah dikirim ke browser.</p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-[10px] bg-[var(--brand-tint)] text-[var(--brand-text)] flex items-center justify-center shrink-0">
                  <Activity className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <div className="font-semibold text-[var(--text-primary)]">Monitoring Read-Only & Statistik Tabel</div>
                  <p className="text-[var(--text-secondary)] mt-0.5">Pemeriksaan ringan tanpa memodifikasi data bisnis maupun membaca baris pribadi pengguna.</p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-[10px] bg-[var(--brand-tint)] text-[var(--brand-text)] flex items-center justify-center shrink-0">
                  <Users className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <div className="font-semibold text-[var(--text-primary)]">Multi-User Terisolasi & RLS Ketat</div>
                  <p className="text-[var(--text-secondary)] mt-0.5">Setiap pengguna memiliki ruang kerja terpisah yang dilindungi Row Level Security dan filter kepemilikan server.</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 font-mono-num text-xs text-[var(--text-secondary)]">
          <span>DBPulse Console</span>
          <span>Asia/Jakarta (WIB)</span>
        </div>
      </aside>

      {/* Right Authentication Panel */}
      <div
        className="lg:col-span-6 xl:col-span-5 flex flex-col min-h-[100dvh] lg:min-h-0 lg:h-[100dvh] bg-[var(--bg-app)] lg:overflow-y-auto"
        style={{ scrollbarGutter: 'stable' }}
      >
        <header className="h-[52px] px-5 sm:px-8 flex items-center justify-between gap-3 border-b border-[var(--border-color)] lg:border-b-0 bg-[var(--bg-sidebar)] lg:bg-transparent shrink-0">
          <div className="lg:hidden">
            <BrandLogo />
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <div
              className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium"
              style={{ backgroundColor: statusMeta.bg, color: statusMeta.text }}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusMeta.pulse ? 'dbpulse-dot-live' : ''}`}
                style={{ backgroundColor: statusMeta.dot }}
                aria-hidden="true"
              />
              {backendState === 'online' ? 'Online' : backendState === 'offline' ? 'Offline' : 'Cek...'}
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Ganti tema Light atau Dark"
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
            >
              {resolvedTheme === 'dark' ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-start justify-center px-4 py-4 sm:px-8 lg:pt-3">
          <div className="w-full max-w-[420px] rounded-2xl border border-[var(--border-color)] lg:border-transparent bg-[var(--bg-surface)] lg:bg-transparent p-5 sm:p-7 lg:p-0 shadow-[var(--shadow-card)] lg:shadow-none">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[var(--brand-tint)] text-xs font-medium text-[var(--brand-text)] mb-3">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Multi-User Workspace
            </div>

            <h1 className="font-display text-[26px] font-semibold tracking-tight text-[var(--text-primary)]">
              {mode === 'register' ? 'Buat Akun DBPulse' : 'Masuk ke DBPulse'}
            </h1>
            <p className="mt-1 min-h-[38px] text-sm text-[var(--text-secondary)] leading-relaxed">
              {mode === 'register'
                ? 'Daftar gratis dan langsung mulai memantau proyek Supabase Anda tanpa konfirmasi email.'
                : 'Masuk dengan akun Anda untuk mengelola monitoring, aplikasi web, dan statistik data.'}
            </p>

            {/* Segmented Mode Switcher */}
            <div
              className="mt-3 p-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] grid grid-cols-2 gap-1"
              role="tablist"
              aria-label="Mode autentikasi"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => switchMode('login')}
                className={`min-h-[38px] rounded-[9px] text-xs font-semibold transition-colors ${
                  mode === 'login'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-card)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Masuk
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => switchMode('register')}
                className={`min-h-[38px] rounded-[9px] text-xs font-semibold transition-colors ${
                  mode === 'register'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-card)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Daftar Akun
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-3.5">
              <div className="space-y-3 sm:min-h-[208px]">
                {error && (
                  <div
                    className="p-2.5 rounded-[10px] bg-[var(--status-danger-bg)] border border-[var(--status-danger)]/30 flex items-start gap-2 text-xs text-[var(--status-danger)]"
                    role="alert"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                )}

                {mode === 'register' && (
                  <div>
                    <label htmlFor="auth-fullname" className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                      Nama Lengkap
                    </label>
                    <div className="relative">
                      <User className="h-4 w-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                      <input
                        id="auth-fullname"
                        type="text"
                        required
                        minLength={2}
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Contoh: Budi Santoso"
                        className="w-full min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface)] pl-10 pr-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/60 transition-colors"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="auth-email" className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                    Email
                  </label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                    <input
                      id="auth-email"
                      type="text"
                      required
                      autoComplete="username"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Email"
                      className="w-full min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface)] pl-10 pr-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/60 transition-colors"
                    />
                  </div>
                </div>

                <div className={mode === 'register' ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : ''}>
                  <div>
                    <label htmlFor="auth-password" className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                      Password
                    </label>
                    <div className="relative">
                      <KeyRound className="h-4 w-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={mode === 'register' ? 8 : 1}
                        autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={mode === 'register' ? 'Min. 8 karakter' : 'Masukkan password'}
                        className="w-full min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface)] pl-10 pr-11 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/60 transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                        className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                      </button>
                    </div>
                  </div>

                  {mode === 'register' && (
                    <div>
                      <label htmlFor="auth-confirm" className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                        Konfirmasi Password
                      </label>
                      <div className="relative">
                        <KeyRound className="h-4 w-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                        <input
                          id="auth-confirm"
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Ulangi password"
                          className="w-full min-h-[40px] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface)] pl-10 pr-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/60 transition-colors"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-3.5">
                <Button type="submit" size="lg" loading={busy} disabled={demoBusy} className="w-full min-h-[42px] text-sm">
                  {mode === 'register' ? 'Buat Akun & Masuk' : 'Masuk ke Dashboard'}
                </Button>
              </div>
            </form>

            {/* Quick Demo Divider */}
            <div className="my-3.5 flex items-center gap-3 text-[11px] text-[var(--text-secondary)]">
              <span className="h-px flex-1 bg-[var(--border-color)]" />
              <span>atau coba tanpa daftar</span>
              <span className="h-px flex-1 bg-[var(--border-color)]" />
            </div>

            <div className="space-y-1.5">
              <Button
                type="button"
                variant="secondary"
                size="lg"
                loading={demoBusy}
                disabled={busy}
                onClick={handleDemoLogin}
                className="w-full min-h-[42px] text-sm"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                Masuk dengan Akun Demo
              </Button>
              <p className="text-[11px] text-center text-[var(--text-secondary)] leading-relaxed">
                Berisi data riwayat sandbox 14 hari + 3 situs publik asli untuk mencoba Website Uptime Check.
              </p>
            </div>

            <p className="mt-3.5 pt-3.5 border-t border-[var(--border-color)] text-xs text-[var(--text-secondary)] leading-relaxed">
              Sesi dilindungi HttpOnly cookie dan isolasi data per akun. Setiap pengguna hanya dapat mengakses proyek miliknya sendiri.
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
