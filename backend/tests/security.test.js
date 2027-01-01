import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  isPrivateIp,
  isSafePublicHttpUrl,
  assertSafePostgresUrl,
  safePublicFetch,
  sanitizePostgrestSearch,
} from '../src/utils/ssrfGuard.js';

describe('SSRF & IP Guards', () => {
  it('detects private, loopback, metadata, CGNAT, and IPv4-mapped IPv6 addresses', () => {
    expect(isPrivateIp('127.0.0.1')).toBe(true);
    expect(isPrivateIp('10.0.0.1')).toBe(true);
    expect(isPrivateIp('172.16.5.10')).toBe(true);
    expect(isPrivateIp('192.168.1.1')).toBe(true);
    expect(isPrivateIp('169.254.169.254')).toBe(true);
    expect(isPrivateIp('100.64.0.5')).toBe(true);
    expect(isPrivateIp('0.0.0.0')).toBe(true);
    expect(isPrivateIp('::1')).toBe(true);
    expect(isPrivateIp('fc00::1')).toBe(true);
    expect(isPrivateIp('fe80::1')).toBe(true);
    expect(isPrivateIp('::ffff:127.0.0.1')).toBe(true);
    expect(isPrivateIp('::ffff:7f00:0001')).toBe(true);

    expect(isPrivateIp('8.8.8.8')).toBe(false);
    expect(isPrivateIp('1.1.1.1')).toBe(false);
    expect(isPrivateIp('2606:4700:4700::1111')).toBe(false);
  });

  it('blocks internal, obfuscated, credentialed, and non-http URLs', () => {
    expect(isSafePublicHttpUrl('https://supabase.com')).toBe(true);
    expect(isSafePublicHttpUrl('https://alfinance.vercel.app/')).toBe(true);

    expect(isSafePublicHttpUrl('http://localhost:4000')).toBe(false);
    expect(isSafePublicHttpUrl('http://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isSafePublicHttpUrl('http://2130706433/')).toBe(false);
    expect(isSafePublicHttpUrl('http://0x7f000001/')).toBe(false);
    expect(isSafePublicHttpUrl('http://0177.0.0.1/')).toBe(false);
    expect(isSafePublicHttpUrl('https://user:pass@supabase.com/')).toBe(false);
    expect(isSafePublicHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafePublicHttpUrl('file:///etc/passwd')).toBe(false);
  });

  it('blocks localhost and private postgres URLs', async () => {
    await expect(assertSafePostgresUrl('postgresql://u:p@localhost:5432/db', { skipDns: true })).rejects.toThrow();
    await expect(assertSafePostgresUrl('postgresql://u:p@127.0.0.1:5432/db', { skipDns: true })).rejects.toThrow();
    await expect(assertSafePostgresUrl('postgresql://u:p@169.254.169.254:5432/db', { skipDns: true })).rejects.toThrow();
    await expect(
      assertSafePostgresUrl('postgresql://u:p@db.abcdefghij.supabase.co:5432/postgres', { skipDns: true })
    ).resolves.toContain('supabase.co');
  });

  it('blocks HTTP redirects pointing to internal/metadata endpoints', async () => {
    await expect(
      safePublicFetch(
        'https://example.com/start',
        {},
        {
          skipDns: true,
          fetchImpl: async () => ({
            status: 302,
            headers: new Map([['location', 'http://169.254.169.254/latest/meta-data']]),
          }),
        }
      )
    ).rejects.toThrow();
  });
});

describe('PostgREST Filter Sanitization & HTTP Security Headers', () => {
  it('strips PostgREST AST injection characters', () => {
    expect(sanitizePostgrestSearch('foo,id.eq.1),bar(baz)*\\test')).toBe('foo id.eq.1 bar baz test');
  });

  it('sets strict security headers and disables x-powered-by', async () => {
    const app = createApp();
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('sets Cache-Control: no-store on sensitive auth endpoints', async () => {
    const app = createApp();
    const res = await request(app).post('/api/auth/logout');
    expect(res.headers['cache-control']).toContain('no-store');
  });

  it('rejects disallowed CORS origins with HTTP 403', async () => {
    const app = createApp();
    const res = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil-attacker.example');
    expect(res.status).toBe(403);
  });
});
