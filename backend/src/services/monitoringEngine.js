import pg from 'pg';
import { decryptSecret } from '../utils/crypto.js';
import { withRetry } from '../utils/retry.js';
import { computeNextRunAt } from '../utils/time.js';
import { env } from '../config/env.js';
import { assertSafePublicUrl, assertSafePostgresUrl } from '../utils/ssrfGuard.js';

const { Client } = pg;

function safeHttpUrl(url) {
  return String(url || '').replace(/\/+$/, '');
}

/**
 * Checks project official status via Supabase Management API when a PAT is linked.
 * Only this official status can confirm whether a project is truly "paused".
 */
export async function fetchOfficialRemoteStatus({ projectRef, pat, timeoutMs = 10_000, fetchImpl = fetch }) {
  if (!projectRef || !pat) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(`https://api.supabase.com/v1/projects/${encodeURIComponent(projectRef)}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${pat}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data?.status === 'string' ? data.status : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Performs a lightweight read-only check against the target Supabase database.
 * NEVER sends GET to root URL and NEVER runs INSERT/UPDATE/DELETE queries.
 */
export async function performReadOnlyProbe({
  project,
  apiKey,
  dbUrl,
  rpcEndpoint = 'dbpulse_ping',
  restTableProbe = '',
  timeoutMs = 15_000,
  fetchImpl = fetch,
  pgClientFactory,
}) {
  const start = Date.now();
  const useDefaultPg = !pgClientFactory;
  const makePgClient = pgClientFactory || ((opts) => new Client(opts));

  if (project.check_mode === 'postgres') {
    if (!dbUrl) {
      const err = new Error('Connection string PostgreSQL belum dikonfigurasi untuk mode postgres.');
      err.statusCode = 400;
      err.isCredentialError = true;
      throw err;
    }

    await assertSafePostgresUrl(dbUrl, { skipDns: !useDefaultPg });

    const client = makePgClient({
      connectionString: dbUrl,
      connectionTimeoutMillis: timeoutMs,
      query_timeout: timeoutMs,
      ssl: { rejectUnauthorized: false },
    });

    try {
      await client.connect();
      await client.query('SELECT 1 AS ok');
      return {
        ok: true,
        httpStatus: 200,
        responseTimeMs: Date.now() - start,
        mode: 'postgres',
      };
    } finally {
      await client.end().catch(() => {});
    }
  }

  // REST / RPC read-only check against PostgREST database layer
  const baseUrl = safeHttpUrl(project.project_url);
  await assertSafePublicUrl(baseUrl, { skipDns: fetchImpl !== fetch });

  if (!apiKey) {
    const err = new Error('API key (anon/publishable key) belum disimpan untuk proyek ini.');
    err.statusCode = 400;
    err.isCredentialError = true;
    throw err;
  }

  const headers = {
    apikey: apiKey,
    Accept: 'application/json',
  };
  if (apiKey.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  // Option 1: explicit read-only table probe (LIMIT 1 HEAD/GET)
  let targetUrl;
  let method = 'GET';
  if (restTableProbe && /^[a-zA-Z0-9_]+$/.test(restTableProbe.trim())) {
    targetUrl = `${baseUrl}/rest/v1/${restTableProbe.trim()}?select=*&limit=1`;
  } else {
    // Option 2: PostgREST RPC ping (read-only) or PostgREST OpenAPI schema endpoint (/rest/v1/)
    const cleanRpc = String(rpcEndpoint || '').trim();
    if (cleanRpc && /^[a-zA-Z0-9_]+$/.test(cleanRpc) && cleanRpc !== 'openapi') {
      targetUrl = `${baseUrl}/rest/v1/rpc/${cleanRpc}`;
      method = 'POST';
      headers['Content-Type'] = 'application/json';
    } else {
      // Lightweight PostgREST schema endpoint (hits PostgREST + PostgreSQL introspection, NOT root URL)
      targetUrl = `${baseUrl}/rest/v1/`;
      method = 'GET';
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let res = await fetchImpl(targetUrl, {
      method,
      headers,
      body: method === 'POST' ? '{}' : undefined,
      signal: controller.signal,
    });

    // If custom RPC ping function isn't installed on the target project (404), fall back safely
    if (res.status === 404 && targetUrl.includes('/rest/v1/rpc/')) {
      const bodyText = typeof res.text === 'function' ? await res.text().catch(() => '') : '';
      const isPostgrestMissingRpc =
        bodyText.includes('PGRST202') || bodyText.includes('Could not find the function');

      const openApiHeaders = {
        apikey: apiKey,
        Accept: 'application/openapi+json',
      };
      if (apiKey.startsWith('eyJ')) {
        openApiHeaders.Authorization = `Bearer ${apiKey}`;
      }

      res = await fetchImpl(`${baseUrl}/rest/v1/`, {
        method: 'GET',
        headers: openApiHeaders,
        signal: controller.signal,
      });

      // Modern Supabase restricts /rest/v1/ OpenAPI introspection to secret keys even for valid sb_publishable_ keys.
      // Only fall back to /auth/v1/health when the initial RPC probe already confirmed PostgREST accepted the key (PGRST202).
      if (res.status === 401 && isPostgrestMissingRpc) {
        res = await fetchImpl(`${baseUrl}/auth/v1/health`, {
          method: 'GET',
          headers: { apikey: apiKey },
          signal: controller.signal,
        });
      }
    }

    const responseTimeMs = Date.now() - start;

    if (res.status === 401 || res.status === 403) {
      const err = new Error(`Kredensial API ditolak oleh Supabase target (HTTP ${res.status}).`);
      err.httpStatus = res.status;
      err.isCredentialError = true;
      err.responseTimeMs = responseTimeMs;
      throw err;
    }

    if (!res.ok) {
      const err = new Error(`Pemeriksaan database gagal (HTTP ${res.status}).`);
      err.httpStatus = res.status;
      err.responseTimeMs = responseTimeMs;
      throw err;
    }

    return {
      ok: true,
      httpStatus: res.status,
      responseTimeMs,
      mode: 'rest_rpc',
    };
  } catch (err) {
    if (err.name === 'AbortError') {
      const timeoutErr = new Error(`Koneksi timeout setelah ${timeoutMs} ms.`);
      timeoutErr.isTimeout = true;
      timeoutErr.responseTimeMs = Date.now() - start;
      throw timeoutErr;
    }
    if (err.responseTimeMs === undefined) {
      err.responseTimeMs = Date.now() - start;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Core monitoring engine routine: executes read-only probe with timeout, retries,
 * exponential backoff, jitter, and optional Management API pause verification.
 * Pure & dependency-injectable so Vitest can test every edge case cleanly.
 */
export async function executeProjectCheck({
  project,
  credential = null,
  managementPat = null,
  settings = {},
  fetchImpl = fetch,
  pgClientFactory,
  sleepFn,
  decryptFn = decryptSecret,
}) {
  const timeoutMs = Number(settings.timeout_ms || env.defaultTimeoutMs || 15_000);
  const maxRetries = Math.min(5, Math.max(0, Number(settings.max_retries ?? 3)));
  const warningThresholdMs = Number(settings.warning_threshold_ms || 2500);
  const checkedAt = new Date().toISOString();

  // Check if monitoring is disabled for this project
  if (project.monitoring_enabled === false) {
    return {
      healthStatus: 'disabled',
      remoteStatus: project.remote_status || null,
      responseTimeMs: null,
      httpStatus: null,
      attempts: 0,
      errorMessage: null,
      credentialStatus: credential?.credential_status || 'missing',
      checkedAt,
      nextCheckAt: null,
    };
  }

  let apiKey = null;
  let dbUrl = null;
  try {
    if (credential?.encrypted_api_key) apiKey = decryptFn(credential.encrypted_api_key);
    if (credential?.encrypted_db_url) dbUrl = decryptFn(credential.encrypted_db_url);
  } catch (err) {
    return {
      healthStatus: 'unreachable',
      remoteStatus: null,
      responseTimeMs: null,
      httpStatus: null,
      attempts: 1,
      errorMessage: `Gagal mendekripsi kredensial tersimpan: ${err.message}`,
      credentialStatus: 'invalid',
      checkedAt,
      nextCheckAt: computeNextRunAt(project.interval_minutes || 360),
    };
  }

  try {
    const { result, attempts } = await withRetry(
      () =>
        performReadOnlyProbe({
          project,
          apiKey,
          dbUrl,
          rpcEndpoint: credential?.rpc_endpoint || 'dbpulse_ping',
          restTableProbe: credential?.rest_table_probe || '',
          timeoutMs,
          fetchImpl,
          pgClientFactory,
        }),
      {
        maxAttempts: Math.max(1, maxRetries),
        baseDelayMs: 600,
        jitterRatio: 0.25,
        sleepFn,
        shouldRetry: (err) => !err.isCredentialError && err.statusCode !== 400,
      }
    );

    const isSlow = result.responseTimeMs >= warningThresholdMs;
    return {
      healthStatus: isSlow ? 'warning' : 'healthy',
      remoteStatus: 'ACTIVE_HEALTHY',
      responseTimeMs: result.responseTimeMs,
      httpStatus: result.httpStatus,
      attempts,
      errorMessage: isSlow
        ? `Response time tinggi (${result.responseTimeMs} ms, ambang batas ${warningThresholdMs} ms).`
        : null,
      credentialStatus: 'valid',
      checkedAt,
      nextCheckAt: computeNextRunAt(project.interval_minutes || 360),
    };
  } catch (err) {
    // Only mark as "paused" if Supabase Management API officially verifies it
    let remoteStatus = null;
    if (managementPat && project.project_ref) {
      remoteStatus = await fetchOfficialRemoteStatus({
        projectRef: project.project_ref,
        pat: managementPat,
        timeoutMs: Math.min(timeoutMs, 10_000),
        fetchImpl,
      });
    }

    const verifiedPaused = remoteStatus === 'INACTIVE' || remoteStatus === 'PAUSED';
    return {
      healthStatus: verifiedPaused ? 'paused' : 'unreachable',
      remoteStatus,
      responseTimeMs: err.responseTimeMs ?? null,
      httpStatus: err.httpStatus ?? null,
      attempts: err.attempts || 1,
      errorMessage: verifiedPaused
        ? `Proyek terverifikasi paused/inactive oleh Supabase Management API (status: ${remoteStatus}).`
        : err.message || 'Gagal menjangkau database target.',
      credentialStatus: err.isCredentialError ? 'invalid' : credential?.credential_status || 'missing',
      checkedAt,
      nextCheckAt: computeNextRunAt(project.interval_minutes || 360),
    };
  }
}
