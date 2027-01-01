import pg from 'pg';
import { supabaseAdmin, isDbConfigured } from '../config/supabase.js';
import { env } from '../config/env.js';
import { encryptSecret, decryptSecret, maskSecret } from '../utils/crypto.js';
import { assertSafePublicUrl, assertSafePostgresUrl } from '../utils/ssrfGuard.js';
import { recordAuditLog } from './auditService.js';

const { Client } = pg;

const IDENTIFIER_RE = /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/;
const SENSITIVE_COL_RE = /(password|secret|token|pat|api_key|apikey|db_url|encrypted|authorization|hash|otp|cookie|salt)/i;

export function isValidSqlIdentifier(name) {
  return typeof name === 'string' && IDENTIFIER_RE.test(name);
}

export function maskSensitiveRowData(rows = []) {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => {
    if (!row || typeof row !== 'object') return row;
    const masked = {};
    for (const [k, v] of Object.entries(row)) {
      if (SENSITIVE_COL_RE.test(k) && v !== null && v !== undefined && v !== '') {
        masked[k] = '[REDACTED]';
      } else {
        masked[k] = v;
      }
    }
    return masked;
  });
}

function isSelfProject(project) {
  if (!env.supabaseUrl || !project?.project_url) return false;
  return (
    project.project_url.trim().replace(/\/+$/, '').toLowerCase() ===
    env.supabaseUrl.trim().replace(/\/+$/, '').toLowerCase()
  );
}

export function resolveCredentialSource(project, credential, userRole = 'user') {
  if (userRole === 'admin' && isSelfProject(project)) return 'self_db';
  if (credential?.encrypted_explorer_key) return 'explorer_key';
  if (credential?.encrypted_db_url) return 'postgres';
  return 'none';
}

