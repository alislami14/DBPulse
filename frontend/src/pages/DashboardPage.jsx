import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Plus, RefreshCw, Play, ExternalLink } from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { dbpulseApi } from '../services/dbpulseApi.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { AppIcon } from '../components/apps/AppIcon.jsx';
import { SystemHealthPanel } from '../components/dashboard/SystemHealthPanel.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { FeatureHelpButton } from '../components/common/FeatureHelpButton.jsx';
import { LoadingState, ErrorState } from '../components/common/States.jsx';
import { Button } from '../components/common/Button.jsx';
import { formatJakartaDateTime, formatMs, safeExternalUrl } from '../utils/format.js';

const TOOLTIP_STYLE = {
  backgroundColor: 'var(--bg-surface)',
  borderColor: 'var(--border-strong)',
  borderRadius: '10px',
  fontSize: '12px',
  color: 'var(--text-primary)',
  fontFamily: 'var(--font-mono)',
};

const AXIS_TICK = {
  fill: 'var(--text-secondary)',
  fontSize: 11,
  fontFamily: 'JetBrains Mono, ui-monospace, monospace',
};

function formatJakartaHeaderDate() {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
}

function formatJakartaTimeShort(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  const now = new Date();
  const fmtDay = (dt) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(dt);
  if (fmtDay(d) === fmtDay(now)) {
    return new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' }).format(d);
  }
  return new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short' }).format(d);
}

function buildHealthSegments(total, healthy, warning, unreachable) {
  const cx = 90;
  const cy = 90;
  const r = 74;
  if (total <= 0) {
    return [{ d: null, color: 'var(--tick-empty)', full: true }];
  }

  const slices = [
    { count: healthy, color: 'var(--status-success-solid)' },
    { count: warning, color: 'var(--status-warning-solid)' },
    { count: unreachable, color: 'var(--status-danger-solid)' },
    { count: Math.max(0, total - healthy - warning - unreachable), color: 'var(--tick-empty)' },
  ].filter((s) => s.count > 0);

  // If all projects are in 1 status and total <= 8, render segmented arcs matching the reference ring
  if (slices.length === 1 && total > 1 && total <= 8) {
    const segAngle = 360 / total;
    const gap = 8;
    const out = [];
    for (let i = 0; i < total; i += 1) {
      const a0 = (i * segAngle + gap / 2 - 90) * (Math.PI / 180);
      const a1 = ((i + 1) * segAngle - gap / 2 - 90) * (Math.PI / 180);
      const x0 = cx + r * Math.cos(a0);
      const y0 = cy + r * Math.sin(a0);
      const x1 = cx + r * Math.cos(a1);
      const y1 = cy + r * Math.sin(a1);
      const largeArc = segAngle - gap > 180 ? 1 : 0;
      out.push({ d: `M ${x0.toFixed(1)} ${y0.toFixed(1)} A ${r} ${r} 0 ${largeArc} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`, color: slices[0].color });
    }
    return out;
  }

  if (slices.length === 1) {
    return [{ d: null, color: slices[0].color, full: true }];
  }

  const gap = 5;
  let angle = -90;
  return slices.map((slice) => {
    const sweep = (slice.count / total) * 360;
    const a0 = (angle + gap / 2) * (Math.PI / 180);
    const a1 = (angle + sweep - gap / 2) * (Math.PI / 180);
    angle += sweep;
    const x0 = cx + r * Math.cos(a0);
    const y0 = cy + r * Math.sin(a0);
    const x1 = cx + r * Math.cos(a1);
    const y1 = cy + r * Math.sin(a1);
    const largeArc = sweep - gap > 180 ? 1 : 0;
    return {
      d: `M ${x0.toFixed(1)} ${y0.toFixed(1)} A ${r} ${r} 0 ${largeArc} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`,
      color: slice.color,
    };
  });
}

