import {
  LayoutDashboard,
  LayoutGrid,
  Database,
  PlugZap,
  CalendarClock,
  Activity,
  TableProperties,
  Table2,
  ScrollText,
  Bell,
  BarChart3,
  Settings,
} from 'lucide-react';

export const NAV_GROUPS = [
  {
    label: 'Overview',
    items: [{ to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    label: 'Management',
    items: [
      { to: '/apps', label: 'My Apps', icon: LayoutGrid },
      { to: '/projects', label: 'Projects', icon: Database },
      { to: '/integration', label: 'Supabase Integration', icon: PlugZap },
    ],
  },
  {
    label: 'Operations',
    items: [
      { to: '/scheduler', label: 'Scheduler', icon: CalendarClock },
      { to: '/monitoring', label: 'Monitoring', icon: Activity },
      { to: '/data-activity', label: 'Data Activity', icon: TableProperties },
      { to: '/explorer', label: 'Table Explorer', icon: Table2 },
      { to: '/activity-logs', label: 'Activity Logs', icon: ScrollText },
    ],
  },
  {
    label: 'Insights & System',
    items: [
      { to: '/notifications', label: 'Notifications', icon: Bell },
      { to: '/analytics', label: 'Analytics', icon: BarChart3 },
      { to: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];

export function getBreadcrumb(pathname) {
  if (pathname.startsWith('/projects/')) return ['Management', 'Projects', 'Detail Proyek'];
  for (const g of NAV_GROUPS) {
    for (const item of g.items) {
      if (pathname === item.to) return [g.label, item.label];
    }
  }
  return ['DBPulse'];
}