function parseContentRangeTotal(header) {
  if (!header || typeof header !== 'string') return null;
  const slashIdx = header.indexOf('/');
  if (slashIdx === -1) return null;
  const raw = header.slice(slashIdx + 1).trim();
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

async function fetchProjectAndCred(ownerId, projectId) {
  const { data: project, error } = await supabaseAdmin
    .from('projects')
    .select('id, project_name, project_ref, project_url, check_mode')
    .eq('id', projectId)
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (error) throw error;
  if (!project) {
    const err = new Error('Proyek tidak ditemukan.');
    err.statusCode = 404;
    throw err;
  }

  const { data: credential } = await supabaseAdmin
    .from('project_credentials')
    .select('encrypted_explorer_key, explorer_key_masked, encrypted_db_url')
    .eq('project_id', project.id)
    .maybeSingle();

  return { project, credential: credential || null };
}

export async function listExplorerTables(ownerId, projectId, { userRole = 'user' } = {}) {
  if (!isDbConfigured || !supabaseAdmin) {
    return { project: null, explorerConfigured: false, credentialSource: 'none', explorerKeyMasked: null, tables: [] };
  }

  const { project, credential } = await fetchProjectAndCred(ownerId, projectId);
  const credentialSource = resolveCredentialSource(project, credential, userRole);

  // Pull cached table snapshot names & row estimates first
  const { data: snaps } = await supabaseAdmin
    .from('project_table_snapshots')
    .select('table_name, schema_name, live_rows, captured_at')
    .eq('project_id', project.id)
    .order('table_name', { ascending: true });

  let tables = (snaps || []).map((s) => ({
    table_name: s.table_name,
    schema_name: s.schema_name || 'public',
    live_rows: Number(s.live_rows ?? 0),
    captured_at: s.captured_at,
  }));

  // If no snapshots yet and postgres URL exists, query public table list read-only
  if (tables.length === 0 && credentialSource === 'postgres' && credential?.encrypted_db_url) {
    const dbUrl = await assertSafePostgresUrl(decryptSecret(credential.encrypted_db_url));
    const client = new Client({
      connectionString: dbUrl,
      connectionTimeoutMillis: 10_000,
      query_timeout: 10_000,
      ssl: { rejectUnauthorized: false },
    });
    try {
      await client.connect();
      await client.query('BEGIN TRANSACTION READ ONLY');
      const res = await client.query(`
        SELECT schemaname::text AS schema_name, tablename::text AS table_name
        FROM pg_catalog.pg_tables
        WHERE schemaname = 'public'
        ORDER BY tablename
      `);
      await client.query('COMMIT');
      tables = (res.rows || []).map((r) => ({
        table_name: r.table_name,
        schema_name: r.schema_name,
        live_rows: null,
        captured_at: null,
      }));
    } catch {
      await client.query('ROLLBACK').catch(() => {});
    } finally {
      await client.end().catch(() => {});
    }
  }

  // Fallback for self_db when snapshots not collected yet
  if (tables.length === 0 && credentialSource === 'self_db') {
    const { data: stats } = await supabaseAdmin.rpc('dbpulse_table_stats');
    if (Array.isArray(stats)) {
      tables = stats.map((s) => ({
        table_name: s.table_name,
        schema_name: s.schema_name || 'public',
        live_rows: Number(s.live_rows ?? 0),
        captured_at: null,
      }));
    }
  }

  return {
    project,
    explorerConfigured: credentialSource !== 'none',
    credentialSource,
    explorerKeyMasked: credential?.explorer_key_masked || null,
    tables,
  };
}

export async function previewTableRows(
  ownerId,
  projectId,
  { tableName, limit = 20, offset = 0, orderBy = '', orderDir = 'desc', userRole = 'user' } = {}
) {
  if (!isValidSqlIdentifier(tableName)) {
    const err = new Error('Nama tabel tidak valid.');
    err.statusCode = 400;
    throw err;
  }

  const safeLimit = Math.min(50, Math.max(1, Number(limit) || 20));
  const safeOffset = Math.max(0, Number(offset) || 0);
  const safeOrderBy = orderBy && isValidSqlIdentifier(orderBy) ? orderBy : '';
  const safeAsc = String(orderDir || 'desc').toLowerCase() === 'asc';

  const { project, credential } = await fetchProjectAndCred(ownerId, projectId);
  const credentialSource = resolveCredentialSource(project, credential, userRole);

  if (credentialSource === 'none') {
    const err = new Error(
      'Table Explorer belum dikonfigurasi untuk proyek ini. Simpan Secret / service_role key atau koneksi PostgreSQL read-only terlebih dahulu.'
    );
    err.statusCode = 400;
    throw err;
  }

  let rawRows = [];
  let totalCount = null;

  if (credentialSource === 'self_db') {
    let query = supabaseAdmin.from(tableName).select('*', { count: 'exact' });
    if (safeOrderBy) {
      query = query.order(safeOrderBy, { ascending: safeAsc });
    }
    const { data, count, error } = await query.range(safeOffset, safeOffset + safeLimit - 1);
    if (error) {
      const e = new Error(error.message || 'Gagal membaca tabel.');
      e.statusCode = 400;
      throw e;
    }
    rawRows = data || [];
    totalCount = count ?? null;
  } else if (credentialSource === 'explorer_key') {
    const secretKey = decryptSecret(credential.encrypted_explorer_key);
    const baseUrl = project.project_url.trim().replace(/\/+$/, '');
    await assertSafePublicUrl(baseUrl);
    const params = new URLSearchParams({
      select: '*',
      limit: String(safeLimit),
      offset: String(safeOffset),
    });
    if (safeOrderBy) {
      params.set('order', `${safeOrderBy}.${safeAsc ? 'asc' : 'desc'}`);
    }

    const headers = {
      apikey: secretKey,
      Accept: 'application/json',
      Prefer: 'count=exact',
    };
    if (secretKey.startsWith('eyJ')) {
      headers.Authorization = `Bearer ${secretKey}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      const res = await fetch(`${baseUrl}/rest/v1/${encodeURIComponent(tableName)}?${params.toString()}`, {
        method: 'GET',
        headers,
        signal: controller.signal,
      });

      if (res.status === 401 || res.status === 403) {
        const e = new Error('Explorer Key ditolak oleh Supabase target (HTTP ' + res.status + ').');
        e.statusCode = 401;
        throw e;
      }
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        const e = new Error(`Gagal membaca tabel (${res.status}): ${body.slice(0, 160)}`);
        e.statusCode = 400;
        throw e;
      }

      rawRows = await res.json();
      totalCount = parseContentRangeTotal(res.headers.get('content-range'));
    } finally {
      clearTimeout(timer);
    }
  } else if (credentialSource === 'postgres') {
    const dbUrl = await assertSafePostgresUrl(decryptSecret(credential.encrypted_db_url));
    const client = new Client({
      connectionString: dbUrl,
      connectionTimeoutMillis: 12_000,
      query_timeout: 12_000,
      ssl: { rejectUnauthorized: false },
    });
    try {
      await client.connect();
      await client.query('BEGIN TRANSACTION READ ONLY');
      const countRes = await client.query(`SELECT count(*)::bigint AS total FROM "public"."${tableName}"`);
      totalCount = Number(countRes.rows?.[0]?.total ?? 0);

      const orderClause = safeOrderBy ? ` ORDER BY "${safeOrderBy}" ${safeAsc ? 'ASC' : 'DESC'}` : '';
      const dataRes = await client.query(
        `SELECT * FROM "public"."${tableName}"${orderClause} LIMIT $1 OFFSET $2`,
        [safeLimit, safeOffset]
      );
      await client.query('COMMIT');
      rawRows = dataRes.rows || [];
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      const e = new Error(err?.message || 'Gagal menjalankan query read-only.');
      e.statusCode = 400;
      throw e;
    } finally {
      await client.end().catch(() => {});
    }
  }

  const rows = maskSensitiveRowData(rawRows);
  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];

  return {
    tableName,
    columns,
    rows,
    totalCount,
    limit: safeLimit,
    offset: safeOffset,
    credentialSource,
  };
}

export async function saveExplorerCredential(ownerId, projectId, explorerKey, { userRole = 'user' } = {}) {
  const { project } = await fetchProjectAndCred(ownerId, projectId);
  const trimmed = String(explorerKey || '').trim();

  if (!trimmed) {
    const { error } = await supabaseAdmin
      .from('project_credentials')
      .update({
        encrypted_explorer_key: null,
        explorer_key_masked: null,
      })
      .eq('project_id', project.id);
    if (error) throw error;

    await recordAuditLog({
      ownerId,
      projectId: project.id,
      eventType: 'credential_updated',
      status: 'success',
      message: `Explorer Key dihapus dari proyek "${project.project_name}".`,
    });

    return { ok: true, explorerConfigured: userRole === 'admin' && isSelfProject(project), explorerKeyMasked: null };
  }

  const encrypted = encryptSecret(trimmed);
  const masked = maskSecret(trimmed);

  const { error } = await supabaseAdmin
    .from('project_credentials')
    .upsert(
      {
        project_id: project.id,
        encrypted_explorer_key: encrypted,
        explorer_key_masked: masked,
      },
      { onConflict: 'project_id' }
    );
  if (error) throw error;

  await recordAuditLog({
    ownerId,
    projectId: project.id,
    eventType: 'credential_updated',
    status: 'success',
    message: `Explorer Key terenkripsi AES-256-GCM disimpan untuk "${project.project_name}".`,
  });

  return { ok: true, explorerConfigured: true, explorerKeyMasked: masked };
}
