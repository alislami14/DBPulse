import dns from 'node:dns/promises';

function isPrivateIpv4(ip) {
  const match = String(ip).match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return false;
  const parts = match.slice(1).map(Number);
  if (parts.some((n) => n < 0 || n > 255)) return true;
  const [a, b] = parts;

  if (a === 0 || a === 10 || a === 127) return true; // Unspecified, RFC1918, loopback
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 169 && b === 254) return true; // Link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
  if (a === 192 && b === 168) return true; // RFC1918
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

/**
 * Checks whether an IPv4 or IPv6 address belongs to a private, loopback,
 * link-local, metadata, multicast, or unspecified range.
 */
export function isPrivateIp(rawIp) {
  const ip = String(rawIp || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!ip) return true;

  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) {
    return isPrivateIpv4(ip);
  }

  // Handle IPv6 addresses
  if (ip.includes(':')) {
    const clean = ip.split('%')[0];
    if (clean === '::' || clean === '::1') return true;

    // Dotted IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1)
    const mappedDot = clean.match(/^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
    if (mappedDot) {
      return isPrivateIpv4(mappedDot[1]);
    }

    // Hex IPv4-mapped IPv6 (e.g. ::ffff:7f00:0001)
    const mappedHex = clean.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHex) {
      const hi = parseInt(mappedHex[1], 16);
      const lo = parseInt(mappedHex[2], 16);
      const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isPrivateIpv4(ipv4);
    }

    // Unique local (fc00::/7), link-local (fe80::/10), multicast (ff00::/8)
    const firstHextetMatch = clean.match(/^([0-9a-f]{1,4}):/);
    if (firstHextetMatch) {
      const first = parseInt(firstHextetMatch[1], 16);
      if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7
      if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10
      if ((first & 0xff00) === 0xff00) return true; // ff00::/8
    }
    return false;
  }

  return false;
}

function isBlockedHostname(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.home.arpa')
  ) {
    return true;
  }

  // Block numeric-only/hex/octal obfuscated IPv4 literals (e.g. 2130706433, 0x7f000001, 0177.0.0.1)
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/.test(host)) return true;
  if (/^0\d+\.\d+/.test(host)) return true;

  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')) {
    return isPrivateIp(host);
  }
  return false;
}

/**
 * Validates that a URL is a safe public http/https destination without embedded credentials.
 */
export function isSafePublicHttpUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  if (isBlockedHostname(parsed.hostname)) return false;
  return true;
}

async function assertHostResolvesPublic(hostname) {
  const cleanHost = String(hostname || '').trim().replace(/^\[|\]$/g, '');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(cleanHost) || cleanHost.includes(':')) {
    if (isPrivateIp(cleanHost)) {
      const err = new Error('Akses ke alamat IP internal atau privat diblokir.');
      err.statusCode = 400;
      throw err;
    }
    return;
  }

  let records = [];
  try {
    records = await dns.lookup(cleanHost, { all: true, verbatim: true });
  } catch {
    // Allow DNS resolution failures to surface naturally as unreachable during fetch
    return;
  }

  for (const rec of records) {
    if (isPrivateIp(rec.address)) {
      const err = new Error('Domain tujuan mengarah ke alamat IP internal dan diblokir demi keamanan.');
      err.statusCode = 400;
      throw err;
    }
  }
}

export async function assertSafePublicUrl(rawUrl, { skipDns = false } = {}) {
  if (!isSafePublicHttpUrl(rawUrl)) {
    const err = new Error('URL tujuan harus berupa alamat publik HTTP/HTTPS yang valid (akses jaringan internal diblokir).');
    err.statusCode = 400;
    throw err;
  }

  if (!skipDns) {
    const parsed = new URL(String(rawUrl).trim());
    await assertHostResolvesPublic(parsed.hostname);
  }

  return String(rawUrl).trim();
}

export async function assertSafePostgresUrl(rawUrl, { skipDns = false } = {}) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    const err = new Error('Format connection string PostgreSQL tidak valid.');
    err.statusCode = 400;
    throw err;
  }

  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    const err = new Error('Connection string harus menggunakan protokol postgres:// atau postgresql://.');
    err.statusCode = 400;
    throw err;
  }

  if (isBlockedHostname(parsed.hostname)) {
    const err = new Error('Host PostgreSQL internal atau localhost tidak diizinkan.');
    err.statusCode = 400;
    throw err;
  }

  if (!skipDns) {
    await assertHostResolvesPublic(parsed.hostname);
  }

  return String(rawUrl).trim();
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * Fetch wrapper that validates every redirect hop against SSRF rules.
 */
export async function safePublicFetch(
  rawUrl,
  init = {},
  { fetchImpl = fetch, maxRedirects = 4, skipDns = fetchImpl !== fetch } = {}
) {
  let currentUrl = String(rawUrl || '').trim();
  let hops = 0;

  while (true) {
    await assertSafePublicUrl(currentUrl, { skipDns });
    const res = await fetchImpl(currentUrl, {
      ...init,
      redirect: 'manual',
    });

    const location = res?.headers?.get?.('location');
    if (REDIRECT_STATUSES.has(res.status) && location) {
      hops += 1;
      if (hops > maxRedirects) {
        const err = new Error('Terlalu banyak pengalihan (redirect) pada URL tujuan.');
        err.statusCode = 400;
        throw err;
      }
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }

    return res;
  }
}

/**
 * Sanitizes user search text before inserting into PostgREST .or() or .ilike() filters.
 */
export function sanitizePostgrestSearch(raw, maxLen = 80) {
  return String(raw || '')
    .replace(/[,()*\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}
