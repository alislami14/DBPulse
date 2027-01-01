import { supabaseAdmin, isDbConfigured } from '../config/supabase.js';
import { isSafePublicHttpUrl, safePublicFetch } from '../utils/ssrfGuard.js';

export { isSafePublicHttpUrl };

async function assertProjectOwned(ownerId, projectId) {
  if (!projectId) return;
  const { data: proj, error } = await supabaseAdmin
    .from('projects')
    .select('id')
    .eq('id', projectId)
    .eq('owner_id', ownerId)
    .maybeSingle();
  if (error) throw error;
  if (!proj) {
    const err = new Error('Proyek terkait tidak ditemukan atau bukan milik akun Anda.');
    err.statusCode = 403;
    throw err;
  }
}

function decodeHtmlEntities(str = '') {
  return String(str)
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

function getAttr(tag, name) {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` + '`' + `]+))`, 'i');
  const match = tag.match(re);
  return match ? decodeHtmlEntities(match[1] ?? match[2] ?? match[3] ?? '') : '';
}

function normalizeAppUrl(rawUrl = '') {
  const trimmed = String(rawUrl || '').trim();
  const parsed = new URL(trimmed);
  parsed.hash = '';
  const path = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${path}${parsed.search}`;
}

function scoreIconCandidate({ rel, type, sizes, href }) {
  const lowerRel = rel.toLowerCase();
  const lowerType = type.toLowerCase();
  const lowerHref = href.toLowerCase();

  if (lowerType.includes('svg') || /\.svg(\?|$)/i.test(lowerHref)) return 100;

  const sizeMatches = [...String(sizes || '').matchAll(/(\d+)\s*x\s*(\d+)/gi)];
  const maxDim = sizeMatches.reduce((acc, m) => Math.max(acc, Number(m[1]) || 0, Number(m[2]) || 0), 0);
  if (maxDim >= 128) return 95;

  if (lowerRel.includes('apple-touch-icon')) return 85;
  if (lowerType.includes('png') || lowerType.includes('webp') || /\.(png|webp)(\?|$)/i.test(lowerHref)) return 75;
  return 50;
}

/**
 * Extracts title, meta description, and highest-quality icon URL from raw HTML.
 */
export function extractMetadataFromHtml(html = '', baseUrl = '') {
  let origin = '';
  try {
    origin = new URL(baseUrl).origin;
  } catch {
    origin = '';
  }

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]).slice(0, 120) : '';

  let description = '';
  const metaTags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of metaTags) {
    const name = getAttr(tag, 'name').toLowerCase();
    const prop = getAttr(tag, 'property').toLowerCase();
    if (name === 'description' || prop === 'og:description') {
      const content = getAttr(tag, 'content');
      if (content) {
        description = content.slice(0, 240);
        if (name === 'description') break;
      }
    }
  }

  const candidates = [];
  const linkTags = html.match(/<link\b[^>]*>/gi) || [];
  for (const tag of linkTags) {
    const rel = getAttr(tag, 'rel');
    if (!/icon/i.test(rel)) continue;
    const href = getAttr(tag, 'href');
    if (!href || /^data:/i.test(href)) continue;

    try {
      const resolved = new URL(href, baseUrl).toString();
      if (/^https?:\/\//i.test(resolved)) {
        candidates.push({
          url: resolved,
          score: scoreIconCandidate({
            rel,
            type: getAttr(tag, 'type'),
            sizes: getAttr(tag, 'sizes'),
            href,
          }),
        });
      }
    } catch {
      // Ignore malformed href
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const icon_url = candidates[0]?.url || (origin ? `${origin}/favicon.ico` : null);

  return { title, description, icon_url };
}

/**
 * Fetches a public web app URL and extracts its title, description, and best icon URL.
 */
export async function resolveWebAppMetadata(rawUrl, { fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  let normalizedUrl = '';
  let domain = '';
  try {
    normalizedUrl = normalizeAppUrl(rawUrl);
    domain = new URL(normalizedUrl).hostname;
  } catch {
    return { reachable: false, status: null, url: '', domain: '', title: '', description: '', icon_url: null };
  }

  if (!isSafePublicHttpUrl(normalizedUrl)) {
    return {
      reachable: false,
      status: null,
      url: normalizedUrl,
      domain,
      title: '',
      description: '',
      icon_url: null,
      error: 'URL internal atau tidak didukung untuk pengambilan ikon otomatis.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await safePublicFetch(
      normalizedUrl,
      {
        method: 'GET',
        headers: {
          'User-Agent': 'DBPulse-AppDirectory/1.0',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        },
        signal: controller.signal,
      },
      { fetchImpl, skipDns: fetchImpl !== fetch }
    );

    const rawText = await res.text();
    const htmlSlice = rawText.slice(0, 65536);
    const meta = extractMetadataFromHtml(htmlSlice, res.url || normalizedUrl);

    return {
      reachable: res.ok,
      status: res.status,
      url: normalizedUrl,
      domain,
      title: meta.title,
      description: meta.description,
      icon_url: meta.icon_url,
    };
  } catch (err) {
    return {
      reachable: false,
      status: null,
      url: normalizedUrl,
      domain,
      title: '',
      description: '',
      icon_url: `${new URL(normalizedUrl).origin}/favicon.ico`,
      error: err?.name === 'AbortError' ? 'Timeout saat membaca halaman web.' : err?.message || 'Gagal mengambil metadata.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function listWebApps(ownerId, { search = '', category = '' } = {}) {
  if (!isDbConfigured || !supabaseAdmin) {
    return { rows: [], total: 0, categories: [] };
  }

  const { data: apps, error } = await supabaseAdmin
    .from('web_apps')
    .select('*, project:projects(id, project_name, project_ref, current_health_status, last_response_time_ms)')
    .eq('owner_id', ownerId)
    .order('is_pinned', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) throw error;

  const allRows = apps || [];
  const categories = Array.from(new Set(allRows.map((a) => a.category).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b, 'id')
  );

  const q = search.trim().toLowerCase();
  const cat = category.trim().toLowerCase();

  const filtered = allRows.filter((row) => {
    if (cat && String(row.category || '').toLowerCase() !== cat) return false;
    if (q) {
      const hay = `${row.app_name || ''} ${row.app_url || ''} ${row.description || ''} ${row.category || ''} ${row.project?.project_name || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return {
    rows: filtered,
    total: allRows.length,
    categories,
  };
}

export async function createWebApp(ownerId, payload) {
  const normalizedUrl = normalizeAppUrl(payload.app_url);
  if (!isSafePublicHttpUrl(normalizedUrl)) {
    const err = new Error('URL aplikasi harus berupa alamat HTTP/HTTPS publik yang valid.');
    err.statusCode = 400;
    throw err;
  }

  if (payload.icon_url?.trim() && !isSafePublicHttpUrl(payload.icon_url.trim())) {
    const err = new Error('URL ikon harus berupa alamat HTTP/HTTPS publik yang valid.');
    err.statusCode = 400;
    throw err;
  }

  if (payload.project_id) {
    await assertProjectOwned(ownerId, payload.project_id);
  }

  let resolvedIcon = payload.icon_url?.trim() || null;
  let resolvedName = payload.app_name?.trim() || '';
  let resolvedDesc = payload.description?.trim() || '';
  let fetchedAt = null;

  if (!resolvedIcon || !resolvedName) {
    const meta = await resolveWebAppMetadata(normalizedUrl);
    if (!resolvedIcon && meta.icon_url) resolvedIcon = meta.icon_url;
    if (!resolvedName && meta.title) resolvedName = meta.title.slice(0, 80);
    if (!resolvedDesc && meta.description) resolvedDesc = meta.description.slice(0, 240);
    fetchedAt = new Date().toISOString();
  }

  if (!resolvedName) {
    resolvedName = new URL(normalizedUrl).hostname;
  }

  const { data: app, error } = await supabaseAdmin
    .from('web_apps')
    .insert({
      owner_id: ownerId,
      project_id: payload.project_id || null,
      app_name: resolvedName,
      app_url: normalizedUrl,
      icon_url: resolvedIcon,
      description: resolvedDesc || null,
      category: payload.category?.trim() || 'Umum',
      is_pinned: Boolean(payload.is_pinned),
      last_icon_fetched_at: fetchedAt,
    })
    .select('*, project:projects(id, project_name, project_ref, current_health_status, last_response_time_ms)')
    .single();

  if (error) {
    if (error.code === '23505') {
      const dup = new Error('Aplikasi dengan URL tersebut sudah ada di daftar Anda.');
      dup.statusCode = 409;
      throw dup;
    }
    throw error;
  }

  return app;
}

export async function updateWebApp(ownerId, appId, payload) {
  const { data: existing, error: findErr } = await supabaseAdmin
    .from('web_apps')
    .select('*')
    .eq('id', appId)
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (findErr) throw findErr;
  if (!existing) {
    const err = new Error('Aplikasi tidak ditemukan.');
    err.statusCode = 404;
    throw err;
  }

  const updates = {};
  if (payload.app_name !== undefined) updates.app_name = payload.app_name.trim();
  if (payload.description !== undefined) updates.description = payload.description.trim() || null;
  if (payload.category !== undefined) updates.category = payload.category.trim() || 'Umum';
  if (payload.project_id !== undefined) {
    if (payload.project_id) {
      await assertProjectOwned(ownerId, payload.project_id);
    }
    updates.project_id = payload.project_id || null;
  }
  if (payload.is_pinned !== undefined) updates.is_pinned = Boolean(payload.is_pinned);

  let urlChanged = false;
  if (payload.app_url !== undefined) {
    const normalizedUrl = normalizeAppUrl(payload.app_url);
    if (!isSafePublicHttpUrl(normalizedUrl)) {
      const err = new Error('URL aplikasi harus berupa alamat HTTP/HTTPS publik yang valid.');
      err.statusCode = 400;
      throw err;
    }
    urlChanged = normalizedUrl !== existing.app_url;
    updates.app_url = normalizedUrl;
  }

  if (payload.icon_url !== undefined && payload.icon_url.trim()) {
    if (!isSafePublicHttpUrl(payload.icon_url.trim())) {
      const err = new Error('URL ikon harus berupa alamat HTTP/HTTPS publik yang valid.');
      err.statusCode = 400;
      throw err;
    }
    updates.icon_url = payload.icon_url.trim();
  } else if (urlChanged) {
    const meta = await resolveWebAppMetadata(updates.app_url);
    updates.icon_url = meta.icon_url;
    updates.last_icon_fetched_at = new Date().toISOString();
  }

  const { data: updated, error } = await supabaseAdmin
    .from('web_apps')
    .update(updates)
    .eq('id', appId)
    .eq('owner_id', ownerId)
    .select('*, project:projects(id, project_name, project_ref, current_health_status, last_response_time_ms)')
    .single();

  if (error) {
    if (error.code === '23505') {
      const dup = new Error('Aplikasi dengan URL tersebut sudah ada di daftar Anda.');
      dup.statusCode = 409;
      throw dup;
    }
    throw error;
  }

  return updated;
}

export async function refreshWebAppIcon(ownerId, appId) {
  const { data: existing, error: findErr } = await supabaseAdmin
    .from('web_apps')
    .select('*')
    .eq('id', appId)
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (findErr) throw findErr;
  if (!existing) {
    const err = new Error('Aplikasi tidak ditemukan.');
    err.statusCode = 404;
    throw err;
  }

  const meta = await resolveWebAppMetadata(existing.app_url);
  const { data: updated, error } = await supabaseAdmin
    .from('web_apps')
    .update({
      icon_url: meta.icon_url || existing.icon_url,
      last_icon_fetched_at: new Date().toISOString(),
    })
    .eq('id', appId)
    .eq('owner_id', ownerId)
    .select('*, project:projects(id, project_name, project_ref, current_health_status, last_response_time_ms)')
    .single();

  if (error) throw error;
  return { app: updated, meta };
}

export async function deleteWebApp(ownerId, appId) {
  const { data: target } = await supabaseAdmin
    .from('web_apps')
    .select('id')
    .eq('id', appId)
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (!target) {
    const err = new Error('Aplikasi tidak ditemukan.');
    err.statusCode = 404;
    throw err;
  }

  const { error } = await supabaseAdmin
    .from('web_apps')
    .delete()
    .eq('id', appId)
    .eq('owner_id', ownerId);

  if (error) throw error;
  return { deleted: true, id: appId };
}

/**
 * Probes a public website URL for uptime & latency (HEAD with GET fallback on 403/405/501).
 */
export async function probeWebsiteUptime(rawUrl, { fetchImpl = fetch, timeoutMs = 10_000 } = {}) {
  const checkedAt = new Date().toISOString();
  if (!isSafePublicHttpUrl(rawUrl)) {
    return {
      uptime_status: 'down',
      last_http_status: null,
      last_response_time_ms: null,
      last_uptime_error: 'URL internal atau tidak valid untuk pemeriksaan uptime.',
      last_checked_at: checkedAt,
    };
  }

  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let res = await safePublicFetch(
      rawUrl,
      {
        method: 'HEAD',
        headers: { 'User-Agent': 'DBPulse-UptimeMonitor/1.0' },
        signal: controller.signal,
      },
      { fetchImpl, skipDns: fetchImpl !== fetch }
    );

    if (res.status === 403 || res.status === 405 || res.status === 501) {
      res = await safePublicFetch(
        rawUrl,
        {
          method: 'GET',
          headers: { 'User-Agent': 'DBPulse-UptimeMonitor/1.0' },
          signal: controller.signal,
        },
        { fetchImpl, skipDns: fetchImpl !== fetch }
      );
    }

    const ms = Date.now() - start;
    if (res.status >= 200 && res.status < 400) {
      const slow = ms >= 2500;
      return {
        uptime_status: slow ? 'degraded' : 'online',
        last_http_status: res.status,
        last_response_time_ms: ms,
        last_uptime_error: slow ? `Respons lambat (${ms} ms).` : null,
        last_checked_at: checkedAt,
      };
    }

    return {
      uptime_status: 'down',
      last_http_status: res.status,
      last_response_time_ms: ms,
      last_uptime_error: `HTTP ${res.status}`,
      last_checked_at: checkedAt,
    };
  } catch (err) {
    return {
      uptime_status: 'down',
      last_http_status: null,
      last_response_time_ms: Date.now() - start,
      last_uptime_error: err?.name === 'AbortError' ? `Timeout (${timeoutMs} ms)` : err?.message || 'Tidak dapat dijangkau.',
      last_checked_at: checkedAt,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function checkWebAppUptime(ownerId, appId) {
  const { data: app, error: findErr } = await supabaseAdmin
    .from('web_apps')
    .select('*')
    .eq('id', appId)
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (findErr) throw findErr;
  if (!app) {
    const err = new Error('Aplikasi tidak ditemukan.');
    err.statusCode = 404;
    throw err;
  }

  const probe = await probeWebsiteUptime(app.app_url);
  const { data: updated, error } = await supabaseAdmin
    .from('web_apps')
    .update(probe)
    .eq('id', app.id)
    .eq('owner_id', ownerId)
    .select('*, project:projects(id, project_name, project_ref, current_health_status, last_response_time_ms)')
    .single();

  if (error) throw error;
  return { app: updated, probe };
}

export async function checkAllWebAppsUptime(ownerId) {
  const { data: apps, error } = await supabaseAdmin
    .from('web_apps')
    .select('*')
    .eq('owner_id', ownerId)
    .order('is_pinned', { ascending: false });

  if (error) throw error;
  const rows = apps || [];
  const results = [];

  for (const app of rows) {
    const probe = await probeWebsiteUptime(app.app_url);
    const { data: updated } = await supabaseAdmin
      .from('web_apps')
      .update(probe)
      .eq('id', app.id)
      .eq('owner_id', ownerId)
      .select('*, project:projects(id, project_name, project_ref, current_health_status, last_response_time_ms)')
      .single();
    results.push({
      id: app.id,
      app_name: app.app_name,
      app_url: app.app_url,
      ...probe,
      app: updated || app,
    });
  }

  const online = results.filter((r) => r.uptime_status === 'online').length;
  const degraded = results.filter((r) => r.uptime_status === 'degraded').length;
  const down = results.filter((r) => r.uptime_status === 'down').length;
  return { checked: results.length, online, degraded, down, results };
}
