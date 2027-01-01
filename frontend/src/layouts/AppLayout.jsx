import { useState, useEffect, useCallback, useMemo } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { PanelLeftClose, PanelLeftOpen, Menu, X, Bell, Sun, Moon, LogOut, FlaskConical, LayoutGrid, Globe, Database, Activity } from 'lucide-react';
import { BrandLogo } from '../components/common/BrandLogo.jsx';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { NAV_GROUPS, getBreadcrumb } from './navItems.js';
import { useTheme } from '../contexts/ThemeContext.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';
import { dbpulseApi } from '../services/dbpulseApi.js';

export function AppLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [projectCount, setProjectCount] = useState(0);
  const [appsCount, setAppsCount] = useState(0);
  const [systemHealthy, setSystemHealthy] = useState('unknown');
  const location = useLocation();
  const navigate = useNavigate();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { user, signOut } = useAuth();

  const refreshHeader = useCallback(async () => {
    try {
      const [notifRes, sysRes, projRes, appsRes] = await Promise.all([
        dbpulseApi.listNotifications(true),
        dbpulseApi.systemStatus(),
        dbpulseApi.listProjects({ page: 1, pageSize: 1 }),
        dbpulseApi.listApps(),
      ]);
      setUnreadCount(notifRes?.unreadCount || 0);
      setProjectCount(projRes?.total || 0);
      setAppsCount(appsRes?.total || 0);
      setSystemHealthy(sysRes?.database?.status === 'healthy' ? 'healthy' : 'warning');
    } catch {
      setSystemHealthy('warning');
    }
  }, []);

  useEffect(() => {
    refreshHeader();
  }, [refreshHeader, location.pathname]);

  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const crumbs = getBreadcrumb(location.pathname);
  const outletContext = useMemo(() => ({ refreshHeader }), [refreshHeader]);
  const displayEmail = user?.email ? user.email.replace(/@users\.dbpulse\.app$/i, '') : '-';
  const mobileBottomItems = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutGrid },
    { to: '/apps', label: 'Apps', icon: Globe },
    { to: '/projects', label: 'Projects', icon: Database },
    { to: '/monitoring', label: 'Monitor', icon: Activity },
  ];

  const renderLinks = (isMobile = false) =>
    NAV_GROUPS.map((group) => (
      <div key={group.label}>
        {(!collapsed || isMobile) && (
          <div className="px-3 mb-1.5 text-[11px] font-semibold text-[var(--text-group)]">
            {group.label}
          </div>
        )}
        <ul className="space-y-1">
          {group.items.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  onClick={() => isMobile && setMobileOpen(false)}
                  title={collapsed && !isMobile ? item.label : undefined}
                  aria-label={item.label}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 min-h-[42px] rounded-[10px] px-3 text-[13.5px] transition-colors ${
                      collapsed && !isMobile ? 'justify-center px-0' : ''
                    } ${
                      isActive
                        ? 'bg-[var(--brand-tint)] text-[var(--brand-text)] font-semibold'
                        : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] font-medium'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon className="h-4 w-4 shrink-0 opacity-85" aria-hidden="true" />
                      {(!collapsed || isMobile) && <span className="truncate flex-1">{item.label}</span>}
                      {(!collapsed || isMobile) && isActive && item.to !== '/projects' && item.to !== '/apps' && item.to !== '/notifications' && (
                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-success-solid)] shrink-0" aria-hidden="true" />
                      )}
                      {(!collapsed || isMobile) && item.to === '/apps' && appsCount > 0 && (
                        <span className="font-mono-num text-xs text-[var(--text-secondary)] shrink-0">
                          {appsCount}
                        </span>
                      )}
                      {(!collapsed || isMobile) && item.to === '/projects' && projectCount > 0 && (
                        <span className="font-mono-num text-xs text-[var(--text-secondary)] shrink-0">
                          {projectCount}
                        </span>
                      )}
                      {(!collapsed || isMobile) && item.to === '/notifications' && unreadCount > 0 && (
                        <span className="font-mono-num px-1.5 py-0.5 rounded-full bg-[var(--brand-primary)] text-[var(--brand-cta-text)] text-[10px] font-semibold">
                          {unreadCount}
                        </span>
                      )}
                    </>
                  )}
                </NavLink>
              </li>
            );
          })}
        </ul>
      </div>
    ));

  return (
    <div className="min-h-screen flex bg-[var(--bg-app)] text-[var(--text-primary)]">
      {/* Desktop Sidebar */}
      <aside className={`hidden lg:flex flex-col shrink-0 h-screen sticky top-0 border-r border-[var(--border-color)] bg-[var(--bg-sidebar)] transition-[width] duration-200 ${collapsed ? 'w-[68px]' : 'w-[232px]'}`}>
        <div className={`h-[78px] flex items-center ${collapsed ? 'justify-center px-2' : 'px-[22px]'}`}>
          <NavLink to="/dashboard" aria-label="DBPulse Dashboard">
            <BrandLogo compact={collapsed} />
          </NavLink>
        </div>
        <nav className="flex-1 overflow-y-auto px-[14px] pb-4 space-y-5">{renderLinks(false)}</nav>
        <div className="p-2.5 border-t border-[var(--border-color)]">
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
            className={`w-full flex items-center gap-2 min-h-[38px] rounded-[10px] px-3 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] ${collapsed ? 'justify-center px-0' : ''}`}
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" aria-hidden="true" /> : <><PanelLeftClose className="h-4 w-4" aria-hidden="true" /><span>Ciutkan sidebar</span></>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-black/60" onClick={() => setMobileOpen(false)} aria-hidden="true" />
          <aside className="relative z-10 w-[264px] max-w-[85vw] h-full flex flex-col bg-[var(--bg-sidebar)] border-r border-[var(--border-color)]">
            <div className="h-[72px] px-4 flex items-center justify-between border-b border-[var(--border-color)]">
              <BrandLogo />
              <button type="button" onClick={() => setMobileOpen(false)} aria-label="Tutup menu" className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-[10px] hover:bg-[var(--bg-subtle)]">
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-5">{renderLinks(true)}</nav>
            <div className="p-3 border-t border-[var(--border-color)] bg-[var(--bg-subtle)]/50 space-y-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--text-primary)] truncate">{user?.full_name || 'Pengguna'}</div>
                  <div className="font-mono-num text-[11px] text-[var(--text-secondary)] truncate">{displayEmail}</div>
                </div>
                {user?.is_demo ? (
                  <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--status-warning-bg)] text-[var(--status-warning)] border border-[var(--status-warning)]/25">
                    Demo
                  </span>
                ) : user?.role === 'admin' ? (
                  <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--brand-tint)] text-[var(--brand-text)] border border-[var(--hero-border)]">
                    Admin
                  </span>
                ) : (
                  <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-color)]">
                    User
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={async () => {
                  setMobileOpen(false);
                  await signOut();
                  navigate('/login');
                }}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] transition-colors"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Keluar dari Akun
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-14 px-3.5 sm:px-4 lg:px-7 flex items-center justify-between gap-2.5 sm:gap-3 border-b border-[var(--border-color)] bg-[var(--bg-sidebar)]/92 backdrop-blur-md">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden min-h-[40px] px-2.5 inline-flex items-center justify-center gap-1.5 rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-primary)] shrink-0"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Menu</span>
            </button>
            <nav className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] truncate" aria-label="Breadcrumb">
              {crumbs.map((c, i) => (
                <span key={`${c}-${i}`} className="flex items-center gap-1.5">
                  {i > 0 && <span className="opacity-50">/</span>}
                  <span className={i === crumbs.length - 1 ? 'font-medium text-[var(--text-primary)]' : ''}>{c}</span>
                </span>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:flex items-center gap-1.5">
              <StatusBadge status={systemHealthy === 'healthy' ? 'healthy' : 'warning'}>
                <span className="inline-flex items-center gap-1.5">
                  <span className={`w-1.5 h-1.5 rounded-full ${systemHealthy === 'healthy' ? 'bg-[var(--status-success-solid)]' : 'bg-[var(--status-warning-solid)]'}`} aria-hidden="true" />
                  {systemHealthy === 'healthy' ? 'System OK' : 'Degraded'}
                </span>
              </StatusBadge>
            </div>
            <button
              type="button"
              onClick={() => navigate('/notifications')}
              aria-label="Notifikasi"
              className="relative min-h-[40px] min-w-[40px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {unreadCount > 0 && (
                <span className="font-mono-num absolute -top-1 -right-1 h-4 min-w-[16px] px-1 rounded-full bg-[var(--status-danger-solid)] text-white dark:text-[#1a0806] text-[10px] font-semibold inline-flex items-center justify-center">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Ganti tema Light atau Dark"
              className="min-h-[40px] min-w-[40px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              {resolvedTheme === 'dark' ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
            </button>
            <div className="hidden md:flex items-center gap-2 pl-2.5 ml-1 border-l border-[var(--border-color)] text-xs">
              <span className="font-medium text-[var(--text-primary)] truncate max-w-[130px]">{user?.full_name || 'Pengguna'}</span>
              {user?.is_demo ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--status-warning-bg)] text-[var(--status-warning)] border border-[var(--status-warning)]/25">
                  Demo
                </span>
              ) : user?.role === 'admin' ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--brand-tint)] text-[var(--brand-text)] border border-[var(--hero-border)]">
                  Admin
                </span>
              ) : null}
              <button
                type="button"
                onClick={async () => {
                  await signOut();
                  navigate('/login');
                }}
                aria-label="Keluar"
                title="Logout"
                className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:text-[var(--status-danger)] hover:bg-[var(--bg-subtle)]"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-3.5 sm:px-7 py-4 sm:py-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-8 space-y-5">
          {user?.is_demo && (
            <div className="rounded-xl border border-[var(--status-warning)]/30 bg-[var(--status-warning-bg)] px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <FlaskConical className="h-4 w-4 mt-0.5 shrink-0 text-[var(--status-warning)]" aria-hidden="true" />
                <p className="text-xs leading-relaxed text-[var(--text-primary)]">
                  <strong className="font-semibold text-[var(--status-warning)]">Mode Demo:</strong>{' '}
                  Data proyek, grafik, dan log di akun ini menggunakan contoh sandbox. Fitur <strong>Cek Uptime</strong> pada Daftar Aplikasi berjalan langsung ke situs publik asli.
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await signOut();
                  navigate('/login?mode=register');
                }}
                className="shrink-0 inline-flex items-center justify-center min-h-[38px] sm:min-h-[34px] px-3.5 rounded-[9px] bg-[var(--brand-primary)] text-[var(--brand-cta-text)] text-xs font-semibold hover:opacity-90 transition-opacity"
              >
                Daftar Akun Gratis
              </button>
            </div>
          )}
          <Outlet context={outletContext} />
        </main>

        {/* Mobile Bottom Navigation Bar */}
        <nav
          aria-label="Navigasi utama mobile"
          className="fixed bottom-0 inset-x-0 z-30 lg:hidden border-t border-[var(--border-color)] bg-[var(--bg-sidebar)]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
        >
          <div className="grid grid-cols-5 gap-1 px-1.5 py-1.5">
            {mobileBottomItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `relative min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10.5px] transition-colors ${
                      isActive
                        ? 'bg-[var(--brand-tint)] text-[var(--brand-text)] font-semibold'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-medium'
                    }`
                  }
                >
                  <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                  <span className="truncate max-w-full px-0.5">{item.label}</span>
                  {item.to === '/apps' && appsCount > 0 && (
                    <span className="sr-only">({appsCount} aplikasi)</span>
                  )}
                </NavLink>
              );
            })}
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Menu lainnya"
              className={`relative min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium transition-colors ${
                mobileOpen
                  ? 'bg-[var(--brand-tint)] text-[var(--brand-text)] font-semibold'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Menu className="h-[18px] w-[18px]" aria-hidden="true" />
              <span>Menu</span>
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-3.5 w-2 h-2 rounded-full bg-[var(--status-danger-solid)]" aria-hidden="true" />
              )}
            </button>
          </div>
        </nav>
      </div>
    </div>
  );
}
