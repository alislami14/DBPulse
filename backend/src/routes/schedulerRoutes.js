import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireNonDemo, requireAuthOrSchedulerSecret } from '../middleware/authMiddleware.js';
import { validateBody } from '../middleware/validate.js';
import { getSchedulerOverview, upsertSchedule, runSchedulerTick } from '../services/schedulerService.js';

const router = Router();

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
