import { supabaseAdmin, isDbConfigured } from '../config/supabase.js';
import { encryptSecret, decryptSecret, maskSecret } from '../utils/crypto.js';
import { recordAuditLog } from './auditService.js';
import { createNotification } from './notificationService.js';

export async function testSupabasePat(pat) {
  const res = await fetch('https://api.supabase.com/v1/projects', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${pat}`,
      Accept: 'application/json',
    },
  });

  if (res.status === 401 || res.status === 403) {
    const err = new Error('Personal Access Token tidak valid atau tidak memiliki izin baca proyek.');
    err.statusCode = 401;
    throw err;
  }
  if (!res.ok) {
    const err = new Error(`Supabase Management API mengembalikan HTTP ${res.status}.`);
    err.statusCode = 502;
    throw err;
  }

  const projects = await res.json();
  return Array.isArray(projects) ? projects : [];
}

export async function listIntegrations(ownerId) {
  if (!isDbConfigured || !supabaseAdmin) return [];
  const { data, error } = await supabaseAdmin
    .from('integrations')
    .select('id, owner_id, provider, account_label, pat_masked, status, auto_sync_enabled, sync_interval_hours, last_sync_at, next_sync_at, last_error, created_at, updated_at')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false });
  if (error) throw error;

  const { data: logs } = await supabaseAdmin
    .from('sync_logs')
    .select('*')
    .order('started_at', { ascending: false })
    .limit(20);

  return { integrations: data || [], syncLogs: logs || [] };
}

export async function connectIntegration(ownerId, { accountLabel, pat, autoSyncEnabled = true, syncIntervalHours = 24 }) {
  const remoteProjects = await testSupabasePat(pat);
  const encryptedPat = encryptSecret(pat);
  const patMasked = maskSecret(pat);
  const nextSyncAt = autoSyncEnabled
    ? new Date(Date.now() + syncIntervalHours * 3600_000).toISOString()
    : null;

  const { data, error } = await supabaseAdmin
    .from('integrations')
    .insert({
      owner_id: ownerId,
      provider: 'supabase',
      account_label: accountLabel.trim(),
      encrypted_pat: encryptedPat,
      pat_masked: patMasked,
      status: 'connected',
      auto_sync_enabled: autoSyncEnabled,
      sync_interval_hours: syncIntervalHours,
      next_sync_at: nextSyncAt,
      last_error: null,
    })
    .select('id, owner_id, provider, account_label, pat_masked, status, auto_sync_enabled, sync_interval_hours, last_sync_at, next_sync_at, last_error, created_at, updated_at')
    .single();

  if (error) throw error;

  await recordAuditLog({
    ownerId,
    eventType: 'credential_updated',
    status: 'success',
    message: `Integrasi Supabase "${accountLabel}" dihubungkan (${remoteProjects.length} proyek ditemukan).`,
  });

  return { integration: data, remoteProjectCount: remoteProjects.length };
}

export async function fetchRemoteProjectsForIntegration(ownerId, integrationId) {
  const { data: integration, error } = await supabaseAdmin
    .from('integrations')
    .select('*')
    .eq('id', integrationId)
    .eq('owner_id', ownerId)
    .single();

  if (error || !integration) {
    const err = new Error('Integrasi Supabase tidak ditemukan.');
    err.statusCode = 404;
    throw err;
  }

  const pat = decryptSecret(integration.encrypted_pat);
  const remote = await testSupabasePat(pat);

  const { data: localProjects } = await supabaseAdmin
    .from('projects')
    .select('project_ref')
    .eq('owner_id', ownerId);
  const existingRefs = new Set((localProjects || []).map((p) => p.project_ref));

  return remote.map((rp) => ({
    project_ref: rp.id || rp.ref,
    project_name: rp.name,
    project_url: `https://${rp.id || rp.ref}.supabase.co`,
    region: rp.region || '',
    remote_status: rp.status || 'UNKNOWN',
    already_imported: existingRefs.has(rp.id || rp.ref),
  }));
}

