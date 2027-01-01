import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireNonDemo } from '../middleware/authMiddleware.js';
import { probeLimiter } from '../middleware/rateLimiter.js';
import { validateBody } from '../middleware/validate.js';
import {
  listWebApps,
  resolveWebAppMetadata,
  createWebApp,
  updateWebApp,
  refreshWebAppIcon,
  deleteWebApp,
  checkWebAppUptime,
  checkAllWebAppsUptime,
} from '../services/appsService.js';

const router = Router();
router.use(requireAuth);

const resolveSchema = z.object({
  url: z.string().trim().url('Masukkan URL valid (https://...).'),
});

const createSchema = z.object({
  app_name: z.string().trim().max(80).optional().or(z.literal('')),
  app_url: z.string().trim().url('URL aplikasi harus berupa URL valid (https://...).'),
  icon_url: z.string().trim().url('URL ikon tidak valid.').optional().or(z.literal('')),
  description: z.string().trim().max(240).optional().or(z.literal('')),
  category: z.string().trim().max(40).optional().or(z.literal('')),
  project_id: z.string().uuid().optional().nullable().or(z.literal('')),
  is_pinned: z.boolean().optional(),
});

const updateSchema = createSchema.partial();

router.get('/', async (req, res, next) => {
  try {
    const data = await listWebApps(req.user.id, {
      search: String(req.query.search || ''),
      category: String(req.query.category || ''),
    });
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

router.post('/resolve', probeLimiter, validateBody(resolveSchema), async (req, res, next) => {
  try {
    const meta = await resolveWebAppMetadata(req.validatedBody.url);
    return res.json(meta);
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/',
  requireNonDemo('Daftar aplikasi bawaan Mode Demo tidak dapat diubah. Daftar akun pribadi gratis untuk mengelola aplikasi web Anda sendiri.'),
  validateBody(createSchema),
  async (req, res, next) => {
  try {
    const app = await createWebApp(req.user.id, req.validatedBody);
    return res.status(201).json({ app });
  } catch (err) {
    return next(err);
  }
});

router.put(
  '/:id',
  requireNonDemo('Daftar aplikasi bawaan Mode Demo tidak dapat diubah. Daftar akun pribadi gratis untuk mengelola aplikasi web Anda sendiri.'),
  validateBody(updateSchema),
  async (req, res, next) => {
  try {
    const app = await updateWebApp(req.user.id, req.params.id, req.validatedBody);
    return res.json({ app });
  } catch (err) {
    return next(err);
  }
});

router.post('/check-all', probeLimiter, async (req, res, next) => {
  try {
    const summary = await checkAllWebAppsUptime(req.user.id);
    return res.json(summary);
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/check', probeLimiter, async (req, res, next) => {
  try {
    const result = await checkWebAppUptime(req.user.id, req.params.id);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/refresh-icon', probeLimiter, async (req, res, next) => {
  try {
    const result = await refreshWebAppIcon(req.user.id, req.params.id);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

router.delete(
  '/:id',
  requireNonDemo('Daftar aplikasi bawaan Mode Demo tidak dapat diubah. Daftar akun pribadi gratis untuk mengelola aplikasi web Anda sendiri.'),
  async (req, res, next) => {
  try {
    const result = await deleteWebApp(req.user.id, req.params.id);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

export default router;
