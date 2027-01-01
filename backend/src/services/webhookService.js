import crypto from 'node:crypto';
import { supabaseAdmin, isDbConfigured } from '../config/supabase.js';
import { encryptSecret, decryptSecret, maskSecret } from '../utils/crypto.js';
import { recordAuditLog } from './auditService.js';
import { createNotification } from './notificationService.js';

const SENSITIVE_FIELD_RE = /(password|secret|token|pat|api_key|apikey|db_url|encrypted|authorization|hash|otp|cookie|salt)/i;

export function verifySecretTimingSafe(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string') return false;
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Redacts sensitive keys and caps summary size so webhook_events stays compact and safe.
 */
export function sanitizeWebhookRecord(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return {};
  const out = {};
  const entries = Object.entries(record).slice(0, 12);
  for (const [key, value] of entries) {
    if (SENSITIVE_FIELD_RE.test(key)) {
      out[key] = '[REDACTED]';
    } else if (value === null || value === undefined) {
      out[key] = null;
    } else if (typeof value === 'string') {
      out[key] = value.length > 120 ? `${value.slice(0, 120)}...` : value;
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      out[key] = value;
    } else {
      const jsonStr = JSON.stringify(value);
      out[key] = jsonStr.length > 120 ? `${jsonStr.slice(0, 120)}...` : jsonStr;
    }
  }
  return out;
}

/**
 * Parses standard Supabase Database Webhook payloads or lightweight custom payloads.
 */
export function parseWebhookPayload(body) {
  const raw = body && typeof body === 'object' ? body : {};
  const rawType = String(raw.type || raw.event || 'CUSTOM').toUpperCase();
  const eventType = ['INSERT', 'UPDATE', 'DELETE'].includes(rawType) ? rawType : 'CUSTOM';
  const schemaName = String(raw.schema || 'public').slice(0, 64);
  const tableName = String(raw.table || 'unknown').slice(0, 64);

  const sourceRecord =
    eventType === 'DELETE'
      ? raw.old_record || raw.record || raw.data || {}
      : raw.record || raw.data || raw.old_record || {};

  const recordId =
    sourceRecord && sourceRecord.id !== undefined && sourceRecord.id !== null
      ? String(sourceRecord.id).slice(0, 100)
      : null;

  return {
    eventType,
    schemaName,
    tableName,
    recordId,
    summary: sanitizeWebhookRecord(sourceRecord),
  };
}

export async function getWebhookConfig(ownerId, projectId) {
  const { data: project, error } = await supabaseAdmin
    .from('projects')
    .select('id, project_name, project_ref')
    .eq('id', projectId)
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (error) throw error;
  if (!project) {
    const err = new Error('Proyek tidak ditemukan.');
    err.statusCode = 404;
    throw err;
  }

  const { data: cred } = await supabaseAdmin
    .from('project_credentials')
    .select('encrypted_webhook_secret, webhook_secret_masked')
    .eq('project_id', project.id)
    .maybeSingle();

  return {
    project,
    hasSecret: Boolean(cred?.encrypted_webhook_secret),
    secretMasked: cred?.webhook_secret_masked || null,
    ingestPath: `/api/webhooks/ingest/${project.project_ref}`,
    headerName: 'x-dbpulse-webhook-secret',
  };
}

export async function generateWebhookSecret(ownerId, projectId) {
  const { data: project, error } = await supabaseAdmin
    .from('projects')
    .select('id, project_name, project_ref')
    .eq('id', projectId)
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (error) throw error;
  if (!project) {
    const err = new Error('Proyek tidak ditemukan.');
    err.statusCode = 404;
    throw err;
  }

  const plaintext = `whsec_${crypto.randomBytes(24).toString('hex')}`;
  const encrypted = encryptSecret(plaintext);
  const masked = maskSecret(plaintext);

  const { error: upErr } = await supabaseAdmin
    .from('project_credentials')
    .upsert(
      {
        project_id: project.id,
        encrypted_webhook_secret: encrypted,
        webhook_secret_masked: masked,
      },
      { onConflict: 'project_id' }
    );

  if (upErr) throw upErr;

  await recordAuditLog({
    ownerId,
    projectId: project.id,
    eventType: 'credential_updated',
    status: 'success',
    message: `Webhook secret dibuat/dirotasi untuk "${project.project_name}".`,
  });

  return {
    project,
    secret: plaintext,
    secretMasked: masked,
    ingestPath: `/api/webhooks/ingest/${project.project_ref}`,
    headerName: 'x-dbpulse-webhook-secret',
  };
}

export async function ingestProjectWebhook({ projectRef, providedSecret, payload, source = 'supabase_webhook' }) {
  if (!isDbConfigured || !supabaseAdmin) {
    const err = new Error('Database DBPulse belum dikonfigurasi.');
    err.statusCode = 503;
    throw err;
  }

  const { data: candidates, error } = await supabaseAdmin
    .from('projects')
    .select('id, owner_id, project_name, project_ref')
    .eq('project_ref', String(projectRef || '').trim());

  if (error) throw error;
  if (!candidates || candidates.length === 0) {
    const err = new Error('Proyek target webhook tidak ditemukan.');
    err.statusCode = 404;
    throw err;
  }

  const { data: creds } = await supabaseAdmin
    .from('project_credentials')
    .select('project_id, encrypted_webhook_secret')
    .in('project_id', candidates.map((c) => c.id));

  const credMap = new Map((creds || []).map((c) => [c.project_id, c]));
  const configured = candidates.filter((c) => credMap.get(c.id)?.encrypted_webhook_secret);

  if (configured.length === 0) {
    const err = new Error('Webhook secret belum diaktifkan untuk proyek ini.');
    err.statusCode = 401;
    throw err;
  }

  let project = null;
  let decryptFailed = false;
  for (const cand of configured) {
    const cred = credMap.get(cand.id);
    try {
      const expectedSecret = decryptSecret(cred.encrypted_webhook_secret);
      if (verifySecretTimingSafe(providedSecret, expectedSecret)) {
        project = cand;
        break;
      }
    } catch {
      decryptFailed = true;
    }
  }

  if (!project) {
    if (decryptFailed && configured.length === 1) {
      const err = new Error('Gagal memverifikasi webhook secret.');
      err.statusCode = 500;
      throw err;
    }
    const err = new Error('Webhook secret tidak valid.');
    err.statusCode = 401;
    throw err;
  }

  const parsed = parseWebhookPayload(payload);
  const { data: inserted, error: insErr } = await supabaseAdmin
    .from('webhook_events')
    .insert({
      owner_id: project.owner_id,
      project_id: project.id,
      event_type: parsed.eventType,
      schema_name: parsed.schemaName,
      table_name: parsed.tableName,
      record_id: parsed.recordId,
      summary: parsed.summary,
      source,
    })
    .select('*')
    .single();

  if (insErr) throw insErr;

  const message = `${project.project_name}: webhook ${parsed.eventType} pada tabel ${parsed.tableName}${parsed.recordId ? ` (id: ${parsed.recordId})` : ''}.`;
  await recordAuditLog({
    ownerId: project.owner_id,
    projectId: project.id,
    eventType: 'webhook_received',
    status: 'success',
    message,
    metadata: { event_type: parsed.eventType, table_name: parsed.tableName, source },
  });

  if (parsed.eventType === 'INSERT') {
    await createNotification({
      ownerId: project.owner_id,
      projectId: project.id,
      type: 'webhook_received',
      severity: 'info',
      title: `Data Masuk Real-Time: ${project.project_name}`,
      message,
      dedupKey: `webhook:${project.id}:${parsed.tableName}`,
      cooldownMinutes: 5,
    });
  }

  return inserted;
}

export async function sendTestWebhookEvent(ownerId, projectId) {
  const { data: project, error } = await supabaseAdmin
    .from('projects')
    .select('id, owner_id, project_name, project_ref')
    .eq('id', projectId)
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (error) throw error;
  if (!project) {
    const err = new Error('Proyek tidak ditemukan.');
    err.statusCode = 404;
    throw err;
  }

  const parsed = parseWebhookPayload({
    type: 'INSERT',
    schema: 'public',
    table: 'dbpulse_webhook_test',
    record: {
      id: `test-${Date.now()}`,
      status: 'connected',
      source: 'dbpulse_manual_test',
      password: 'should_be_redacted',
    },
  });

  const { data: inserted, error: insErr } = await supabaseAdmin
    .from('webhook_events')
    .insert({
      owner_id: project.owner_id,
      project_id: project.id,
      event_type: parsed.eventType,
      schema_name: parsed.schemaName,
      table_name: parsed.tableName,
      record_id: parsed.recordId,
      summary: parsed.summary,
      source: 'dbpulse_test',
    })
    .select('*')
    .single();

  if (insErr) throw insErr;

  await recordAuditLog({
    ownerId: project.owner_id,
    projectId: project.id,
    eventType: 'webhook_received',
    status: 'success',
    message: `Uji coba webhook berhasil diterima untuk "${project.project_name}".`,
    metadata: { source: 'dbpulse_test' },
  });

  return inserted;
}

export async function listWebhookEvents(ownerId, { projectId = '', eventType = '', page = 1, pageSize = 20 } = {}) {
  if (!isDbConfigured || !supabaseAdmin) {
    return { rows: [], total: 0 };
  }

  const safePage = Math.max(1, Number(page) || 1);
  const safePageSize = Math.min(100, Math.max(5, Number(pageSize) || 20));
  const from = (safePage - 1) * safePageSize;

  let query = supabaseAdmin
    .from('webhook_events')
    .select('*, project:projects(id, project_name, project_ref)', { count: 'exact' })
    .eq('owner_id', ownerId)
    .order('received_at', { ascending: false });

  if (projectId) query = query.eq('project_id', projectId);
  if (['INSERT', 'UPDATE', 'DELETE', 'CUSTOM'].includes(eventType)) {
    query = query.eq('event_type', eventType);
  }

  const { data, count, error } = await query.range(from, from + safePageSize - 1);
  if (error) throw error;

  return {
    rows: data || [],
    total: count || 0,
  };
}
