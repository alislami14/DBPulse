import { supabaseAdmin, isDbConfigured } from '../config/supabase.js';
import { encryptSecret, maskSecret } from '../utils/crypto.js';
import { extractProjectRef, computeNextRunAt } from '../utils/time.js';
import { recordAuditLog } from './auditService.js';
import { TABLE_STATS_SETUP_SQL } from './dataActivityService.js';
import { assertSafePublicUrl, assertSafePostgresUrl, sanitizePostgrestSearch } from '../utils/ssrfGuard.js';

function mergeCredentialMeta(project, credential) {
  return {
    ...project,
    credential: credential
      ? {
          credential_status: credential.credential_status,
          api_key_masked: credential.api_key_masked || null,
          db_url_masked: credential.db_url_masked || null,
          rpc_endpoint: credential.rpc_endpoint || 'dbpulse_ping',
          rest_table_probe: credential.rest_table_probe || '',
          has_api_key: Boolean(credential.encrypted_api_key),
          has_db_url: Boolean(credential.encrypted_db_url),
          has_webhook_secret: Boolean(credential.encrypted_webhook_secret),
          webhook_secret_masked: credential.webhook_secret_masked || null,
          has_explorer_key: Boolean(credential.encrypted_explorer_key),
          explorer_key_masked: credential.explorer_key_masked || null,
          last_verified_at: credential.last_verified_at || null,
        }
      : {
          credential_status: 'missing',
          api_key_masked: null,
          db_url_masked: null,
          rpc_endpoint: 'dbpulse_ping',
          rest_table_probe: '',
          has_api_key: false,
          has_db_url: false,
          has_webhook_secret: false,
          webhook_secret_masked: null,
          has_explorer_key: false,
          explorer_key_masked: null,
          last_verified_at: null,
        },
  };
}

export async function listProjects(ownerId, { search = '', status = '', environment = '', page = 1, pageSize = 20 } = {}) {
  if (!isDbConfigured || !supabaseAdmin) return { rows: [], total: 0 };

  let query = supabaseAdmin
    .from('projects')
    .select('*', { count: 'exact' })
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false });

  if (search.trim()) {
    const clean = sanitizePostgrestSearch(search);
    if (clean) {
      query = query.or(`project_name.ilike.%${clean}%,project_ref.ilike.%${clean}%,group_name.ilike.%${clean}%`);
    }
  }
  if (status) query = query.eq('current_health_status', status);
  if (environment) query = query.eq('environment', environment);

  const from = (Math.max(1, Number(page)) - 1) * Number(pageSize);
  const { data, count, error } = await query.range(from, from + Number(pageSize) - 1);
  if (error) throw error;

  const projects = data || [];
  let credMap = new Map();
  if (projects.length > 0) {
    const { data: creds } = await supabaseAdmin
      .from('project_credentials')
      .select('project_id, credential_status, api_key_masked, db_url_masked, encrypted_api_key, encrypted_db_url, encrypted_webhook_secret, webhook_secret_masked, encrypted_explorer_key, explorer_key_masked, rpc_endpoint, rest_table_probe, last_verified_at')
      .in('project_id', projects.map((p) => p.id));
    credMap = new Map((creds || []).map((c) => [c.project_id, c]));
  }

  return {
    rows: projects.map((p) => mergeCredentialMeta(p, credMap.get(p.id))),
    total: count || 0,
  };
}