function tickColor(status) {
  if (!status) return 'var(--tick-empty)';
  if (status === 'healthy') return 'var(--status-success-solid)';
  if (status === 'warning') return 'var(--status-warning-solid)';
  return 'var(--status-danger-solid)';
}

function dotColor(status) {
  if (status === 'failed' || status === 'unreachable' || status === 'danger') return 'var(--status-danger-solid)';
  if (status === 'warning') return 'var(--status-warning-solid)';
  return 'var(--status-success-solid)';
}

export function DashboardPage() {
  const { addToast } = useToast();
  const [analytics, setAnalytics] = useState(null);
  const [projects, setProjects] = useState([]);
  const [activities, setActivities] = useState([]);
  const [scheduler, setScheduler] = useState(null);
  const [systemStatus, setSystemStatus] = useState(null);
  const [dataActivity, setDataActivity] = useState(null);
  const [webApps, setWebApps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyProjectId, setBusyProjectId] = useState('');
  const [hoveredDay, setHoveredDay] = useState(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [an, pr, act, sch, sys, da, appsRes] = await Promise.all([
        dbpulseApi.getAnalyticsOverview({ range: '14d' }),
        dbpulseApi.listProjects({ page: 1, pageSize: 6 }),
        dbpulseApi.listActivityLogs({ page: 1, pageSize: 6 }),
        dbpulseApi.getScheduler(),
        dbpulseApi.systemStatus(),
        dbpulseApi.getDataActivity({ range: '24h', page: 1, pageSize: 5 }),
        dbpulseApi.listApps(),
      ]);
      setAnalytics(an);
      setProjects(pr.rows || []);
      setActivities(act.rows || []);
      setScheduler(sch);
      setSystemStatus(sys);
      setDataActivity(da);
      setWebApps((appsRes?.rows || []).slice(0, 8));
    } catch (err) {
      setError(err?.message || 'Gagal memuat data dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleQuickCheck = async (project) => {
    setBusyProjectId(project.id);
    try {
      const res = await dbpulseApi.checkProject(project.id);
      addToast({
        type: res.result.healthStatus === 'healthy' ? 'success' : 'error',
        title: `Check: ${project.project_name}`,
        message: `Status: ${res.result.healthStatus} (${formatMs(res.result.responseTimeMs)})`,
      });
      await loadAll();
    } catch (err) {
      addToast({ type: 'error', title: 'Pemeriksaan Gagal', message: err?.message || 'Tidak dapat memeriksa proyek.' });
    } finally {
      setBusyProjectId('');
    }
  };

  if (loading) return <LoadingState label="Memuat metrik DBPulse..." />;
  if (error) return <ErrorState message={error} onRetry={loadAll} />;

  const s = analytics?.stats || {};
  const totalProjects = s.totalProjects || 0;
  const healthyProjects = s.healthyProjects || 0;
  const warningProjects = s.warningProjects || 0;
  const unreachableProjects = s.unreachableProjects || 0;
  const responseSeries = analytics?.responseSeries || [];
  const daily14 = analytics?.daily14 || [];
  const recentChecksByProject = analytics?.recentChecksByProject || {};

  const allHealthy = totalProjects > 0 && healthyProjects === totalProjects;
  const hasIssues = unreachableProjects > 0 || warningProjects > 0;
  const heroStatusLabel = totalProjects === 0 ? 'Belum Ada Proyek' : allHealthy ? 'System OK' : 'Perlu Perhatian';
  const heroTitle =
    totalProjects === 0
      ? 'Belum ada proyek terdaftar'
      : allHealthy
        ? `Semua ${totalProjects} proyek sehat`
        : `${healthyProjects} dari ${totalProjects} proyek sehat`;
  const heroAccentColor =
    totalProjects === 0
      ? 'var(--text-secondary)'
      : unreachableProjects > 0
        ? 'var(--status-danger-solid)'
        : warningProjects > 0
          ? 'var(--status-warning-solid)'
          : 'var(--status-success-solid)';
  const heroGlow =
    totalProjects === 0
      ? 'none'
      : unreachableProjects > 0
        ? '0 0 0 5px rgba(255, 122, 107, 0.22)'
        : warningProjects > 0
          ? '0 0 0 5px rgba(245, 184, 75, 0.22)'
          : '0 0 0 5px rgba(62, 207, 142, 0.22)';

  const ringSegments = buildHealthSegments(totalProjects, healthyProjects, warningProjects, unreachableProjects);
  const uptimeTargetMet = totalProjects > 0 && allHealthy && ((s.successRate || 0) >= 95 || (s.totalChecks || 0) === 0);

  const maxDailyTotal = Math.max(1, ...daily14.map((d) => d.total || 0));
  const activeDaysCount = daily14.filter((d) => (d.total || 0) > 0).length;
  const firstDayLabel = daily14[0]?.label || '';
  const lastDayLabel = daily14[daily14.length - 1]?.label || '';
  const barCenterNote =
    activeDaysCount === 0
      ? 'Belum ada data pemeriksaan 14 hari terakhir'
      : activeDaysCount === 1
        ? 'Belum ada data sebelum hari ini'
        : '';

  return (
    <div className="space-y-5">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-[26px] sm:text-[28px] font-semibold leading-tight tracking-tight text-[var(--text-primary)]">
              Ringkasan Monitoring
            </h1>
            <FeatureHelpButton featureKey="dashboard" />
          </div>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            {formatJakartaHeaderDate()} · Asia/Jakarta (WIB)
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2.5">
          <Button variant="secondary" size="lg" onClick={loadAll} className="w-full sm:w-auto">
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Muat ulang
          </Button>
          <Link to="/projects" className="block w-full sm:w-auto">
            <Button size="lg" className="w-full sm:w-auto">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Kelola proyek
            </Button>
          </Link>
        </div>
      </header>

      {/* Hero System Status Banner */}
      <section
        aria-label="Status sistem"
        className={`rounded-[20px] border overflow-hidden grid grid-cols-1 lg:grid-cols-12 ${
          hasIssues
            ? 'border-[var(--border-strong)] bg-[var(--bg-surface)]'
            : 'border-[var(--hero-border)] bg-[var(--bg-hero)] hero-ambient'
        }`}
      >
        <div className="lg:col-span-6 p-4 sm:px-7 sm:py-[26px] flex flex-col justify-between gap-3 sm:gap-3.5 min-w-0">
          <div className="inline-flex items-center gap-2.5 text-sm font-semibold" style={{ color: heroAccentColor }}>
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 dbpulse-dot-live"
              style={{ backgroundColor: heroAccentColor, boxShadow: heroGlow }}
              aria-hidden="true"
            />
            {heroStatusLabel}
          </div>

          <div className="font-display text-[22px] sm:text-[30px] xl:text-[34px] font-bold leading-[1.15] tracking-tight text-[var(--text-primary)]">
            {heroTitle}
          </div>

          <svg aria-hidden="true" viewBox="0 0 500 48" preserveAspectRatio="none" className="w-full h-9 sm:h-12">
            <path
              d="M0 30H80L92 30L102 8L116 44L128 30H210L222 30L232 8L246 44L258 30H340L352 30L362 8L376 44L388 30H500"
              fill="none"
              stroke={heroAccentColor}
              strokeOpacity="0.22"
              strokeWidth="6"
              vectorEffect="non-scaling-stroke"
            />
            <path
              d="M0 30H80L92 30L102 8L116 44L128 30H210L222 30L232 8L246 44L258 30H340L352 30L362 8L376 44L388 30H500"
              fill="none"
              stroke={heroAccentColor}
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          </svg>

          <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-[var(--text-muted)]">
            <span><b className="font-mono-num text-[var(--status-success)]">{healthyProjects}</b> Healthy</span>
            <span><b className="font-mono-num text-[var(--status-warning)]">{warningProjects}</b> Warning</span>
            <span><b className="font-mono-num text-[var(--status-danger)]">{unreachableProjects}</b> Unreachable</span>
          </div>
        </div>

        <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-3 border-t lg:border-t-0 lg:border-l border-[var(--hero-border)]">
          <div className="p-5 sm:px-5 sm:py-7 flex flex-col justify-center gap-2">
            <div className="text-xs sm:text-[13px] text-[var(--text-secondary)]">Success rate</div>
            <div className="font-mono-num text-[30px] sm:text-[34px] font-semibold leading-none text-[var(--status-success)]">
              {s.successRate || 0}%
            </div>
            <div className="text-xs text-[var(--text-secondary)]">
              {s.successCount || 0} dari {s.totalChecks || 0} berhasil
            </div>
          </div>

          <div className="p-5 sm:px-5 sm:py-7 flex flex-col justify-center gap-2 border-t sm:border-t-0 sm:border-l border-[var(--hero-border)]">
            <div className="text-xs sm:text-[13px] text-[var(--text-secondary)]">Checks hari ini</div>
            <div className="font-mono-num text-[30px] sm:text-[34px] font-semibold leading-none text-[var(--text-primary)]">
              {s.checksToday || 0}
            </div>
            <div className="text-xs text-[var(--text-secondary)]">{s.failedToday || 0} gagal</div>
          </div>

          <div className="p-5 sm:px-5 sm:py-7 flex flex-col justify-center gap-2 border-t sm:border-t-0 sm:border-l border-[var(--hero-border)]">
            <div className="text-xs sm:text-[13px] text-[var(--text-secondary)]">Respons rata-rata</div>
            <div className="font-mono-num text-[30px] sm:text-[34px] font-semibold leading-none text-[var(--status-warning)]">
              {s.avgResponseMs ? s.avgResponseMs : '-'}
              {s.avgResponseMs ? <span className="text-sm font-medium ml-1">ms</span> : null}
            </div>
            <div className="text-xs text-[var(--text-secondary)]">
              {responseSeries.length === 1 ? 'dari 1 titik data' : 'dalam 14 hari'}
            </div>
          </div>
        </div>
      </section>

      {/* Row 2: Response Time + Health Distribution */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-[22px] flex flex-col gap-3.5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-[17px] font-semibold text-[var(--text-primary)]">Response time (ms)</h2>
            <span className="text-xs text-[var(--text-secondary)]">
              {responseSeries.length === 1 ? responseSeries[0].label : '14 hari terakhir'}
            </span>
          </div>

          {responseSeries.length === 0 ? (
            <div className="h-[220px] flex items-center justify-center text-xs text-[var(--text-secondary)] text-center px-4">
              Belum ada riwayat pemeriksaan untuk menampilkan grafik respons.
            </div>
          ) : responseSeries.length === 1 ? (
            <div className="h-[220px] relative flex flex-col justify-center">
              <div className="absolute inset-0 flex flex-col justify-between py-2 pointer-events-none" aria-hidden="true">
                {[0, 1, 2, 3, 4].map((line) => (
                  <div key={line} className="w-full border-t border-[var(--border-color)]" />
                ))}
              </div>
              <div className="relative z-10 flex flex-col items-center gap-4 text-center px-4">
                <div className="flex items-center gap-3">
                  <span
                    className="w-3 h-3 rounded-full bg-[#f5b84b]"
                    style={{ boxShadow: '0 0 0 6px rgba(245, 184, 75, 0.22)' }}
                    aria-hidden="true"
                  />
                  <span className="font-mono-num text-sm font-semibold text-[var(--status-warning)]">
                    {responseSeries[0].avgResponseMs} ms
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-[var(--text-muted)] max-w-md">
                  Baru 1 titik data ({responseSeries[0].label}). Garis tren muncul setelah pengecekan hari berikutnya.
                </p>
              </div>
            </div>
          ) : (
            <div className="h-[220px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={responseSeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid stroke="var(--border-color)" vertical={false} />
                  <XAxis dataKey="label" tick={AXIS_TICK} axisLine={false} tickLine={false} />
                  <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Area
                    type="monotone"
                    dataKey="avgResponseMs"
                    name="Respons (ms)"
                    stroke="#f5b84b"
                    fill="#f5b84b"
                    fillOpacity={0.12}
                    strokeWidth={2.5}
                    dot={{ r: 3, fill: '#f5b84b', strokeWidth: 0 }}
                    activeDot={{ r: 5, fill: '#f5b84b' }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-[22px] flex flex-col items-center justify-between gap-4">
          <h2 className="self-start font-display text-[17px] font-semibold text-[var(--text-primary)]">Distribusi kesehatan</h2>

          <div className="relative w-[180px] h-[180px]">
            <svg
              role="img"
              aria-label={`${healthyProjects} dari ${totalProjects} proyek sehat`}
              width="180"
              height="180"
              viewBox="0 0 180 180"
              fill="none"
              strokeWidth="18"
            >
              {ringSegments.map((seg, idx) =>
                seg.full ? (
                  <circle key={idx} cx="90" cy="90" r="74" stroke={seg.color} />
                ) : (
                  <path key={idx} d={seg.d} stroke={seg.color} strokeLinecap="butt" />
                )
              )}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono-num text-[36px] font-semibold leading-none text-[var(--text-primary)]">
                {healthyProjects}/{totalProjects}
              </span>
              <span className="text-xs text-[var(--text-secondary)] mt-1">sehat</span>
            </div>
          </div>

          <div className="self-stretch flex items-center justify-between text-sm text-[var(--text-muted)]">
            <span>Target uptime tercapai</span>
            <span className={`font-semibold ${uptimeTargetMet ? 'text-[var(--status-success)]' : 'text-[var(--text-secondary)]'}`}>
              {totalProjects === 0 ? '-' : uptimeTargetMet ? 'Ya' : 'Belum'}
            </span>
          </div>
        </div>
      </section>

      {/* Row 3: Projects + Recent Activities */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-[22px] min-w-0">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="font-display text-[17px] font-semibold text-[var(--text-primary)]">Proyek</h2>
            <Link to="/projects" className="text-xs font-medium text-[var(--brand-text)] hover:underline">
              Lihat semua
            </Link>
          </div>

          {projects.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)] py-6">
              Belum ada proyek. Tambahkan manual atau import dari akun Supabase Anda.
            </p>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="text-xs text-[var(--text-secondary)]">
                      <th className="py-2 pr-3 font-medium">Nama</th>
                      <th className="py-2 px-3 font-medium">Status</th>
                      <th className="py-2 px-3 font-medium">Respons</th>
                      <th className="py-2 px-3 font-medium">Riwayat cek</th>
                      <th className="py-2 pl-3 font-medium text-right">Cek</th>
                    </tr>
                  </thead>
                  <tbody>
                    {projects.map((p) => {
                      const checks = recentChecksByProject[p.id] || [];
                      const padCount = Math.max(0, 16 - checks.length);
                      const ticks = [
                        ...Array.from({ length: padCount }, () => null),
                        ...checks.slice(-16),
                      ];
                      return (
                        <tr key={p.id} className="border-t border-[var(--border-color)] hover:bg-[var(--bg-subtle)]/50 transition-colors">
                          <td className="py-3.5 pr-3">
                            <Link to={`/projects/${p.id}`} className="font-semibold text-[var(--text-primary)] hover:text-[var(--brand-text)]">
                              {p.project_name}
                            </Link>
                            <div className="font-mono-num text-[11px] text-[var(--text-secondary)] mt-0.5">{p.project_ref}</div>
                          </td>
                          <td className="py-3.5 px-3">
                            <StatusBadge status={p.current_health_status} />
                          </td>
                          <td className="py-3.5 px-3 font-mono-num text-[var(--text-primary)] whitespace-nowrap">
                            {formatMs(p.last_response_time_ms)}
                          </td>
                          <td className="py-3.5 px-3">
                            <div className="flex items-center gap-[3px]" aria-label={`Riwayat 16 pemeriksaan terakhir ${p.project_name}`}>
                              {ticks.map((t, idx) => (
                                <span
                                  key={idx}
                                  title={
                                    t
                                      ? `${t.health_status} | ${t.response_time_ms ?? '-'} ms | ${formatJakartaDateTime(t.checked_at)}`
                                      : 'Belum ada pemeriksaan'
                                  }
                                  className="w-[6px] h-[22px] rounded-[2px] hover:scale-y-110 transition-transform"
                                  style={{ backgroundColor: tickColor(t?.health_status) }}
                                />
                              ))}
                            </div>
                          </td>
                          <td className="py-3.5 pl-3 text-right">
                            <Button
                              variant="secondary"
                              size="sm"
                              loading={busyProjectId === p.id}
                              onClick={() => handleQuickCheck(p)}
                              aria-label={`Cek sekarang ${p.project_name}`}
                              title="Cek sekarang"
                              className="!px-2.5"
                            >
                              {busyProjectId !== p.id && <Play className="h-3.5 w-3.5" aria-hidden="true" />}
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="divide-y divide-[var(--border-color)] md:hidden">
                {projects.map((p) => {
                  const checks = recentChecksByProject[p.id] || [];
                  const padCount = Math.max(0, 12 - checks.length);
                  const ticks = [...Array.from({ length: padCount }, () => null), ...checks.slice(-12)];
                  return (
                    <div key={p.id} className="py-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link to={`/projects/${p.id}`} className="font-semibold text-sm text-[var(--text-primary)] block truncate">
                            {p.project_name}
                          </Link>
                          <div className="font-mono-num text-[11px] text-[var(--text-secondary)]">{p.project_ref}</div>
                        </div>
                        <StatusBadge status={p.current_health_status} />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <span className="font-mono-num text-xs text-[var(--text-muted)]">{formatMs(p.last_response_time_ms)}</span>
                          <div className="flex items-center gap-[3px]">
                            {ticks.map((t, idx) => (
                              <span key={idx} className="w-[5px] h-4 rounded-[2px]" style={{ backgroundColor: tickColor(t?.health_status) }} />
                            ))}
                          </div>
                        </div>
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={busyProjectId === p.id}
                          onClick={() => handleQuickCheck(p)}
                          aria-label={`Cek sekarang ${p.project_name}`}
                        >
                          {busyProjectId !== p.id && <Play className="h-3.5 w-3.5" aria-hidden="true" />}
                          Cek
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="lg:col-span-4 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-[22px] flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-[17px] font-semibold text-[var(--text-primary)]">Aktivitas terbaru</h2>
            <Link to="/activity-logs" className="text-xs font-medium text-[var(--brand-text)] hover:underline">
              Lihat log
            </Link>
          </div>
          {activities.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)] py-3">Belum ada aktivitas tercatat.</p>
          ) : (
            <ul className="space-y-4">
              {activities.slice(0, 5).map((a) => (
                <li key={a.id} className="flex items-start gap-3">
                  <span
                    className="w-2 h-2 rounded-full mt-1.5 shrink-0"
                    style={{ backgroundColor: dotColor(a.status) }}
                    aria-hidden="true"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-[13px] font-medium text-[var(--text-primary)] leading-snug line-clamp-1">
                      {a.event_type.replace(/_/g, ' ')}
                    </div>
                    <div className="text-xs text-[var(--text-secondary)] line-clamp-1 mt-0.5">{a.message}</div>
                  </div>
                  <span className="font-mono-num text-xs text-[var(--text-secondary)] shrink-0">
                    {formatJakartaTimeShort(a.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Row 4: 14-day checks bar strip */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-[22px] flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-[17px] font-semibold text-[var(--text-primary)]">Check berhasil vs gagal · 14 hari</h2>
          <div className="flex items-center gap-4 text-xs text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[var(--status-success-solid)]" aria-hidden="true" />
              Berhasil
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[var(--status-danger-solid)]" aria-hidden="true" />
              Gagal
            </span>
          </div>
        </div>

        <div className="h-[110px] flex items-end gap-2">
          {daily14.map((d) => {
            const isHovered = hoveredDay?.key === d.key;
            if (!d.total) {
              return (
                <button
                  key={d.key}
                  type="button"
                  onMouseEnter={() => setHoveredDay(d)}
                  onMouseLeave={() => setHoveredDay(null)}
                  onFocus={() => setHoveredDay(d)}
                  onBlur={() => setHoveredDay(null)}
                  title={`${d.label}: 0 pemeriksaan`}
                  aria-label={`${d.label}: 0 pemeriksaan`}
                  className={`flex-1 min-w-0 h-[6px] rounded-t-[4px] transition-opacity ${hoveredDay && !isHovered ? 'opacity-50' : 'opacity-100'}`}
                  style={{ backgroundColor: 'var(--tick-empty)' }}
                />
              );
            }
            const pct = Math.max(12, Math.round((d.total / maxDailyTotal) * 100));
            const failPct = Math.round((d.failed / d.total) * 100);
            const successPct = 100 - failPct;
            return (
              <button
                key={d.key}
                type="button"
                onMouseEnter={() => setHoveredDay(d)}
                onMouseLeave={() => setHoveredDay(null)}
                onFocus={() => setHoveredDay(d)}
                onBlur={() => setHoveredDay(null)}
                title={`${d.label}: ${d.success} berhasil, ${d.failed} gagal`}
                aria-label={`${d.label}: ${d.success} berhasil, ${d.failed} gagal`}
                className={`flex-1 min-w-0 flex flex-col justify-end rounded-t-[4px] overflow-hidden transition-all ${
                  isHovered ? 'ring-1 ring-[var(--brand-primary)] ring-offset-1 ring-offset-[var(--bg-surface)]' : hoveredDay ? 'opacity-65' : ''
                }`}
                style={{ height: `${pct}%` }}
              >
                {d.failed > 0 && (
                  <span
                    className="w-full block"
                    style={{ height: `${failPct}%`, backgroundColor: 'var(--status-danger-solid)' }}
                  />
                )}
                {d.success > 0 && (
                  <span
                    className="w-full block"
                    style={{ height: `${successPct}%`, backgroundColor: 'var(--status-success-solid)' }}
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 font-mono-num text-[11px] text-[var(--text-secondary)]">
          <span>{firstDayLabel}</span>
          <span className={`text-center truncate ${hoveredDay ? 'text-[var(--text-primary)] font-medium' : ''}`}>
            {hoveredDay ? `${hoveredDay.label} · ${hoveredDay.success} berhasil, ${hoveredDay.failed} gagal` : barCenterNote}
          </span>
          <span>{lastDayLabel}</span>
        </div>
      </section>

      {/* Aplikasi Web Saya Quick-Launcher */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-[22px] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-[17px] font-semibold text-[var(--text-primary)]">Aplikasi Web Saya</h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">Pintasan cepat ke web yang sudah live beserta status database terkait.</p>
          </div>
          <Link to="/apps" className="text-xs font-medium text-[var(--brand-text)] hover:underline">
            Kelola semua
          </Link>
        </div>

        {webApps.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)] py-2">
            Belum ada aplikasi web tersimpan. Tambahkan di menu My Apps untuk menampilkan ikon dan pintasan cepat.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {webApps.map((app) => {
              let host = app.app_url;
              try { host = new URL(app.app_url).hostname; } catch { /* keep raw */ }
              const uptimeStatus = app.uptime_status && app.uptime_status !== 'unknown'
                ? app.uptime_status
                : null;
              const dotStatus = uptimeStatus === 'online'
                ? 'healthy'
                : uptimeStatus === 'degraded'
                  ? 'warning'
                  : uptimeStatus === 'down'
                    ? 'unreachable'
                    : app.project?.current_health_status;
              return (
                <a
                  key={app.id}
                  href={safeExternalUrl(app.app_url) || '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center gap-3 p-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] hover:border-[var(--hero-border)] hover:bg-[var(--bg-subtle)] transition-colors min-w-0"
                >
                  <AppIcon iconUrl={app.icon_url} name={app.app_name} size="sm" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[13px] font-semibold text-[var(--text-primary)] truncate">{app.app_name}</span>
                      {dotStatus && (
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          title={
                            uptimeStatus
                              ? `Web: ${uptimeStatus}${app.last_response_time_ms !== null ? ` (${app.last_response_time_ms} ms)` : ''}`
                              : `Database: ${dotStatus}`
                          }
                          style={{ backgroundColor: tickColor(dotStatus) }}
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <div className="font-mono-num text-[11px] text-[var(--text-secondary)] truncate">
                      {host}
                      {uptimeStatus && app.last_response_time_ms !== null ? ` · ${app.last_response_time_ms}ms` : ''}
                    </div>
                  </div>
                  <ExternalLink className="h-3.5 w-3.5 text-[var(--text-secondary)] group-hover:text-[var(--brand-text)] shrink-0 transition-colors" aria-hidden="true" />
                </a>
              );
            })}
          </div>
        )}
      </section>

      {/* Row 5: Data Activity + System Health + Upcoming Monitoring */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-[22px]">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-[17px] font-semibold text-[var(--text-primary)]">Data Masuk (24 Jam)</h2>
            <Link to="/data-activity" className="text-xs font-medium text-[var(--brand-text)] hover:underline">Lihat detail</Link>
          </div>
          {(dataActivity?.events || []).length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)] py-3">
              Belum ada perubahan baris terdeteksi dalam 24 jam terakhir. Baseline dipantau dari {dataActivity?.summary?.tablesMonitored || 0} tabel aktif.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--border-color)] text-xs">
              {dataActivity.events.map((ev) => (
                <li key={ev.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--text-primary)] truncate">{ev.project_name}</div>
                    <code className="font-mono-num text-[11px] text-[var(--text-secondary)]">{ev.table_name}</code>
                  </div>
                  <div className="font-mono-num shrink-0 whitespace-nowrap">
                    <span className="text-[var(--status-success)] font-medium">+{ev.inserts_delta}</span>{' '}
                    <span className="text-[var(--text-secondary)]">~{ev.updates_delta}</span>{' '}
                    <span className="text-[var(--status-warning)]">-{ev.deletes_delta}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <SystemHealthPanel status={systemStatus} />

        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-[22px]">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-[17px] font-semibold text-[var(--text-primary)]">Upcoming Monitoring</h2>
            <Link to="/scheduler" className="text-xs font-medium text-[var(--brand-text)] hover:underline">Scheduler</Link>
          </div>
          {(scheduler?.upcoming || []).length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">Tidak ada jadwal monitoring aktif.</p>
          ) : (
            <ul className="divide-y divide-[var(--border-color)] text-xs">
              {scheduler.upcoming.slice(0, 5).map((u) => (
                <li key={u.id} className="py-2.5 flex items-center justify-between gap-2">
                  <span className="font-medium text-[var(--text-primary)] truncate">{u.project_name}</span>
                  <span className="font-mono-num text-[11px] text-[var(--text-secondary)] shrink-0">
                    {u.next_check_at ? formatJakartaDateTime(u.next_check_at) : 'Segera'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
