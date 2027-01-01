import { supabaseAdmin, isDbConfigured } from '../config/supabase.js';
import { getUserSettings } from './settingsService.js';
import { executeProjectCheck } from './monitoringEngine.js';
import { recordAuditLog } from './auditService.js';
import { createNotification } from './notificationService.js';
import { collectProjectTableActivity } from './dataActivityService.js';
import { decryptSecret } from '../utils/crypto.js';
import { logger } from '../utils/logger.js';

/**
 * Persists a monitoring check outcome, updates project state, writes audit logs,
 * and triggers deduplicated notifications (failure / recovery / high latency / invalid credential).
 */
export async function runAndPersistProjectCheck({ projectId, ownerId = null, jobId = null, triggerSource = 'manual' }) {
  if (!isDbConfigured || !supabaseAdmin) {
    const err = new Error('Database DBPulse belum dikonfigurasi.');
    err.statusCode = 503;
    throw err;
  }

  let projQuery = supabaseAdmin
    .from('projects')
    .select('*')
    .eq('id', projectId);
  if (ownerId) projQuery = projQuery.eq('owner_id', ownerId);

  const { data: project, error: projErr } = await projQuery.maybeSingle();

  if (projErr || !project) {
    const err = new Error('Proyek tidak ditemukan.');
    err.statusCode = 404;
    throw err;
  }

  if (project.is_sandbox) {
    const err = new Error('Proyek sandbox Mode Demo tidak melakukan koneksi ke database eksternal. Daftar akun pribadi gratis untuk memeriksa proyek Supabase Anda secara langsung.');
    err.statusCode = 400;
    throw err;
  }

  const [{ data: credential }, settings] = await Promise.all([
    supabaseAdmin
      .from('project_credentials')
      .select('*')
      .eq('project_id', project.id)
      .maybeSingle(),
    getUserSettings(project.owner_id),
  ]);

  let managementPat = null;
  if (project.integration_id) {
    const { data: integration } = await supabaseAdmin
      .from('integrations')
      .select('encrypted_pat, status')
      .eq('id', project.integration_id)
      .maybeSingle();
    if (integration?.encrypted_pat && integration.status === 'connected') {
      try {
        managementPat = decryptSecret(integration.encrypted_pat);
      } catch {
        managementPat = null;
      }
    }
  }

  const previousStatus = project.current_health_status;
  const result = await executeProjectCheck({
    project,
    credential,
    managementPat,
    settings,
  });

  // Insert monitoring log
  const { data: logRow } = await supabaseAdmin
    .from('monitoring_logs')
    .insert({
      project_id: project.id,
      job_id: jobId,
      trigger_source: triggerSource,
      check_mode: project.check_mode,
      health_status: result.healthStatus,
      response_time_ms: result.responseTimeMs,
      http_status: result.httpStatus,
      attempts: result.attempts,
      error_message: result.errorMessage,
      checked_at: result.checkedAt,
    })
    .select('*')
    .single();

  // Update project summary status
  const projectUpdates = {
    current_health_status: result.healthStatus,
    remote_status: result.remoteStatus ?? project.remote_status,
    last_response_time_ms: result.responseTimeMs,
    last_http_status: result.httpStatus,
    last_error_message: result.errorMessage,
    last_checked_at: result.checkedAt,
    next_check_at: result.nextCheckAt,
  };
  if (result.healthStatus === 'healthy' || result.healthStatus === 'warning') {
    projectUpdates.last_successful_check_at = result.checkedAt;
  }

  const { data: updatedProject } = await supabaseAdmin
    .from('projects')
    .update(projectUpdates)
    .eq('id', project.id)
    .select('*')
    .single();

  // Update credential status if checked
  if (credential) {
    await supabaseAdmin
      .from('project_credentials')
      .update({
        credential_status: result.credentialStatus,
        last_verified_at: result.credentialStatus === 'valid' ? result.checkedAt : credential.last_verified_at,
      })
      .eq('id', credential.id);
  }

  const auditBase = { ownerId: project.owner_id, projectId: project.id };

  // Record base check event
  await recordAuditLog({
    ...auditBase,
    eventType: triggerSource === 'manual' ? 'manual_check' : 'automatic_check',
    status: result.healthStatus === 'healthy' ? 'success' : result.healthStatus === 'warning' ? 'warning' : 'failed',
    message: `Pemeriksaan ${triggerSource} proyek ${project.project_name}: ${result.healthStatus} (${result.responseTimeMs ?? '-'} ms).`,
    metadata: {
      http_status: result.httpStatus,
      response_time_ms: result.responseTimeMs,
      attempts: result.attempts,
    },
  });

  // Failure / recovery / latency / invalid credential events & deduplicated notifications
  const isNowBad = result.healthStatus === 'unreachable' || result.healthStatus === 'paused';
  const wasBad = previousStatus === 'unreachable' || previousStatus === 'paused';

  if (isNowBad) {
    await recordAuditLog({
      ...auditBase,
      eventType: 'check_failed',
      status: 'failed',
      message: `${project.project_name} gagal diperiksa: ${result.errorMessage || result.healthStatus}`,
    });

    await createNotification({
      ownerId: project.owner_id,
      projectId: project.id,
      type: result.credentialStatus === 'invalid' ? 'credential_invalid' : 'check_failed',
      severity: 'danger',
      title: result.healthStatus === 'paused' ? `Proyek Paused: ${project.project_name}` : `Pemeriksaan Gagal: ${project.project_name}`,
      message: result.errorMessage || 'Database target tidak dapat dijangkau.',
    });
  } else if (wasBad && (result.healthStatus === 'healthy' || result.healthStatus === 'warning')) {
    await recordAuditLog({
      ...auditBase,
      eventType: 'check_recovered',
      status: 'success',
      message: `${project.project_name} kembali normal (${result.responseTimeMs} ms).`,
    });

    await createNotification({
      ownerId: project.owner_id,
      projectId: project.id,
      type: 'check_recovered',
      severity: 'success',
      title: `Proyek Pulih: ${project.project_name}`,
      message: `Koneksi database kembali sehat dengan response time ${result.responseTimeMs} ms.`,
      cooldownMinutes: 5,
    });
  } else if (result.healthStatus === 'warning') {
    await createNotification({
      ownerId: project.owner_id,
      projectId: project.id,
      type: 'high_latency',
      severity: 'warning',
      title: `Response Time Tinggi: ${project.project_name}`,
      message: result.errorMessage || `Latensi mencapai ${result.responseTimeMs} ms.`,
    });
  }

  let dataActivity = null;
  if (result.healthStatus === 'healthy' || result.healthStatus === 'warning') {
    try {
      dataActivity = await collectProjectTableActivity({
        project,
        credential,
        settings,
      });
    } catch (err) {
      logger.warn('Table activity collection skipped after check', {
        projectId: project.id,
        error: err?.message,
      });
    }
  }

  logger.info('Project check finished', {
    projectId: project.id,
    projectName: project.project_name,
    status: result.healthStatus,
    responseTimeMs: result.responseTimeMs,
  });

  return {
    project: updatedProject || project,
    log: logRow,
    result,
    dataActivity,
  };
}
