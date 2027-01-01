import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/authMiddleware.js';
import { probeLimiter } from '../middleware/rateLimiter.js';
import { validateBody } from '../middleware/validate.js';
import {
  getDataActivityOverview,
  scanProjectsDataActivity,
} from '../services/dataActivityService.js';

const router = Router();
router.use(requireAuth);

const scanSchema = z.object({
  projectId: z.string().uuid().optional().or(z.literal('')),
});

router.get('/', async (req, res, next) => {
  try {
    const range = ['24h', '7d', '30d'].includes(String(req.query.range || ''))
      ? String(req.query.range)
      : '24h';
    const data = await getDataActivityOverview(req.user.id, {
      projectId: String(req.query.projectId || ''),
      tableName: String(req.query.tableName || ''),
      range,
      page: Number(req.query.page || 1),
      pageSize: Math.min(100, Math.max(5, Number(req.query.pageSize || 20))),
    });
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

router.post('/scan', probeLimiter, validateBody(scanSchema), async (req, res, next) => {
  try {
    const data = await scanProjectsDataActivity(req.user.id, {
      projectId: req.validatedBody.projectId || '',
    });
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

export default router;