export async function getProjectDetail(ownerId, projectId) {
  const { data: project, error } = await supabaseAdmin
    .from('projects')
    .select('*')
    .eq('id', projectId)
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (error) throw error;
  if (!project) {
    const err = new Error('Proyek tidak ditemukan.');
    err.statusCode = 404;
    throw err;
  }

  const [{ data: credential }, { data: logs }, { data: errorLogs }, { data: tableSnapshots }, { data: dataActivityEvents }] = await Promise.all([
    supabaseAdmin
      .from('project_credentials')
      .select('project_id, credential_status, api_key_masked, db_url_masked, encrypted_api_key, encrypted_db_url, encrypted_webhook_secret, webhook_secret_masked, encrypted_explorer_key, explorer_key_masked, rpc_endpoint, rest_table_probe, last_verified_at')
      .eq('project_id', project.id)
      .maybeSingle(),
    supabaseAdmin
      .from('monitoring_logs')
      .select('*')
      .eq('project_id', project.id)
      .order('checked_at', { ascending: false })
      .limit(50),
    supabaseAdmin
      .from('monitoring_logs')
      .select('*')
      .eq('project_id', project.id)
      .in('health_status', ['unreachable', 'paused', 'warning'])
      .order('checked_at', { ascending: false })
      .limit(20),
    supabaseAdmin
      .from('project_table_snapshots')
      .select('schema_name, table_name, live_rows, total_inserts, total_updates, total_deletes, captured_at')
      .eq('project_id', project.id)
      .order('live_rows', { ascending: false }),
    supabaseAdmin
      .from('data_activity_events')
      .select('*')
      .eq('project_id', project.id)
      .order('detected_at', { ascending: false })
      .limit(25),
  ]);

  const responseChart = (logs || [])
    .slice()
    .reverse()
    .map((l) => ({
      label: new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(l.checked_at)),
      responseTimeMs: l.response_time_ms ?? 0,
      status: l.health_status,
    }));

  return {
    project: mergeCredentialMeta(project, credential),
    logs: logs || [],
    errorLogs: errorLogs || [],
    responseChart,
    tableSnapshots: tableSnapshots || [],
    dataActivityEvents: dataActivityEvents || [],
    tableStatsSetupSql: TABLE_STATS_SETUP_SQL,
  };
}

export async function createProject(ownerId, payload) {
  await assertSafePublicUrl(payload.project_url);
  if (payload.db_url?.trim()) {
    await assertSafePostgresUrl(payload.db_url.trim());
  }

  const projectRef = (payload.project_ref || extractProjectRef(payload.project_url) || '').trim();
  if (!projectRef) {
    const err = new Error('Project Reference tidak valid atau tidak dapat diekstrak dari URL.');
    err.statusCode = 400;
    throw err;
  }

  const intervalMinutes = Math.min(10080, Math.max(5, Number(payload.interval_minutes || 360)));
  const monitoringEnabled = payload.monitoring_enabled !== false;

  const { data: project, error } = await supabaseAdmin
    .from('projects')
    .insert({
      owner_id: ownerId,
      project_name: payload.project_name.trim(),
      project_ref: projectRef,
      project_url: payload.project_url.trim().replace(/\/+$/, ''),
      environment: payload.environment || 'production',
      group_name: payload.group_name?.trim() || 'Umum',
      connection_method: 'manual',
      check_mode: payload.check_mode || 'rest_rpc',
      monitoring_enabled: monitoringEnabled,
      is_sandbox: false,
      current_health_status: monitoringEnabled ? 'unknown' : 'disabled',
      interval_minutes: intervalMinutes,
      next_check_at: monitoringEnabled ? new Date().toISOString() : null,
    })
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      const dupErr = new Error('Proyek dengan Project Reference tersebut sudah ada di DBPulse.');
      dupErr.statusCode = 409;
      throw dupErr;
    }
    throw error;
  }

  const credPayload = {
    project_id: project.id,
    rpc_endpoint: payload.rpc_endpoint?.trim() || 'dbpulse_ping',
    rest_table_probe: payload.rest_table_probe?.trim() || null,
    credential_status: 'missing',
  };

  if (payload.api_key?.trim()) {
    credPayload.encrypted_api_key = encryptSecret(payload.api_key.trim());
    credPayload.api_key_masked = maskSecret(payload.api_key.trim());
    credPayload.credential_status = 'valid';
  }
  if (payload.db_url?.trim()) {
    credPayload.encrypted_db_url = encryptSecret(payload.db_url.trim());
    credPayload.db_url_masked = maskSecret(payload.db_url.trim());
    credPayload.credential_status = 'valid';
  }

  await supabaseAdmin.from('project_credentials').insert(credPayload);

  await recordAuditLog({
    ownerId,
    projectId: project.id,
    eventType: 'project_created',
    status: 'success',
    message: `Proyek "${project.project_name}" (${project.project_ref}) ditambahkan.`,
  });

  return project;
}