export async function fetchAndMaybeStoreApiKey(pat, projectRef) {
  try {
    const res = await fetch(`https://api.supabase.com/v1/projects/${encodeURIComponent(projectRef)}/api-keys`, {
      headers: { Authorization: `Bearer ${pat}`, Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const keys = await res.json();
    const anon = Array.isArray(keys)
      ? keys.find((k) => k.name === 'anon') || keys.find((k) => String(k.api_key || '').startsWith('sb_publishable_'))
      : null;
    return anon?.api_key || null;
  } catch {
    return null;
  }
}

export async function importSelectedProjects(ownerId, integrationId, selectedRefs = []) {
  const { data: integration } = await supabaseAdmin
    .from('integrations')
    .select('*')
    .eq('id', integrationId)
    .eq('owner_id', ownerId)
    .single();

  if (!integration) {
    const err = new Error('Integrasi tidak ditemukan.');
    err.statusCode = 404;
    throw err;
  }

  const pat = decryptSecret(integration.encrypted_pat);
  const remote = await testSupabasePat(pat);
  const filtered = selectedRefs.length > 0 ? remote.filter((r) => selectedRefs.includes(r.id || r.ref)) : remote;

  let importedCount = 0;
  let updatedCount = 0;

  for (const rp of filtered) {
    const ref = rp.id || rp.ref;
    const url = `https://${ref}.supabase.co`;
    const { data: existing } = await supabaseAdmin
      .from('projects')
      .select('id')
      .eq('owner_id', ownerId)
      .eq('project_ref', ref)
      .maybeSingle();

    let projectId;
    if (existing) {
      await supabaseAdmin
        .from('projects')
        .update({
          integration_id: integration.id,
          project_name: rp.name,
          remote_status: rp.status || null,
        })
        .eq('id', existing.id);
      projectId = existing.id;
      updatedCount += 1;
    } else {
      const { data: created } = await supabaseAdmin
        .from('projects')
        .insert({
          owner_id: ownerId,
          integration_id: integration.id,
          project_name: rp.name,
          project_ref: ref,
          project_url: url,
          environment: 'production',
          connection_method: 'supabase_import',
          check_mode: 'rest_rpc',
          monitoring_enabled: true,
          current_health_status: rp.status === 'INACTIVE' || rp.status === 'PAUSED' ? 'paused' : 'unknown',
          remote_status: rp.status || null,
          interval_minutes: 360,
          next_check_at: new Date().toISOString(),
        })
        .select('id')
        .single();
      projectId = created?.id;
      importedCount += 1;
    }

    if (projectId) {
      const anonKey = await fetchAndMaybeStoreApiKey(pat, ref);
      if (anonKey) {
        await supabaseAdmin
          .from('project_credentials')
          .upsert(
            {
              project_id: projectId,
              encrypted_api_key: encryptSecret(anonKey),
              api_key_masked: maskSecret(anonKey),
              credential_status: 'valid',
            },
            { onConflict: 'project_id' }
          );
      } else {
        await supabaseAdmin
          .from('project_credentials')
          .upsert(
            { project_id: projectId, credential_status: 'missing' },
            { onConflict: 'project_id', ignoreDuplicates: true }
          );
      }
    }
  }

  return { importedCount, updatedCount, totalProcessed: filtered.length };
}

/**
 * Syncs remote Supabase projects metadata WITHOUT deleting local DBPulse projects
 * that are missing from the remote account.
 */
export async function syncIntegration(ownerId, integrationId, triggerSource = 'manual') {
  const { data: integration } = await supabaseAdmin
    .from('integrations')
    .select('*')
    .eq('id', integrationId)
    .eq('owner_id', ownerId)
    .single();

  if (!integration) {
    const err = new Error('Integrasi tidak ditemukan.');
    err.statusCode = 404;
    throw err;
  }

  const { data: syncLog } = await supabaseAdmin
    .from('sync_logs')
    .insert({
      integration_id: integration.id,
      trigger_source: triggerSource,
      status: 'running',
    })
    .select('*')
    .single();

  await recordAuditLog({
    ownerId,
    eventType: 'sync_started',
    status: 'success',
    message: `Sinkronisasi ${triggerSource} integrasi "${integration.account_label}" dimulai.`,
  });

  try {
    const pat = decryptSecret(integration.encrypted_pat);
    const remote = await testSupabasePat(pat);
    const imported = await importSelectedProjects(ownerId, integration.id, []);

    const nextSyncAt = integration.auto_sync_enabled
      ? new Date(Date.now() + (integration.sync_interval_hours || 24) * 3600_000).toISOString()
      : null;

    await supabaseAdmin
      .from('integrations')
      .update({
        status: 'connected',
        last_sync_at: new Date().toISOString(),
        next_sync_at: nextSyncAt,
        last_error: null,
      })
      .eq('id', integration.id);

    await supabaseAdmin
      .from('sync_logs')
      .update({
        status: 'success',
        remote_count: remote.length,
        imported_count: imported.importedCount,
        updated_count: imported.updatedCount,
        finished_at: new Date().toISOString(),
      })
      .eq('id', syncLog.id);

    await recordAuditLog({
      ownerId,
      eventType: 'sync_completed',
      status: 'success',
      message: `Sinkronisasi "${integration.account_label}" selesai: ${imported.importedCount} baru, ${imported.updatedCount} diperbarui.`,
    });

    return {
      remoteCount: remote.length,
      importedCount: imported.importedCount,
      updatedCount: imported.updatedCount,
    };
  } catch (err) {
    await supabaseAdmin
      .from('integrations')
      .update({
        status: err.statusCode === 401 ? 'invalid' : 'error',
        last_error: err.message,
      })
      .eq('id', integration.id);

    await supabaseAdmin
      .from('sync_logs')
      .update({
        status: 'failed',
        error_message: err.message,
        finished_at: new Date().toISOString(),
      })
      .eq('id', syncLog.id);

    await recordAuditLog({
      ownerId,
      eventType: 'sync_failed',
      status: 'failed',
      message: `Sinkronisasi "${integration.account_label}" gagal: ${err.message}`,
    });

    await createNotification({
      ownerId,
      type: err.statusCode === 401 ? 'integration_disconnected' : 'sync_failed',
      severity: 'danger',
      title: `Sinkronisasi Gagal: ${integration.account_label}`,
      message: err.message,
    });

    throw err;
  }
}
