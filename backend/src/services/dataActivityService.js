import pg from 'pg';
import { supabaseAdmin, isDbConfigured } from '../config/supabase.js';
import { env } from '../config/env.js';
import { decryptSecret } from '../utils/crypto.js';
import { assertSafePublicUrl, assertSafePostgresUrl, sanitizePostgrestSearch } from '../utils/ssrfGuard.js';
import { recordAuditLog } from './auditService.js';
import { createNotification } from './notificationService.js';
import { logger } from '../utils/logger.js';

const { Client } = pg;

export const TABLE_STATS_SETUP_SQL = `CREATE OR REPLACE FUNCTION public.dbpulse_table_stats()
RETURNS TABLE (
  schema_name text,
  table_name text,
  live_rows bigint,
  total_inserts bigint,
  total_updates bigint,
  total_deletes bigint
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT
    schemaname::text AS schema_name,
    relname::text AS table_name,
    COALESCE(n_live_tup, 0)::bigint AS live_rows,
    COALESCE(n_tup_ins, 0)::bigint AS total_inserts,
    COALESCE(n_tup_upd, 0)::bigint AS total_updates,
    COALESCE(n_tup_del, 0)::bigint AS total_deletes
  FROM pg_catalog.pg_stat_user_tables
  WHERE schemaname = 'public'
  ORDER BY relname;
$$;
REVOKE ALL ON FUNCTION public.dbpulse_table_stats() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.dbpulse_table_stats() TO anon, authenticated;`;

function normalizeStatRow(row) {
  return {
    schema_name: String(row?.schema_name || 'public'),
    table_name: String(row?.table_name || ''),
    live_rows: Math.max(0, Number(row?.live_rows ?? 0) || 0),
    total_inserts: Math.max(0, Number(row?.total_inserts ?? 0) || 0),
    total_updates: Math.max(0, Number(row?.total_updates ?? 0) || 0),
    total_deletes: Math.max(0, Number(row?.total_deletes ?? 0) || 0),
  };
}

