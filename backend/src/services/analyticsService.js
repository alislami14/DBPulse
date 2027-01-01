import { supabaseAdmin, isDbConfigured } from '../config/supabase.js';
import { startOfJakartaDayIso } from '../utils/time.js';

export async function getAnalyticsOverview(ownerId, { range = '7d', from = '', to = '', projectId = '' } = {}) {
  if (!isDbConfigured || !supabaseAdmin) {
    return {
      stats: {
        totalProjects: 0,
        healthyProjects: 0,
        warningProjects: 0,
        unreachableProjects: 0,
        checksToday: 0,
        failedToday: 0,
        totalChecks: 0,
        successCount: 0,
        failureCount: 0,
        successRate: 0,
        failureRate: 0,
        avgResponseMs: 0,
        fastestResponseMs: 0,
        slowestResponseMs: 0,
      },
      activitySeries: [],
      responseSeries: [],
      daily14: [],
      recentChecksByProject: {},
      healthDistribution: [],
      projectComparison: [],
    };
  }

  const { data: projects } = await supabaseAdmin
    .from('projects')
    .select('id, project_name, current_health_status')
    .eq('owner_id', ownerId);

  const projectList = projects || [];
  const projectMap = new Map(projectList.map((p) => [p.id, p.project_name]));
  const ownedIds = new Set(projectList.map((p) => p.id));
  const projectIds = projectId
    ? (ownedIds.has(projectId) ? [projectId] : [])
    : projectList.map((p) => p.id);

  let startIso;
  let endIso = new Date().toISOString();
  if (range === 'custom' && from) {
    startIso = new Date(from).toISOString();
    if (to) {
      const end = new Date(to);
      end.setHours(23, 59, 59, 999);
      endIso = end.toISOString();
    }
  } else {
    const hours =
      range === '24h' ? 24 : range === '14d' ? 336 : range === '30d' ? 720 : range === '90d' ? 2160 : 168;
    startIso = new Date(Date.now() - hours * 3600_000).toISOString();
  }

  let logs = [];
  if (projectIds.length > 0) {
    const { data } = await supabaseAdmin
      .from('monitoring_logs')
      .select('project_id, health_status, response_time_ms, checked_at')
      .in('project_id', projectIds)
      .gte('checked_at', startIso)
      .lte('checked_at', endIso)
      .order('checked_at', { ascending: true })
      .limit(5000);
    logs = data || [];
  }

  const todayIso = startOfJakartaDayIso();
  const todayLogs = logs.filter((l) => l.checked_at >= todayIso);
  const checksToday = todayLogs.length;
  const failedToday = todayLogs.filter((l) => l.health_status === 'unreachable' || l.health_status === 'paused').length;
  const totalChecks = logs.length;
  const successLogs = logs.filter((l) => l.health_status === 'healthy' || l.health_status === 'warning');
  const failureLogs = logs.filter((l) => l.health_status === 'unreachable' || l.health_status === 'paused');

  const responseTimes = logs.map((l) => l.response_time_ms).filter((n) => typeof n === 'number' && n >= 0);
  const avgResponseMs = responseTimes.length ? Math.round(responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length) : 0;
  const fastestResponseMs = responseTimes.length ? Math.min(...responseTimes) : 0;
  const slowestResponseMs = responseTimes.length ? Math.max(...responseTimes) : 0;

  const successRate = totalChecks ? Number(((successLogs.length / totalChecks) * 100).toFixed(1)) : 0;
  const failureRate = totalChecks ? Number(((failureLogs.length / totalChecks) * 100).toFixed(1)) : 0;

  // Bucket by day (or hour if 24h)
  const bucketMap = new Map();
  const compMap = new Map();

  for (const log of logs) {
    const d = new Date(log.checked_at);
    const key =
      range === '24h'
        ? new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' }).format(d)
        : new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short' }).format(d);

    const b = bucketMap.get(key) || { label: key, success: 0, failed: 0, total: 0, respSum: 0, respCount: 0 };
    b.total += 1;
    if (log.health_status === 'healthy' || log.health_status === 'warning') b.success += 1;
    else b.failed += 1;
    if (typeof log.response_time_ms === 'number') {
      b.respSum += log.response_time_ms;
      b.respCount += 1;
    }
    bucketMap.set(key, b);

    const pName = projectMap.get(log.project_id) || 'Unknown';
    const c = compMap.get(pName) || { name: pName, success: 0, failed: 0 };
    if (log.health_status === 'healthy' || log.health_status === 'warning') c.success += 1;
    else c.failed += 1;
    compMap.set(pName, c);
  }

  const activitySeries = Array.from(bucketMap.values()).map((b) => ({
    label: b.label,
    success: b.success,
    failed: b.failed,
    total: b.total,
    avgResponseMs: b.respCount ? Math.round(b.respSum / b.respCount) : 0,
  }));

  const healthCounts = { healthy: 0, warning: 0, unreachable: 0, paused: 0, unknown: 0, disabled: 0 };
  for (const p of projectList) {
    if (healthCounts[p.current_health_status] !== undefined) healthCounts[p.current_health_status] += 1;
  }

  const jakartaDateKey = (date) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  const jakartaShortLabel = (date) =>
    new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: 'numeric',
      month: 'short',
    }).format(date);

  const daily14Map = new Map();
  const nowMs = Date.now();
  for (let i = 13; i >= 0; i -= 1) {
    const dayDate = new Date(nowMs - i * 86_400_000);
    const dk = jakartaDateKey(dayDate);
    if (!daily14Map.has(dk)) {
      daily14Map.set(dk, { key: dk, label: jakartaShortLabel(dayDate), success: 0, failed: 0, total: 0 });
    }
  }

  const recentChecksByProject = {};
  for (const log of logs) {
    const d = new Date(log.checked_at);
    const dk = jakartaDateKey(d);
    const dayEntry = daily14Map.get(dk);
    if (dayEntry) {
      dayEntry.total += 1;
      if (log.health_status === 'healthy' || log.health_status === 'warning') dayEntry.success += 1;
      else dayEntry.failed += 1;
    }

    if (!recentChecksByProject[log.project_id]) recentChecksByProject[log.project_id] = [];
    recentChecksByProject[log.project_id].push({
      health_status: log.health_status,
      response_time_ms: log.response_time_ms,
      checked_at: log.checked_at,
    });
  }

  for (const pid of Object.keys(recentChecksByProject)) {
    recentChecksByProject[pid] = recentChecksByProject[pid].slice(-16);
  }

  const daily14 = Array.from(daily14Map.values());

  const healthDistribution = [
    { name: 'Healthy', value: healthCounts.healthy, color: '#3ecf8e' },
    { name: 'Warning', value: healthCounts.warning, color: '#f5b84b' },
    { name: 'Unreachable', value: healthCounts.unreachable, color: '#ff7a6b' },
    { name: 'Paused', value: healthCounts.paused, color: '#7d938a' },
    { name: 'Unknown', value: healthCounts.unknown, color: '#5b7268' },
    { name: 'Disabled', value: healthCounts.disabled, color: '#3a4c45' },
  ].filter((x) => x.value > 0);

  return {
    stats: {
      totalProjects: projectList.length,
      healthyProjects: healthCounts.healthy,
      warningProjects: healthCounts.warning,
      unreachableProjects: healthCounts.unreachable + healthCounts.paused,
      checksToday,
      failedToday,
      totalChecks,
      successCount: successLogs.length,
      failureCount: failureLogs.length,
      successRate,
      failureRate,
      avgResponseMs,
      fastestResponseMs,
      slowestResponseMs,
    },
    activitySeries,
    responseSeries: activitySeries.map((x) => ({ label: x.label, avgResponseMs: x.avgResponseMs })),
    daily14,
    recentChecksByProject,
    healthDistribution,
    projectComparison: Array.from(compMap.values()),
  };
}
