import { env, isDbConfigured } from '../config/env.js';
import { supabaseAdmin } from '../config/supabase.js';

function parseCookieHeader(header = '') {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    out[key] = decodeURIComponent(val);
  }
  return out;
}

export function extractBearerToken(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  const cookies = parseCookieHeader(req.headers.cookie || '');
  return cookies.dbpulse_token || '';
}

export async function requireAuth(req, res, next) {
  try {
    if (!isDbConfigured || !supabaseAdmin) {
      return res.status(503).json({
        error: 'Database DBPulse belum dikonfigurasi pada backend/.env.',
      });
    }

    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Sesi tidak ditemukan. Silakan login terlebih dahulu.' });
    }

    const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(token);
    if (userErr || !userData?.user) {
      return res.status(401).json({ error: 'Sesi tidak valid atau sudah kedaluwarsa.' });
    }

    const { data: profile, error: profErr } = await supabaseAdmin
      .from('users')
      .select('id, email, full_name, role, is_active, is_demo')
      .eq('id', userData.user.id)
      .maybeSingle();

    if (profErr || !profile) {
      return res.status(403).json({
        error: 'Profil pengguna belum terdaftar pada tabel public.users.',
      });
    }

    if (!profile.is_active) {
      return res.status(403).json({ error: 'Akun Anda sedang dinonaktifkan.' });
    }

    req.user = profile;
    req.adminUser = profile;
    req.authToken = token;
    return next();
  } catch (err) {
    return next(err);
  }
}

export function requireAdmin(req, res, next) {
  return requireAuth(req, res, (err) => {
    if (err) return next(err);
    if (!req.user || req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Akses khusus administrator DBPulse.' });
    }
    return next();
  });
}

export function requireNonDemo(message = 'Aksi ini dinonaktifkan pada akun Demo. Daftar akun pribadi gratis untuk fitur penuh.') {
  return (req, res, next) => {
    if (req.user?.is_demo) {
      return res.status(403).json({ error: message });
    }
    return next();
  };
}

export async function requireAuthOrSchedulerSecret(req, res, next) {
  const secretHeader = String(req.headers['x-scheduler-secret'] || '').trim();
  if (env.schedulerSecret && secretHeader && secretHeader === env.schedulerSecret) {
    req.isSchedulerCall = true;
    return next();
  }
  return requireAuth(req, res, next);
}

export const requireAdminOrSchedulerSecret = requireAuthOrSchedulerSecret;