function safeBaseUrl(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

function parseRangeSinceIso(range = '24h') {
  const now = Date.now();
  if (range === '30d') return new Date(now - 30 * 86_400_000).toISOString();
  if (range === '7d') return new Date(now - 7 * 86_400_000).toISOString();
  return new Date(now - 24 * 3_600_000).toISOString();
}

/**
 * Pure delta calculator between two pg_stat_user_tables snapshots.
 * Returns empty array on initial baseline capture so no phantom inserts are logged.
 */
export function computeTableDeltas(previousRows = [], currentRows = [], { ignoreTables = [] } = {}) {
  if (!Array.isArray(previousRows) || previousRows.length === 0) {
    return [];
  }

  const ignoreSet = new Set(ignoreTables);
  const prevMap = new Map();
  for (const row of previousRows) {
    const key = `${row.schema_name || 'public'}.${row.table_name}`;
    prevMap.set(key, row);
  }

  const deltas = [];
  for (const rawCur of currentRows || []) {
    const cur = normalizeStatRow(rawCur);
    if (!cur.table_name || ignoreSet.has(cur.table_name)) continue;

    const key = `${cur.schema_name}.${cur.table_name}`;
    const prev = prevMap.get(key);

    let insertsDelta = 0;
    let updatesDelta = 0;
    let deletesDelta = 0;

    if (!prev) {
      insertsDelta = cur.total_inserts;
      updatesDelta = cur.total_updates;
      deletesDelta = cur.total_deletes;
    } else {
      const prevIns = Number(prev.total_inserts ?? 0) || 0;
      const prevUpd = Number(prev.total_updates ?? 0) || 0;
      const prevDel = Number(prev.total_deletes ?? 0) || 0;
      insertsDelta = cur.total_inserts >= prevIns ? cur.total_inserts - prevIns : 0;
      updatesDelta = cur.total_updates >= prevUpd ? cur.total_updates - prevUpd : 0;
      deletesDelta = cur.total_deletes >= prevDel ? cur.total_deletes - prevDel : 0;
    }

    if (insertsDelta > 0 || updatesDelta > 0 || deletesDelta > 0) {
      deltas.push({
        schema_name: cur.schema_name,
        table_name: cur.table_name,
        inserts_delta: insertsDelta,
        updates_delta: updatesDelta,
        deletes_delta: deletesDelta,
        live_rows_after: cur.live_rows,
      });
    }
  }

  return deltas;
}

/**
 * Fetches aggregate public table statistics from a target Supabase project.
 * Uses read-only pg_stat_user_tables; never reads private user rows.
 */
export async function fetchProjectTableStats({
  project,
  credential = null,
  timeoutMs = 12_000,
  fetchImpl = fetch,
  pgClientFactory,
  decryptFn = decryptSecret,
}) {
  const useDefaultPg = !pgClientFactory;
  const makePgClient = pgClientFactory || ((opts) => new Client(opts));

  if (project.check_mode === 'postgres') {
    if (!credential?.encrypted_db_url) {
      return { supported: false, reason: 'missing_credentials', tables: [] };
    }
    let dbUrl;
    try {
      dbUrl = decryptFn(credential.encrypted_db_url);
      await assertSafePostgresUrl(dbUrl, { skipDns: !useDefaultPg });
    } catch {
      return { supported: false, reason: 'invalid_or_blocked_db_url', tables: [] };
    }

    const client = makePgClient({
      connectionString: dbUrl,
      connectionTimeoutMillis: timeoutMs,
      query_timeout: timeoutMs,
      ssl: { rejectUnauthorized: false },
    });
    try {
      await client.connect();
      const res = await client.query(`
        SELECT
          schemaname::text AS schema_name,
          relname::text AS table_name,
          COALESCE(n_live_tup, 0)::bigint AS live_rows,
          COALESCE(n_tup_ins, 0)::bigint AS total_inserts,
          COALESCE(n_tup_upd, 0)::bigint AS total_updates,
          COALESCE(n_tup_del, 0)::bigint AS total_deletes
        FROM pg_catalog.pg_stat_user_tables
        WHERE schemaname = 'public'
        ORDER BY relname
      `);
      return {
        supported: true,
        reason: null,
        tables: (res.rows || []).map(normalizeStatRow).filter((t) => t.table_name),
      };
    } catch (err) {
      return { supported: false, reason: err?.message || 'postgres_stats_failed', tables: [] };
    } finally {
      await client.end().catch(() => {});
    }
  }

  if (!credential?.encrypted_api_key) {
    return { supported: false, reason: 'missing_credentials', tables: [] };
  }
  let apiKey;
  try {
    apiKey = decryptFn(credential.encrypted_api_key);
  } catch {
    return { supported: false, reason: 'credential_decrypt_failed', tables: [] };
  }

  const baseUrl = safeBaseUrl(project.project_url);
  try {
    await assertSafePublicUrl(baseUrl, { skipDns: fetchImpl !== fetch });
  } catch {
    return { supported: false, reason: 'invalid_url', tables: [] };
  }

  const headers = {
    apikey: apiKey,
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (apiKey.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(`${baseUrl}/rest/v1/rpc/dbpulse_table_stats`, {
      method: 'POST',
      headers,
      body: '{}',
      signal: controller.signal,
    });

    if (res.status === 404) {
      return { supported: false, reason: 'rpc_not_installed', tables: [] };
    }
    if (res.status === 401 || res.status === 403) {
      return { supported: false, reason: 'unauthorized', tables: [] };
    }
    if (!res.ok) {
      return { supported: false, reason: `http_${res.status}`, tables: [] };
    }

    const data = await res.json();
    const rows = Array.isArray(data) ? data : [];
    return {
      supported: true,
      reason: null,
      tables: rows.map(normalizeStatRow).filter((t) => t.table_name),
    };
  } catch (err) {
    return {
      supported: false,
      reason: err?.name === 'AbortError' ? 'timeout' : err?.message || 'fetch_failed',
      tables: [],
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches stats for a project, compares with stored snapshots, persists new snapshots
 * and delta events, and writes summary audit/notification records when data changes.
 */
export async function collectProjectTableActivity({ project, credential = null, settings = {} }) {
  if (!isDbConfigured || !supabaseAdmin || !project) {
    return { supported: false, reason: 'db_not_configured', tablesScanned: 0, deltasDetected: 0, deltas: [] };
  }

  const timeoutMs = Math.min(Number(settings.timeout_ms || env.defaultTimeoutMs || 15_000), 15_000);
  const fetchRes = await fetchProjectTableStats({ project, credential, timeoutMs });
  if (!fetchRes.supported) {
    return {
      supported: false,
      reason: fetchRes.reason,
      tablesScanned: 0,
      deltasDetected: 0,
      deltas: [],
    };
  }

  const tables = fetchRes.tables;
  const nowIso = new Date().toISOString();

  const { data: prevRows, error: prevErr } = await supabaseAdmin
    .from('project_table_snapshots')
    .select('schema_name, table_name, live_rows, total_inserts, total_updates, total_deletes')
    .eq('project_id', project.id);

  if (prevErr) throw prevErr;

  const existingRows = prevRows || [];
  const isSelfProject =
    Boolean(env.supabaseUrl) &&
    safeBaseUrl(project.project_url).toLowerCase() === safeBaseUrl(env.supabaseUrl).toLowerCase();

  const deltas = computeTableDeltas(existingRows, tables, {
    ignoreTables: isSelfProject ? ['project_table_snapshots', 'data_activity_events'] : [],
  });

  if (tables.length > 0) {
    const upsertRows = tables.map((t) => ({
      project_id: project.id,
      schema_name: t.schema_name,
      table_name: t.table_name,
      live_rows: t.live_rows,
      total_inserts: t.total_inserts,
      total_updates: t.total_updates,
      total_deletes: t.total_deletes,
      captured_at: nowIso,
    }));

    const { error: upErr } = await supabaseAdmin
      .from('project_table_snapshots')
      .upsert(upsertRows, { onConflict: 'project_id,schema_name,table_name' });
    if (upErr) throw upErr;
  }

  const totals = { totalInserts: 0, totalUpdates: 0, totalDeletes: 0 };

  if (deltas.length > 0) {
    const eventRows = deltas.map((d) => {
      totals.totalInserts += d.inserts_delta;
      totals.totalUpdates += d.updates_delta;
      totals.totalDeletes += d.deletes_delta;
      return {
        owner_id: project.owner_id,
        project_id: project.id,
        schema_name: d.schema_name,
        table_name: d.table_name,
        inserts_delta: d.inserts_delta,
        updates_delta: d.updates_delta,
        deletes_delta: d.deletes_delta,
        live_rows_after: d.live_rows_after,
        detected_at: nowIso,
      };
    });

    const { error: insErr } = await supabaseAdmin.from('data_activity_events').insert(eventRows);
    if (insErr) throw insErr;

    const previewTables = deltas
      .slice(0, 4)
      .map((d) => d.table_name)
      .join(', ');
    const moreSuffix = deltas.length > 4 ? ` (+${deltas.length - 4} tabel lainnya)` : '';
    const summaryMsg = `${project.project_name}: +${totals.totalInserts} insert, ~${totals.totalUpdates} update, -${totals.totalDeletes} delete pada ${previewTables}${moreSuffix}.`;

    await recordAuditLog({
      ownerId: project.owner_id,
      projectId: project.id,
      eventType: 'data_activity_detected',
      status: 'success',
      message: summaryMsg,
      metadata: {
        tables_changed: deltas.length,
        inserts_delta: totals.totalInserts,
        updates_delta: totals.totalUpdates,
        deletes_delta: totals.totalDeletes,
      },
    });

    if (totals.totalInserts > 0) {
      await createNotification({
        ownerId: project.owner_id,
        projectId: project.id,
        type: 'data_activity_detected',
        severity: 'info',
        title: `Data Masuk: ${project.project_name}`,
        message: summaryMsg,
        cooldownMinutes: 10,
      });
    }
  }

  return {
    supported: true,
    baselineCreated: existingRows.length === 0,
    tablesScanned: tables.length,
    deltasDetected: deltas.length,
    totals,
    deltas,
  };
}

export async function getDataActivityOverview(
  ownerId,
  { projectId = '', tableName = '', range = '24h', page = 1, pageSize = 20 } = {}
) {
  if (!isDbConfigured || !supabaseAdmin) {
    return {
      summary: { activeProjects: 0, tablesMonitored: 0, inserts: 0, updates: 0, deletes: 0 },
      projectCoverage: [],
      events: [],
      totalEvents: 0,
      snapshots: [],
      setupSql: TABLE_STATS_SETUP_SQL,
    };
  }

  const sinceIso = parseRangeSinceIso(range);
  const safePage = Math.max(1, Number(page) || 1);
  const safePageSize = Math.min(100, Math.max(5, Number(pageSize) || 20));
  const from = (safePage - 1) * safePageSize;

  const { data: projects, error: projErr } = await supabaseAdmin
    .from('projects')
    .select('id, project_name, project_ref, check_mode, current_health_status')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false });
  if (projErr) throw projErr;

  const projectRows = projects || [];
  const projectMap = new Map(projectRows.map((p) => [p.id, p]));
  const projectIds = projectRows.map((p) => p.id);

  if (projectIds.length === 0) {
    return {
      summary: { activeProjects: 0, tablesMonitored: 0, inserts: 0, updates: 0, deletes: 0 },
      projectCoverage: [],
      events: [],
      totalEvents: 0,
      snapshots: [],
      setupSql: TABLE_STATS_SETUP_SQL,
    };
  }

  const [{ data: allSnapshots, error: snapErr }, { data: rangeEvents, error: rangeErr }] = await Promise.all([
    supabaseAdmin
      .from('project_table_snapshots')
      .select('project_id, schema_name, table_name, live_rows, total_inserts, total_updates, total_deletes, captured_at')
      .in('project_id', projectIds)
      .order('live_rows', { ascending: false }),
    supabaseAdmin
      .from('data_activity_events')
      .select('project_id, table_name, inserts_delta, updates_delta, deletes_delta')
      .eq('owner_id', ownerId)
      .gte('detected_at', sinceIso),
  ]);

  if (snapErr) throw snapErr;
  if (rangeErr) throw rangeErr;

  let eventsQuery = supabaseAdmin
    .from('data_activity_events')
    .select('*', { count: 'exact' })
    .eq('owner_id', ownerId)
    .gte('detected_at', sinceIso)
    .order('detected_at', { ascending: false });

  if (projectId) eventsQuery = eventsQuery.eq('project_id', projectId);
  if (tableName.trim()) {
    const safeTable = sanitizePostgrestSearch(tableName);
    if (safeTable) eventsQuery = eventsQuery.ilike('table_name', `%${safeTable}%`);
  }

  const { data: pagedEvents, count: totalEvents, error: evErr } = await eventsQuery.range(from, from + safePageSize - 1);
  if (evErr) throw evErr;

  const snapsByProject = new Map();
  for (const s of allSnapshots || []) {
    if (!snapsByProject.has(s.project_id)) snapsByProject.set(s.project_id, []);
    snapsByProject.get(s.project_id).push(s);
  }

  const deltasByProject = new Map();
  let totalInserts = 0;
  let totalUpdates = 0;
  let totalDeletes = 0;
  for (const ev of rangeEvents || []) {
    if (projectId && ev.project_id !== projectId) continue;
    if (tableName.trim() && !ev.table_name.toLowerCase().includes(tableName.trim().toLowerCase())) continue;

    const ins = Number(ev.inserts_delta || 0);
    const upd = Number(ev.updates_delta || 0);
    const del = Number(ev.deletes_delta || 0);
    totalInserts += ins;
    totalUpdates += upd;
    totalDeletes += del;

    const cur = deltasByProject.get(ev.project_id) || { ins: 0, upd: 0, del: 0 };
    cur.ins += ins;
    cur.upd += upd;
    cur.del += del;
    deltasByProject.set(ev.project_id, cur);
  }

  const projectCoverage = projectRows.map((p) => {
    const snaps = snapsByProject.get(p.id) || [];
    const totalLiveRows = snaps.reduce((acc, s) => acc + Number(s.live_rows || 0), 0);
    const lastCapturedAt = snaps.reduce(
      (latest, s) => (!latest || s.captured_at > latest ? s.captured_at : latest),
      null
    );
    const d = deltasByProject.get(p.id) || { ins: 0, upd: 0, del: 0 };
    return {
      project_id: p.id,
      project_name: p.project_name,
      project_ref: p.project_ref,
      check_mode: p.check_mode,
      rpc_installed: snaps.length > 0,
      table_count: snaps.length,
      total_live_rows: totalLiveRows,
      last_captured_at: lastCapturedAt,
      inserts_in_range: d.ins,
      updates_in_range: d.upd,
      deletes_in_range: d.del,
    };
  });

  const filteredSnapshots = (allSnapshots || [])
    .filter((s) => (!projectId || s.project_id === projectId))
    .filter((s) => (!tableName.trim() || s.table_name.toLowerCase().includes(tableName.trim().toLowerCase())))
    .map((s) => ({
      ...s,
      project_name: projectMap.get(s.project_id)?.project_name || '-',
      project_ref: projectMap.get(s.project_id)?.project_ref || '-',
    }));

  const events = (pagedEvents || []).map((ev) => ({
    ...ev,
    project_name: projectMap.get(ev.project_id)?.project_name || '-',
    project_ref: projectMap.get(ev.project_id)?.project_ref || '-',
  }));

  return {
    summary: {
      activeProjects: projectCoverage.filter((c) => c.rpc_installed).length,
      tablesMonitored: filteredSnapshots.length,
      inserts: totalInserts,
      updates: totalUpdates,
      deletes: totalDeletes,
    },
    projectCoverage,
    events,
    totalEvents: totalEvents || 0,
    snapshots: filteredSnapshots,
    setupSql: TABLE_STATS_SETUP_SQL,
  };
}

export async function scanProjectsDataActivity(ownerId, { projectId = '' } = {}) {
  if (!isDbConfigured || !supabaseAdmin) {
    return { scanned: 0, results: [] };
  }

  let query = supabaseAdmin
    .from('projects')
    .select('*')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false });

  if (projectId) query = query.eq('id', projectId);

  const { data: projects, error } = await query;
  if (error) throw error;
  const projectRows = projects || [];
  if (projectRows.length === 0) return { scanned: 0, results: [] };

  const { data: creds } = await supabaseAdmin
    .from('project_credentials')
    .select('*')
    .in('project_id', projectRows.map((p) => p.id));

  const credMap = new Map((creds || []).map((c) => [c.project_id, c]));
  const results = [];

  for (const project of projectRows) {
    if (project.is_sandbox) {
      results.push({
        project_id: project.id,
        project_name: project.project_name,
        project_ref: project.project_ref,
        supported: false,
        reason: 'Proyek sandbox Mode Demo menggunakan data contoh.',
        tablesScanned: 0,
        deltasDetected: 0,
        deltas: [],
      });
      continue;
    }
    try {
      const scan = await collectProjectTableActivity({
        project,
        credential: credMap.get(project.id) || null,
      });
      results.push({
        project_id: project.id,
        project_name: project.project_name,
        project_ref: project.project_ref,
        ...scan,
      });
    } catch (err) {
      logger.warn('Data activity scan failed', { projectId: project.id, error: err?.message });
      results.push({
        project_id: project.id,
        project_name: project.project_name,
        project_ref: project.project_ref,
        supported: false,
        reason: err?.message || 'scan_failed',
        tablesScanned: 0,
        deltasDetected: 0,
        deltas: [],
      });
    }
  }

  return { scanned: results.length, results };
}