export async function updateProject(ownerId, projectId, payload) {
  const updates = {};
  if (payload.project_name !== undefined) updates.project_name = payload.project_name.trim();
  if (payload.project_url !== undefined) {
    await assertSafePublicUrl(payload.project_url);
    updates.project_url = payload.project_url.trim().replace(/\/+$/, '');
  }
  if (payload.db_url?.trim()) {
    await assertSafePostgresUrl(payload.db_url.trim());
  }
  if (payload.environment !== undefined) updates.environment = payload.environment;
  if (payload.group_name !== undefined) updates.group_name = payload.group_name.trim() || 'Umum';
  if (payload.check_mode !== undefined) updates.check_mode = payload.check_mode;
  if (payload.interval_minutes !== undefined) {
    updates.interval_minutes = Math.min(10080, Math.max(5, Number(payload.interval_minutes)));
    updates.next_check_at = computeNextRunAt(updates.interval_minutes);
  }
  if (payload.monitoring_enabled !== undefined) {
    updates.monitoring_enabled = Boolean(payload.monitoring_enabled);
    if (!updates.monitoring_enabled) {
      updates.current_health_status = 'disabled';
      updates.next_check_at = null;
    } else if (!updates.next_check_at) {
      updates.next_check_at = new Date().toISOString();
    }
  }

  const { data: updated, error } = await supabaseAdmin
    .from('projects')
    .update(updates)
    .eq('id', projectId)
    .eq('owner_id', ownerId)
    .select('*')
    .single();

  if (error) throw error;

  let credentialTouched = false;
  const credUpdates = {};
  if (payload.rpc_endpoint !== undefined) credUpdates.rpc_endpoint = payload.rpc_endpoint.trim() || 'dbpulse_ping';
  if (payload.rest_table_probe !== undefined) credUpdates.rest_table_probe = payload.rest_table_probe.trim() || null;

  if (payload.api_key?.trim()) {
    credUpdates.encrypted_api_key = encryptSecret(payload.api_key.trim());
    credUpdates.api_key_masked = maskSecret(payload.api_key.trim());
    credUpdates.credential_status = 'valid';
    credentialTouched = true;
  }
  if (payload.db_url?.trim()) {
    credUpdates.encrypted_db_url = encryptSecret(payload.db_url.trim());
    credUpdates.db_url_masked = maskSecret(payload.db_url.trim());
    credUpdates.credential_status = 'valid';
    credentialTouched = true;
  }

  if (Object.keys(credUpdates).length > 0) {
    await supabaseAdmin
      .from('project_credentials')
      .upsert({ project_id: projectId, ...credUpdates }, { onConflict: 'project_id' });
  }

  if (credentialTouched) {
    await recordAuditLog({
      ownerId,
      projectId,
      eventType: 'credential_updated',
      status: 'success',
      message: `Kredensial terenkripsi AES-256-GCM diperbarui untuk "${updated.project_name}".`,
    });
  } else if (payload.monitoring_enabled === false) {
    await recordAuditLog({
      ownerId,
      projectId,
      eventType: 'monitoring_stopped',
      status: 'success',
      message: `Monitoring dinonaktifkan untuk "${updated.project_name}".`,
    });
  } else if (payload.monitoring_enabled === true) {
    await recordAuditLog({
      ownerId,
      projectId,
      eventType: 'monitoring_started',
      status: 'success',
      message: `Monitoring diaktifkan untuk "${updated.project_name}".`,
    });
  } else {
    await recordAuditLog({
      ownerId,
      projectId,
      eventType: 'project_updated',
      status: 'success',
      message: `Proyek "${updated.project_name}" diperbarui.`,
    });
  }

  return updated;
}

export async function deleteProject(ownerId, projectId) {
  const { data: target } = await supabaseAdmin
    .from('projects')
    .select('id, project_name, project_ref')
    .eq('id', projectId)
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (!target) {
    const err = new Error('Proyek tidak ditemukan.');
    err.statusCode = 404;
    throw err;
  }

  // Only removes metadata inside DBPulse; NEVER touches the real Supabase project
  const { error } = await supabaseAdmin
    .from('projects')
    .delete()
    .eq('id', projectId)
    .eq('owner_id', ownerId);

  if (error) throw error;

  await recordAuditLog({
    ownerId,
    eventType: 'project_deleted',
    status: 'success',
    message: `Proyek "${target.project_name}" (${target.project_ref}) dihapus dari DBPulse (proyek Supabase asli tidak terpengaruh).`,
  });

  return { deleted: true, id: projectId };
}
