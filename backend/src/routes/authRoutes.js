import { Router } from 'express';
import { z } from 'zod';
import { env, isDbConfigured } from '../config/env.js';
import { supabaseAuth, supabaseAdmin } from '../config/supabase.js';
import { requireAuth, requireNonDemo } from '../middleware/authMiddleware.js';
import { loginLimiter } from '../middleware/rateLimiter.js';
import { validateBody } from '../middleware/validate.js';
import { ensureDemoUserAndSeed } from '../services/demoService.js';

const router = Router();

export const INTERNAL_USER_DOMAIN = 'users.dbpulse.app';
const SIMPLE_ID_RE = /^[a-z0-9._-]{3,50}$/;
const FULL_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseRegisterEmail(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  if (clean.includes('@')) {
    if (!FULL_EMAIL_RE.test(clean)) {
      return { ok: false, error: 'Format email tidak valid.' };
    }
    return { ok: true, authEmail: clean };
  }
  if (!SIMPLE_ID_RE.test(clean)) {
    return {
      ok: false,
      error: 'Gunakan minimal 3 karakter huruf, angka, titik, atau garis bawah tanpa spasi.',
    };
  }
  return { ok: true, authEmail: `${clean}@${INTERNAL_USER_DOMAIN}` };
}

async function resolveLoginEmail(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  if (clean.includes('@')) {
    return { authEmail: clean };
  }
  if (!SIMPLE_ID_RE.test(clean)) {
    return { error: 'Email atau password tidak valid.', status: 401 };
  }

  const internalEmail = `${clean}@${INTERNAL_USER_DOMAIN}`;
  const escapedPrefix = clean.replace(/[%_]/g, (m) => `\\${m}`);
  const { data: candidates, error } = await supabaseAdmin
    .from('users')
    .select('email')
    .ilike('email', `${escapedPrefix}@%`)
    .limit(5);

  if (error) throw error;

  const exactPrefix = `${clean}@`;
  const matched = (candidates || []).filter((u) =>
    String(u.email || '').toLowerCase().startsWith(exactPrefix)
  );

  const exactInternal = matched.find((u) => String(u.email || '').toLowerCase() === internalEmail);
  if (exactInternal) {
    return { authEmail: exactInternal.email };
  }
  if (matched.length === 1) {
    return { authEmail: matched[0].email };
  }
  if (matched.length > 1) {
    return {
      error: 'Ditemukan beberapa akun dengan awalan sama. Masukkan alamat email lengkap Anda.',
      status: 400,
    };
  }
  return { error: 'Email atau password tidak valid.', status: 401 };
}

const registerSchema = z.object({
  full_name: z.string().trim().min(2, 'Nama lengkap minimal 2 karakter.').max(80),
  email: z.string().trim().toLowerCase().min(3, 'Email minimal 3 karakter.').max(120),
  password: z.string().min(8, 'Password minimal 8 karakter.').max(128),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(2, 'Email wajib diisi.').max(120),
  password: z.string().min(1, 'Password wajib diisi.'),
});

const profileSchema = z.object({
  full_name: z.string().trim().min(2, 'Nama lengkap minimal 2 karakter.').max(80),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Password saat ini wajib diisi.'),
  newPassword: z.string().min(8, 'Password baru minimal 8 karakter.').max(128),
});

function setSessionCookie(res, session) {
  res.cookie('dbpulse_token', session.access_token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.isProd,
    path: '/',
    maxAge: (session.expires_in || 3600) * 1000,
  });
}

// Open registration with instant login (supports full email or simple username without @)
router.post('/register', loginLimiter, validateBody(registerSchema), async (req, res, next) => {
  try {
    if (!isDbConfigured || !supabaseAuth || !supabaseAdmin) {
      return res.status(503).json({ error: 'Database DBPulse belum dikonfigurasi pada backend/.env.' });
    }

    const { full_name: fullName, email, password } = req.validatedBody;
    const parsed = parseRegisterEmail(email);
    if (!parsed.ok) {
      return res.status(400).json({ error: parsed.error });
    }

    const authEmail = parsed.authEmail;
    if (authEmail === env.demoEmail || email === 'demo') {
      return res.status(400).json({ error: 'Email tersebut dicadangkan untuk akun Demo.' });
    }

    const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email: authEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });

    if (createErr || !created?.user) {
      const msg = String(createErr?.message || '');
      if (/already|registered|exists|duplicate/i.test(msg)) {
        return res.status(409).json({ error: 'Email atau nama akun sudah terdaftar. Silakan masuk dengan akun Anda.' });
      }
      return res.status(400).json({ error: msg || 'Gagal membuat akun baru.' });
    }

    const nowIso = new Date().toISOString();
    const { data: profile, error: profErr } = await supabaseAdmin
      .from('users')
      .upsert(
        {
          id: created.user.id,
          email: authEmail,
          full_name: fullName,
          role: 'user',
          is_active: true,
          is_demo: false,
          last_login_at: nowIso,
        },
        { onConflict: 'id' }
      )
      .select('id, email, full_name, role, is_active, is_demo')
      .single();

    if (profErr) {
      await supabaseAdmin.auth.admin.deleteUser(created.user.id).catch(() => {});
      throw profErr;
    }

    await supabaseAdmin
      .from('user_settings')
      .upsert({ user_id: profile.id }, { onConflict: 'user_id' });

    const { data: signInData, error: signInErr } = await supabaseAuth.auth.signInWithPassword({
      email: authEmail,
      password,
    });
    if (signInErr || !signInData?.session) {
      return res.status(201).json({
        user: profile,
        token: null,
        message: 'Akun berhasil dibuat. Silakan login.',
      });
    }

    setSessionCookie(res, signInData.session);
    return res.status(201).json({
      user: profile,
      token: signInData.session.access_token,
      expiresAt: signInData.session.expires_at,
    });
  } catch (err) {
    return next(err);
  }
});

