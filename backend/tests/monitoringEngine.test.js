import { describe, it, expect } from 'vitest';
import { executeProjectCheck } from '../src/services/monitoringEngine.js';

const baseProject = {
  id: 'proj-1',
  project_name: 'Test Project',
  project_ref: 'abcdefghij',
  project_url: 'https://abcdefghij.supabase.co',
  check_mode: 'rest_rpc',
  monitoring_enabled: true,
  interval_minutes: 360,
};

const baseCred = {
  encrypted_api_key: 'enc_key',
  rpc_endpoint: 'dbpulse_ping',
  credential_status: 'valid',
};

describe('Monitoring Engine', () => {
  it('returns healthy on fast read-only REST/RPC response', async () => {
    const res = await executeProjectCheck({
      project: baseProject,
      credential: baseCred,
      settings: { timeout_ms: 5000, max_retries: 3, warning_threshold_ms: 2500 },
      decryptFn: () => 'anon_key_test',
      sleepFn: async () => {},
      fetchImpl: async (url, init) => {
        expect(url).toContain('/rest/v1/rpc/dbpulse_ping');
        expect(init.method).toBe('POST');
        return { ok: true, status: 200 };
      },
    });
    expect(res.healthStatus).toBe('healthy');
    expect(res.httpStatus).toBe(200);
    expect(res.attempts).toBe(1);
    expect(res.credentialStatus).toBe('valid');
  });

  it('never marks a project as paused just because a request fails', async () => {
    const res = await executeProjectCheck({
      project: baseProject,
      credential: baseCred,
      managementPat: null,
      settings: { timeout_ms: 5000, max_retries: 3, warning_threshold_ms: 2500 },
      decryptFn: () => 'anon_key_test',
      sleepFn: async () => {},
      fetchImpl: async () => {
        throw new Error('fetch failed: network down');
      },
    });
    expect(res.healthStatus).toBe('unreachable');
    expect(res.healthStatus).not.toBe('paused');
    expect(res.attempts).toBe(3);
  });

  it('marks project as paused ONLY when verified by Supabase Management API', async () => {
    const res = await executeProjectCheck({
      project: baseProject,
      credential: baseCred,
      managementPat: 'sbp_valid_pat',
      settings: { timeout_ms: 5000, max_retries: 2, warning_threshold_ms: 2500 },
      decryptFn: () => 'anon_key_test',
      sleepFn: async () => {},
      fetchImpl: async (url) => {
        if (url.includes('api.supabase.com')) {
          return { ok: true, status: 200, json: async () => ({ status: 'INACTIVE' }) };
        }
        throw new Error('ECONNREFUSED');
      },
    });
    expect(res.healthStatus).toBe('paused');
    expect(res.remoteStatus).toBe('INACTIVE');
  });

  it('marks credential invalid on HTTP 401 without useless retries', async () => {
    let calls = 0;
    const res = await executeProjectCheck({
      project: baseProject,
      credential: baseCred,
      settings: { timeout_ms: 5000, max_retries: 3, warning_threshold_ms: 2500 },
      decryptFn: () => 'bad_key',
      sleepFn: async () => {},
      fetchImpl: async () => {
        calls += 1;
        return { ok: false, status: 401 };
      },
    });
    expect(res.healthStatus).toBe('unreachable');
    expect(res.credentialStatus).toBe('invalid');
    expect(calls).toBe(1);
  });

  it('supports modern sb_publishable_ key fallback via /auth/v1/health after PGRST202', async () => {
    const calledUrls = [];
    const res = await executeProjectCheck({
      project: baseProject,
      credential: baseCred,
      settings: { timeout_ms: 5000, max_retries: 2, warning_threshold_ms: 2500 },
      decryptFn: () => 'sb_publishable_test_key',
      sleepFn: async () => {},
      fetchImpl: async (url, init) => {
        calledUrls.push(url);
        expect(init.headers.Authorization).toBeUndefined();
        if (url.includes('/rest/v1/rpc/dbpulse_ping')) {
          return {
            ok: false,
            status: 404,
            text: async () => '{"code":"PGRST202","message":"Could not find the function public.dbpulse_ping"}',
          };
        }
        if (url.endsWith('/rest/v1/')) {
          return { ok: false, status: 401 };
        }
        if (url.endsWith('/auth/v1/health')) {
          return { ok: true, status: 200 };
        }
        throw new Error(`Unexpected URL: ${url}`);
      },
    });
    expect(res.healthStatus).toBe('healthy');
    expect(res.credentialStatus).toBe('valid');
    expect(res.httpStatus).toBe(200);
    expect(calledUrls.some((u) => u.endsWith('/auth/v1/health'))).toBe(true);
  });

  it('supports PostgreSQL read-only SELECT 1 mode', async () => {
    let executedQuery = '';
    const res = await executeProjectCheck({
      project: { ...baseProject, check_mode: 'postgres' },
      credential: { encrypted_db_url: 'enc_db', credential_status: 'valid' },
      settings: { timeout_ms: 5000, max_retries: 1, warning_threshold_ms: 2500 },
      decryptFn: () => 'postgresql://user:pass@db.abcdefghij.supabase.co:5432/postgres',
      pgClientFactory: () => ({
        connect: async () => {},
        query: async (q) => {
          executedQuery = q;
          return { rows: [{ ok: 1 }] };
        },
        end: async () => {},
      }),
    });
    expect(res.healthStatus).toBe('healthy');
    expect(executedQuery).toBe('SELECT 1 AS ok');
  });
});
