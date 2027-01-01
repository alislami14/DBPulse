import { describe, it, expect } from 'vitest';
import {
  isSafePublicHttpUrl,
  extractMetadataFromHtml,
  resolveWebAppMetadata,
  probeWebsiteUptime,
} from '../src/services/appsService.js';

describe('Web Apps SSRF Protection', () => {
  it('allows public https and http URLs', () => {
    expect(isSafePublicHttpUrl('https://alfinance.vercel.app/')).toBe(true);
    expect(isSafePublicHttpUrl('https://si-acad.vercel.app/dashboard')).toBe(true);
  });

  it('blocks localhost, private IP ranges, and non-http protocols', () => {
    expect(isSafePublicHttpUrl('http://localhost:5175')).toBe(false);
    expect(isSafePublicHttpUrl('http://127.0.0.1:4000')).toBe(false);
    expect(isSafePublicHttpUrl('http://192.168.1.10')).toBe(false);
    expect(isSafePublicHttpUrl('http://10.0.0.5')).toBe(false);
    expect(isSafePublicHttpUrl('http://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isSafePublicHttpUrl('file:///etc/passwd')).toBe(false);
  });
});

describe('extractMetadataFromHtml', () => {
  it('prioritizes SVG icons and resolves relative URLs accurately', () => {
    const html = `
      <html>
        <head>
          <title>SI-Acad &amp; Planner</title>
          <meta name="description" content="Kelola jadwal, tugas &amp; kelompok." />
          <link rel="icon" type="image/x-icon" href="/favicon.ico" />
          <link rel="icon" type="image/png" sizes="64x64" href="/favicon.png" />
          <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        </head>
      </html>
    `;
    const meta = extractMetadataFromHtml(html, 'https://si-acad.vercel.app/');
    expect(meta.title).toBe('SI-Acad & Planner');
    expect(meta.description).toBe('Kelola jadwal, tugas & kelompok.');
    expect(meta.icon_url).toBe('https://si-acad.vercel.app/favicon.svg');
  });

  it('prioritizes high-res PNG icons over plain ico files', () => {
    const html = `
      <html>
        <head>
          <title>Aurum Tracker</title>
          <link rel="icon" type="image/x-icon" href="/favicon.ico" />
          <link rel="icon" type="image/png" sizes="192x192" href="/favicon-192.png" />
          <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        </head>
      </html>
    `;
    const meta = extractMetadataFromHtml(html, 'https://aurum-tracker-al.vercel.app/');
    expect(meta.icon_url).toBe('https://aurum-tracker-al.vercel.app/favicon-192.png');
  });

  it('falls back to origin favicon.ico when no link icon tag exists', () => {
    const meta = extractMetadataFromHtml('<title>Simple App</title>', 'https://example.com/sub/page');
    expect(meta.title).toBe('Simple App');
    expect(meta.icon_url).toBe('https://example.com/favicon.ico');
  });
});

describe('resolveWebAppMetadata', () => {
  it('fetches and parses metadata safely using provided fetch implementation', async () => {
    const res = await resolveWebAppMetadata('https://alfinance.vercel.app/', {
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        url: 'https://alfinance.vercel.app/',
        text: async () => '<title>ALFinance</title><link rel="apple-touch-icon" href="/IMG/icon-192.png" />',
      }),
    });
    expect(res.reachable).toBe(true);
    expect(res.domain).toBe('alfinance.vercel.app');
    expect(res.title).toBe('ALFinance');
    expect(res.icon_url).toBe('https://alfinance.vercel.app/IMG/icon-192.png');
  });

  it('rejects private URLs without calling fetch', async () => {
    let called = false;
    const res = await resolveWebAppMetadata('http://127.0.0.1:8080/', {
      fetchImpl: async () => {
        called = true;
        throw new Error('should not fetch');
      },
    });
    expect(called).toBe(false);
    expect(res.reachable).toBe(false);
    expect(res.icon_url).toBeNull();
  });
});

describe('probeWebsiteUptime', () => {
  it('marks 200 HEAD response as online', async () => {
    const res = await probeWebsiteUptime('https://alfinance.vercel.app/', {
      fetchImpl: async (_url, init) => {
        expect(init.method).toBe('HEAD');
        return { status: 200 };
      },
    });
    expect(res.uptime_status).toBe('online');
    expect(res.last_http_status).toBe(200);
    expect(res.last_response_time_ms).toBeGreaterThanOrEqual(0);
  });

  it('falls back to GET when server returns 405 to HEAD', async () => {
    const methods = [];
    const res = await probeWebsiteUptime('https://si-acad.vercel.app/', {
      fetchImpl: async (_url, init) => {
        methods.push(init.method);
        return init.method === 'HEAD' ? { status: 405 } : { status: 200 };
      },
    });
    expect(methods).toEqual(['HEAD', 'GET']);
    expect(res.uptime_status).toBe('online');
  });

  it('marks 500 HTTP error as down with status code', async () => {
    const res = await probeWebsiteUptime('https://broken.example.com/', {
      fetchImpl: async () => ({ status: 500 }),
    });
    expect(res.uptime_status).toBe('down');
    expect(res.last_http_status).toBe(500);
    expect(res.last_uptime_error).toBe('HTTP 500');
  });

  it('blocks private/localhost URLs without fetching', async () => {
    let called = false;
    const res = await probeWebsiteUptime('http://localhost:5175', {
      fetchImpl: async () => {
        called = true;
        return { status: 200 };
      },
    });
    expect(called).toBe(false);
    expect(res.uptime_status).toBe('down');
  });
});
