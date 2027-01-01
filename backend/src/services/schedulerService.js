import { supabaseAdmin, isDbConfigured } from '../config/supabase.js';
import { getSystemSettings, getUserSettings, recordSchedulerRun } from './settingsService.js';
import { enqueueCheckJob, recoverStaleLocks, claimNextJobs, completeJob, failJob } from '../queues/jobQueue.js';
import { runAndPersistProjectCheck } from './checkRunnerService.js';
import { syncIntegration } from './integrationService.js';
import { recordAuditLog } from './auditService.js';
import { logger } from '../utils/logger.js';

export async function getSchedulerOverview(ownerId) {
  if (!isDbConfigured || !supabaseAdmin) {
    return { schedules: [], upcoming: [], pending: [], running: [], failed: [], settings: await getSystemSettings() };
  }

  const [schedulesRes, projectsRes, pendingRes, runningRes, failedRes, settings] = await Promise.all([
    supabaseAdmin.from('monitoring_schedules').select('*').eq('owner_id', ownerId).order('created_at', { ascending: false }),
    supabaseAdmin
      .from('projects')
      .select('id, project_name, project_ref, group_name, monitoring_enabled, interval_minutes, current_health_status, next_check_at, last_checked_at, is_sandbox')
      .eq('owner_id', ownerId)
      .eq('monitoring_enabled', true)
      .order('next_check_at', { ascending: true, nullsFirst: true })
      .limit(30),
    supabaseAdmin
      .from('monitoring_jobs')
      .select('*, projects!inner(project_name, project_ref, owner_id)')
      .eq('projects.owner_id', ownerId)
      .eq('status', 'pending')
      .order('scheduled_for', { ascending: true })
      .limit(30),
    supabaseAdmin
      .from('monitoring_jobs')
      .select('*, projects!inner(project_name, project_ref, owner_id)')
      .eq('projects.owner_id', ownerId)
      .eq('status', 'running')
      .order('locked_at', { ascending: false })
      .limit(20),
    supabaseAdmin
      .from('monitoring_jobs')
      .select('*, projects!inner(project_name, project_ref, owner_id)')
      .eq('projects.owner_id', ownerId)
      .eq('status', 'failed')
      .order('finished_at', { ascending: false })
      .limit(30),
    getUserSettings(ownerId),
  ]);

  return {
    schedules: schedulesRes.data || [],
    upcoming: projectsRes.data || [],
    pending: pendingRes.data || [],
    running: runningRes.data || [],
    failed: failedRes.data || [],
    settings,
  };
}

export async function upsertSchedule(ownerId, { scope, projectId = null, groupName = null, intervalMinutes, isPaused = false }) {
  if (scope === 'project') {
    if (!projectId) {
      const err = new Error('Project ID wajib diisi untuk jadwal per proyek.');
      err.statusCode = 400;
      throw err;
    }
    const { data: ownedProj, error: ownErr } = await supabaseAdmin
      .from('projects')
      .select('id')
      .eq('id', projectId)
      .eq('owner_id', ownerId)
      .maybeSingle();
    if (ownErr) throw ownErr;
    if (!ownedProj) {
      const err = new Error('Proyek tidak ditemukan atau bukan milik akun Anda.');
      err.statusCode = 403;
      throw err;
    }
  }

  const safeInterval = Math.min(10080, Math.max(5, Number(intervalMinutes) || 360));
  const nextRunAt = isPaused ? null : new Date(Date.now() + safeInterval * 60_000).toISOString();

  let existingQuery = supabaseAdmin
    .from('monitoring_schedules')
    .select('id')
    .eq('owner_id', ownerId)
    .eq('scope', scope);

  if (scope === 'project' && projectId) existingQuery = existingQuery.eq('project_id', projectId);
  if (scope === 'group' && groupName) existingQuery = existingQuery.eq('group_name', groupName);

  const { data: existing } = await existingQuery.maybeSingle();

  let row;
  if (existing) {
    const { data, error } = await supabaseAdmin
      .from('monitoring_schedules')
      .update({ interval_minutes: safeInterval, is_paused: isPaused, next_run_at: nextRunAt })
      .eq('id', existing.id)
      .select('*')
      .single();
    if (error) throw error;
    row = data;
  } else {
    const { data, error } = await supabaseAdmin
      .from('monitoring_schedules')
      .insert({
        owner_id: ownerId,
        scope,
        project_id: scope === 'project' ? projectId : null,
        group_name: scope === 'group' ? groupName : null,
        interval_minutes: safeInterval,
        is_paused: isPaused,
        next_run_at: nextRunAt,
      })
      .select('*')
      .single();
    if (error) throw error;
    row = data;
  }

  // Propagate interval changes directly to matching projects
  if (scope === 'global') {
    await supabaseAdmin
      .from('projects')
      .update({ interval_minutes: safeInterval, monitoring_enabled: !isPaused })
      .eq('owner_id', ownerId);
    await supabaseAdmin
      .from('user_settings')
      .upsert({ user_id: ownerId, default_interval_minutes: safeInterval }, { onConflict: 'user_id' });
  } else if (scope === 'group' && groupName) {
    await supabaseAdmin
      .from('projects')
      .update({ interval_minutes: safeInterval, monitoring_enabled: !isPaused })
      .eq('owner_id', ownerId)
      .eq('group_name', groupName);
  } else if (scope === 'project' && projectId) {
    await supabaseAdmin
      .from('projects')
      .update({
        interval_minutes: safeInterval,
        monitoring_enabled: !isPaused,
        current_health_status: isPaused ? 'disabled' : 'unknown',
      })
      .eq('owner_id', ownerId)
      .eq('id', projectId);
  }

  await recordAuditLog({
    ownerId,
    projectId: scope === 'project' ? projectId : null,
    eventType: 'scheduler_updated',
    status: 'success',
    message: `Jadwal ${scope} diperbarui menjadi setiap ${safeInterval} menit (${isPaused ? 'Dijeda' : 'Aktif'}).`,
  });

  return row;
}

