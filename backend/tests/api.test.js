import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { parseRegisterEmail, INTERNAL_USER_DOMAIN } from '../src/routes/authRoutes.js';
import { computeNextRunAt, extractProjectRef } from '../src/utils/time.js';

describe('DBPulse Express API', () => {
  const app = createApp();

  it('responds 200 on GET /api/health', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.timezone).toBe('Asia/Jakarta');
  });

  it('validates registration payload on POST /api/auth/register', async () => {
    const shortRes = await request(app)
      .post('/api/auth/register')
      .send({ full_name: 'A', email: 'ab', password: '123' });
    expect(shortRes.status).toBe(400);

    const spaceRes = await request(app)
      .post('/api/auth/register')
      .send({ full_name: 'Budi Santoso', email: 'budi santoso', password: 'Password123!' });
    expect(spaceRes.status).toBe(400);

    const badEmailRes = await request(app)
      .post('/api/auth/register')
      .send({ full_name: 'Budi Santoso', email: 'budi@invalid', password: 'Password123!' });
    expect(badEmailRes.status).toBe(400);
  });

  it('normalizes simple usernames and full emails cleanly', () => {
    expect(parseRegisterEmail('budi.santoso')).toEqual({
      ok: true,
      authEmail: `budi.santoso@${INTERNAL_USER_DOMAIN}`,
    });
    expect(parseRegisterEmail('Admin@Domain.com')).toEqual({
      ok: true,
      authEmail: 'admin@domain.com',
    });
    expect(parseRegisterEmail('a b').ok).toBe(false);
    expect(parseRegisterEmail('bad@').ok).toBe(false);
  });

  it('exposes POST /api/auth/demo endpoint', async () => {
    const res = await request(app).post('/api/auth/demo').send({});
    expect(res.status).not.toBe(404);
  });

  it('protects private routes when unauthenticated', async () => {
    const res = await request(app).get('/api/projects');
    expect([401, 503]).toContain(res.status);
  });
});

describe('Time & Ref Utilities', () => {
  it('extracts Supabase project ref cleanly', () => {
    expect(extractProjectRef('https://wdjlotvibhvuwhmoxooq.supabase.co')).toBe('wdjlotvibhvuwhmoxooq');
  });

  it('clamps interval minutes safely when computing next run', () => {
    const base = new Date('2026-12-30T00:00:00.000Z');
    const next = new Date(computeNextRunAt(1, base));
    expect(next.getTime() - base.getTime()).toBe(5 * 60_000);
  });
});
