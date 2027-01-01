import { describe, it, expect } from 'vitest';
import { computeTableDeltas, fetchProjectTableStats } from '../src/services/dataActivityService.js';

describe('Data Activity Delta Engine', () => {
  it('returns empty deltas on initial baseline capture', () => {
    const current = [
      { schema_name: 'public', table_name: 'users', live_rows: 10, total_inserts: 10, total_updates: 2, total_deletes: 0 },
    ];
    expect(computeTableDeltas([], current)).toEqual([]);
  });

  it('computes exact insert, update, and delete deltas on subsequent snapshots', () => {
    const prev = [
      { schema_name: 'public', table_name: 'users', live_rows: 10, total_inserts: 10, total_updates: 2, total_deletes: 1 },
      { schema_name: 'public', table_name: 'projects', live_rows: 4, total_inserts: 4, total_updates: 1, total_deletes: 0 },
    ];
    const current = [
      { schema_name: 'public', table_name: 'users', live_rows: 13, total_inserts: 14, total_updates: 5, total_deletes: 2 },
      { schema_name: 'public', table_name: 'projects', live_rows: 4, total_inserts: 4, total_updates: 1, total_deletes: 0 },
    ];
    const deltas = computeTableDeltas(prev, current);
    expect(deltas).toHaveLength(1);
    expect(deltas[0]).toEqual({
      schema_name: 'public',
      table_name: 'users',
      inserts_delta: 4,
      updates_delta: 3,
      deletes_delta: 1,
      live_rows_after: 13,
    });
  });

  it('handles counter resets without false negative or phantom spikes', () => {
    const prev = [
      { schema_name: 'public', table_name: 'logs', live_rows: 50, total_inserts: 500, total_updates: 20, total_deletes: 10 },
    ];
    const current = [
      { schema_name: 'public', table_name: 'logs', live_rows: 50, total_inserts: 2, total_updates: 0, total_deletes: 0 },
    ];
    expect(computeTableDeltas(prev, current)).toEqual([]);
  });

  it('skips ignored tables to prevent self-monitoring feedback loops', () => {
    const prev = [
      { schema_name: 'public', table_name: 'project_table_snapshots', live_rows: 5, total_inserts: 5, total_updates: 0, total_deletes: 0 },
      { schema_name: 'public', table_name: 'projects', live_rows: 4, total_inserts: 4, total_updates: 0, total_deletes: 0 },
    ];
    const current = [
      { schema_name: 'public', table_name: 'project_table_snapshots', live_rows: 12, total_inserts: 12, total_updates: 7, total_deletes: 0 },
      { schema_name: 'public', table_name: 'projects', live_rows: 5, total_inserts: 5, total_updates: 0, total_deletes: 0 },
    ];
    const deltas = computeTableDeltas(prev, current, { ignoreTables: ['project_table_snapshots'] });
    expect(deltas).toHaveLength(1);
    expect(deltas[0].table_name).toBe('projects');
  });
});

describe('fetchProjectTableStats', () => {
  const project = {
    id: 'p1',
    project_url: 'https://example.supabase.co',
    check_mode: 'rest_rpc',
  };

  it('normalizes 200 RPC response and omits Authorization header for sb_publishable_ keys', async () => {
    const res = await fetchProjectTableStats({
      project,
      credential: { encrypted_api_key: 'enc' },
      decryptFn: () => 'sb_publishable_abc123',
      fetchImpl: async (url, init) => {
        expect(url).toBe('https://example.supabase.co/rest/v1/rpc/dbpulse_table_stats');
        expect(init.headers.Authorization).toBeUndefined();
        expect(init.headers.apikey).toBe('sb_publishable_abc123');
        return {
          ok: true,
          status: 200,
          json: async () => [
            { schema_name: 'public', table_name: 'wallets', live_rows: '7', total_inserts: '12', total_updates: '3', total_deletes: '1' },
          ],
        };
      },
    });
    expect(res.supported).toBe(true);
    expect(res.tables).toEqual([
      { schema_name: 'public', table_name: 'wallets', live_rows: 7, total_inserts: 12, total_updates: 3, total_deletes: 1 },
    ]);
  });

  it('returns rpc_not_installed gracefully on HTTP 404', async () => {
    const res = await fetchProjectTableStats({
      project,
      credential: { encrypted_api_key: 'enc' },
      decryptFn: () => 'sb_publishable_abc123',
      fetchImpl: async () => ({ ok: false, status: 404 }),
    });
    expect(res).toEqual({ supported: false, reason: 'rpc_not_installed', tables: [] });
  });
});