// Multi-user login (supports full email or simple username prefix without @)
router.post('/login', loginLimiter, validateBody(loginSchema), async (req, res, next) => {
  try {
    if (!isDbConfigured || !supabaseAuth || !supabaseAdmin) {
      return res.status(503).json({ error: 'Database DBPulse belum dikonfigurasi pada backend/.env.' });
    }

    const { email, password } = req.validatedBody;
    const resolved = await resolveLoginEmail(email);
    if (resolved.error) {
      return res.status(resolved.status || 401).json({ error: resolved.error });
    }

    const { data, error } = await supabaseAuth.auth.signInWithPassword({
      email: resolved.authEmail,
      password,
    });
    if (error || !data?.session || !data?.user) {
      return res.status(401).json({ error: 'Email atau password tidak valid.' });
    }

    const { data: profile } = await supabaseAdmin
      .from('users')
      .select('id, email, full_name, role, is_active, is_demo')
      .eq('id', data.user.id)
      .maybeSingle();

    if (!profile || !profile.is_active) {
      return res.status(403).json({ error: 'Akun tidak aktif atau belum terdaftar di DBPulse.' });
    }

    await supabaseAdmin
      .from('users')
      .update({ last_login_at: new Date().toISOString() })
      .eq('id', profile.id);

    setSessionCookie(res, data.session);
    return res.json({
      user: profile,
      token: data.session.access_token,
      expiresAt: data.session.expires_at,
    });
  } catch (err) {
    return next(err);
  }
});

// One-click Hybrid Demo Account login
router.post('/demo', loginLimiter, async (_req, res, next) => {
  try {
    if (!isDbConfigured || !supabaseAuth || !supabaseAdmin) {
      return res.status(503).json({ error: 'Database DBPulse belum dikonfigurasi pada backend/.env.' });
    }

    const profile = await ensureDemoUserAndSeed();
    let { data, error } = await supabaseAuth.auth.signInWithPassword({
      email: env.demoEmail,
      password: env.demoPassword,
    });

    if (error || !data?.session) {
      await supabaseAdmin.auth.admin.updateUserById(profile.id, {
        password: env.demoPassword,
        email_confirm: true,
      });
      const retry = await supabaseAuth.auth.signInWithPassword({
        email: env.demoEmail,
        password: env.demoPassword,
      });
      data = retry.data;
      error = retry.error;
    }

    if (error || !data?.session) {
      return res.status(500).json({ error: 'Gagal membuka sesi akun Demo.' });
    }

    await supabaseAdmin
      .from('users')
      .update({ last_login_at: new Date().toISOString() })
      .eq('id', profile.id);

    setSessionCookie(res, data.session);
    return res.json({
      user: profile,
      token: data.session.access_token,
      expiresAt: data.session.expires_at,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/logout', (_req, res) => {
  res.clearCookie('dbpulse_token', {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.isProd,
    path: '/',
  });
  return res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  return res.json({ user: req.user });
});

router.put(
  '/profile',
  requireAuth,
  requireNonDemo('Profil akun Demo tidak dapat diubah. Daftar akun pribadi gratis untuk mengatur profil Anda.'),
  validateBody(profileSchema),
  async (req, res, next) => {
    try {
      const { data: updated, error } = await supabaseAdmin
        .from('users')
        .update({ full_name: req.validatedBody.full_name })
        .eq('id', req.user.id)
        .select('id, email, full_name, role, is_active, is_demo')
        .single();
      if (error) throw error;
      return res.json({ user: updated });
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  '/change-password',
  loginLimiter,
  requireAuth,
  requireNonDemo('Password akun Demo tidak dapat diubah. Daftar akun pribadi gratis untuk mengelola password Anda.'),
  validateBody(changePasswordSchema),
  async (req, res, next) => {
    try {
      const { currentPassword, newPassword } = req.validatedBody;
      const { error: verifyErr } = await supabaseAuth.auth.signInWithPassword({
        email: req.user.email,
        password: currentPassword,
      });
      if (verifyErr) {
        return res.status(401).json({ error: 'Password saat ini tidak sesuai.' });
      }

      const { error } = await supabaseAdmin.auth.admin.updateUserById(req.user.id, {
        password: newPassword,
      });
      if (error) return res.status(500).json({ error: 'Gagal memperbarui password.' });
      return res.json({ ok: true, message: 'Password berhasil diperbarui.' });
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
