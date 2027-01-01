import { apiRequest } from './apiClient.js';

export const dbpulseApi = {
  // Auth
  login: (body) => apiRequest('/api/auth/login', { method: 'POST', body }),
  register: (body) => apiRequest('/api/auth/register', { method: 'POST', body }),
  demoLogin: () => apiRequest('/api/auth/demo', { method: 'POST' }),
  logout: () => apiRequest('/api/auth/logout', { method: 'POST' }),
  me: () => apiRequest('/api/auth/me'),
  updateProfile: (body) => apiRequest('/api/auth/profile', { method: 'PUT', body }),
  changePassword: (currentPassword, newPassword) =>
    apiRequest('/api/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } }),

  // System
  health: () => apiRequest('/api/health'),
  systemStatus: () => apiRequest('/api/system/status'),
  getSettings: () => apiRequest('/api/settings'),
  updateSettings: (body) => apiRequest('/api/settings', { method: 'PUT', body }),
  listActivityLogs: (params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null));
    return apiRequest(`/api/activity-logs?${qs.toString()}`);
  },

  // Projects
  listProjects: (params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null));
    return apiRequest(`/api/projects?${qs.toString()}`);
  },
  getProject: (id) => apiRequest(`/api/projects/${id}`),
  createProject: (body) => apiRequest('/api/projects', { method: 'POST', body }),
  updateProject: (id, body) => apiRequest(`/api/projects/${id}`, { method: 'PUT', body }),
  deleteProject: (id) => apiRequest(`/api/projects/${id}`, { method: 'DELETE' }),
  checkProject: (id) => apiRequest(`/api/projects/${id}/check`, { method: 'POST' }),
  bulkProjects: (ids, action) => apiRequest('/api/projects/bulk', { method: 'POST', body: { ids, action } }),

  // Integrations
  listIntegrations: () => apiRequest('/api/integrations'),
  connectIntegration: (body) => apiRequest('/api/integrations', { method: 'POST', body }),
  testIntegrationPat: (pat) => apiRequest('/api/integrations/test', { method: 'POST', body: { pat } }),
  fetchRemoteProjects: (id) => apiRequest(`/api/integrations/${id}/remote-projects`),
  importProjects: (integrationId, projectRefs) =>
    apiRequest('/api/integrations/import', { method: 'POST', body: { integrationId, projectRefs } }),
  syncIntegration: (id) => apiRequest(`/api/integrations/${id}/sync`, { method: 'POST' }),
  updateIntegration: (id, body) => apiRequest(`/api/integrations/${id}`, { method: 'PUT', body }),

  // Monitoring
  listMonitoring: () => apiRequest('/api/monitoring'),
  monitoringLogs: (params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null));
    return apiRequest(`/api/monitoring/logs?${qs.toString()}`);
  },
  runAllMonitoring: () => apiRequest('/api/monitoring/run', { method: 'POST' }),
  pauseMonitoring: (projectId) => apiRequest('/api/monitoring/pause', { method: 'POST', body: { projectId } }),
  resumeMonitoring: (projectId) => apiRequest('/api/monitoring/resume', { method: 'POST', body: { projectId } }),

  // Scheduler
  getScheduler: () => apiRequest('/api/scheduler'),
  updateScheduler: (body) => apiRequest('/api/scheduler', { method: 'PUT', body }),
  runSchedulerNow: () => apiRequest('/api/scheduler/run', { method: 'POST', body: { processNow: true } }),

  // Notifications
  listNotifications: (unread = false) => apiRequest(`/api/notifications${unread ? '?unread=true' : ''}`),
  markNotificationRead: (id) => apiRequest(`/api/notifications/${id}/read`, { method: 'PUT' }),
  markAllNotificationsRead: () => apiRequest('/api/notifications/read-all', { method: 'PUT' }),

  // Analytics
  getAnalyticsOverview: (params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null));
    return apiRequest(`/api/analytics/overview?${qs.toString()}`);
  },

  // Data Activity (pg_stat_user_tables delta monitor)
  getDataActivity: (params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null));
    return apiRequest(`/api/data-activity?${qs.toString()}`);
  },
  scanDataActivity: (projectId = '') =>
    apiRequest('/api/data-activity/scan', { method: 'POST', body: projectId ? { projectId } : {} }),

  // Web Apps Directory & Launcher (My Apps)
  listApps: (params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null));
    return apiRequest(`/api/apps?${qs.toString()}`);
  },
  resolveAppMeta: (url) => apiRequest('/api/apps/resolve', { method: 'POST', body: { url } }),
  createApp: (body) => apiRequest('/api/apps', { method: 'POST', body }),
  updateApp: (id, body) => apiRequest(`/api/apps/${id}`, { method: 'PUT', body }),
  refreshAppIcon: (id) => apiRequest(`/api/apps/${id}/refresh-icon`, { method: 'POST' }),
  deleteApp: (id) => apiRequest(`/api/apps/${id}`, { method: 'DELETE' }),
  checkAppUptime: (id) => apiRequest(`/api/apps/${id}/check`, { method: 'POST' }),
  checkAllAppsUptime: () => apiRequest('/api/apps/check-all', { method: 'POST' }),

  // Real-Time Webhook Events
  listWebhookEvents: (params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null));
    return apiRequest(`/api/webhooks/events?${qs.toString()}`);
  },
  getWebhookConfig: (projectId) => apiRequest(`/api/webhooks/config/${projectId}`),
  generateWebhookSecret: (projectId) => apiRequest(`/api/webhooks/config/${projectId}/secret`, { method: 'POST' }),
  sendTestWebhook: (projectId) => apiRequest(`/api/webhooks/config/${projectId}/test`, { method: 'POST' }),

  // Read-Only Admin Table Explorer
  listExplorerTables: (projectId) => apiRequest(`/api/explorer/${projectId}/tables`),
  previewTableRows: (projectId, tableName, params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null));
    return apiRequest(`/api/explorer/${projectId}/tables/${encodeURIComponent(tableName)}/rows?${qs.toString()}`);
  },
  saveExplorerCredential: (projectId, explorerKey) =>
    apiRequest(`/api/explorer/${projectId}/credential`, { method: 'PUT', body: { explorerKey } }),
};