/**
 * Enqueues due monitoring jobs and auto-syncs due Supabase integrations.
 * Can optionally process the claimed jobs immediately (ideal for GitHub Actions Cron).
 */
export async function runSchedulerTick({ processNow = false, workerId = `scheduler-${process.pid}`, ownerId = null } = {}) {
  if (!isDbConfigured || !supabaseAdmin) {
    return { enqueued: 0, deduplicated: 0, processed: 0, synced: 0 };
  }

  await recoverStaleLocks();
  await recordSchedulerRun();

  const settings = ownerId ? await getUserSettings(ownerId) : await getSystemSettings();
  const nowIso = new Date().toISOString();

  // Enqueue due monitoring checks (never probe demo sandbox projects)
  let dueProjQuery = supabaseAdmin
    .from('projects')
    .select('id, owner_id, next_check_at')
    .eq('monitoring_enabled', true)
    .eq('is_sandbox', false)
    .or(`next_check_at.is.null,next_check_at.lte.${nowIso}`);
  if (ownerId) dueProjQuery = dueProjQuery.eq('owner_id', ownerId);

  const { data: dueProjects } = await dueProjQuery;

  let enqueued = 0;
  let deduplicated = 0;
  for (const proj of dueProjects || []) {
    const res = await enqueueCheckJob({
      projectId: proj.id,
      triggerSource: 'scheduler',
      maxAttempts: settings.max_retries || 3,
    });
    if (res.created) enqueued += 1;
    if (res.deduplicated) deduplicated += 1;
  }

  // Trigger due automatic Supabase integrations sync
  let dueIntegQuery = supabaseAdmin
    .from('integrations')
    .select('id, owner_id')
    .eq('auto_sync_enabled', true)
    .eq('status', 'connected')
    .lte('next_sync_at', nowIso);
  if (ownerId) dueIntegQuery = dueIntegQuery.eq('owner_id', ownerId);

  const { data: dueIntegrations } = await dueIntegQuery;

  let synced = 0;
  for (const integ of dueIntegrations || []) {
    try {
      await syncIntegration(integ.owner_id, integ.id, 'automatic');
      synced += 1;
    } catch (err) {
      logger.warn('Auto-sync failed', { integrationId: integ.id, error: err?.message });
    }
  }

  let processed = 0;
  if (processNow) {
    let ownedProjectIds = null;
    if (ownerId) {
      const { data: owned } = await supabaseAdmin
        .from('projects')
        .select('id')
        .eq('owner_id', ownerId)
        .eq('is_sandbox', false);
      ownedProjectIds = new Set((owned || []).map((p) => p.id));
    }

    const jobs = await claimNextJobs({ workerId, limit: settings.concurrency || 3 });
    await Promise.all(
      jobs.map(async (job) => {
        if (ownedProjectIds && !ownedProjectIds.has(job.project_id)) {
          await supabaseAdmin
            .from('monitoring_jobs')
            .update({ status: 'pending', locked_by: null, locked_at: null, lock_expires_at: null })
            .eq('id', job.id);
          return;
        }
        try {
          await runAndPersistProjectCheck({
            projectId: job.project_id,
            jobId: job.id,
            triggerSource: job.trigger_source,
          });
          await completeJob(job.id);
          processed += 1;
        } catch (err) {
          await failJob(job, err?.message);
        }
      })
    );
  }

  return { enqueued, deduplicated, processed, synced };
}
