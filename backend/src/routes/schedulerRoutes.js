import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { requireAuth, requireNonDemo, requireAuthOrSchedulerSecret } from '../middleware/authMiddleware.js';
import { validateBody } from '../middleware/validate.js';
import { getSchedulerOverview, upsertSchedule, runSchedulerTick } from '../services/schedulerService.js';

const router = Router();

function safeEqual(a, b) {
  if (!a || !b || typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

const scheduleSchema = z.object({
  scope: z.enum(['global', 'group', 'project']),
  projectId: z.string().uuid().optional().nullable(),
  groupName: z.string().trim().max(40).optional().nullable(),
  intervalMinutes: z.coerce.number().min(5).max(10080),
  isPaused: z.boolean().optional(),
});

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const data = await getSchedulerOverview(req.user.id);
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

router.put(
  '/',
  requireAuth,
  requireNonDemo('Perubahan jadwal dinonaktifkan pada akun Demo. Daftar akun pribadi gratis untuk mengatur jadwal Anda.'),
  validateBody(scheduleSchema),
  async (req, res, next) => {
    try {
      const row = await upsertSchedule(req.user.id, req.validatedBody);
      return res.json({ schedule: row });
    } catch (err) {
      return next(err);
    }
  }
);

// Daily Vercel Cron keep-alive endpoint (secured by CRON_SECRET or X-Scheduler-Secret)
router.get('/cron', async (req, res, next) => {
  try {
    const authHeader = String(req.headers.authorization || '').trim();
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const schedulerHeader = String(req.headers['x-scheduler-secret'] || '').trim();

    const validCron = Boolean(env.cronSecret && bearerToken && safeEqual(bearerToken, env.cronSecret));
    const validSched = Boolean(env.schedulerSecret && schedulerHeader && safeEqual(schedulerHeader, env.schedulerSecret));

    if (!validCron && !validSched) {
      return res.status(401).json({ error: 'Unauthorized cron trigger.' });
    }

    const summary = await runSchedulerTick({ processNow: true, workerId: 'vercel-cron' });
    return res.json({ ok: true, ...summary });
  } catch (err) {
    return next(err);
  }
});

// Callable by logged-in user (scoped to own projects) OR external Cron via X-Scheduler-Secret
router.post('/run', requireAuthOrSchedulerSecret, async (req, res, next) => {
  try {
    const processNow = Boolean(req.body?.processNow ?? req.isSchedulerCall);
    const summary = await runSchedulerTick({
      processNow,
      ownerId: req.isSchedulerCall ? null : req.user.id,
    });
    return res.json({ ok: true, ...summary });
  } catch (err) {
    return next(err);
  }
});

export default router;
