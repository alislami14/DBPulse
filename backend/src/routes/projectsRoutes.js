import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireNonDemo } from '../middleware/authMiddleware.js';
import { validateBody } from '../middleware/validate.js';
import {
  listProjects,
  getProjectDetail,
  createProject,
  updateProject,
  deleteProject,
} from '../services/projectsService.js';
import { runAndPersistProjectCheck } from '../services/checkRunnerService.js';
import { isSafePublicHttpUrl } from '../utils/ssrfGuard.js';
import { probeLimiter } from '../middleware/rateLimiter.js';

const router = Router();
router.use(requireAuth);

const SQL_IDENT_RE = /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/;

const createSchema = z.object({
  project_name: z.string().trim().min(2, 'Nama proyek minimal 2 karakter.').max(80),
  project_ref: z.string().trim().max(40).optional().or(z.literal('')),
  project_url: z
    .string()
    .trim()
    .url('URL proyek harus berupa URL valid (https://...).')
    .refine((u) => isSafePublicHttpUrl(u), 'URL proyek harus berupa alamat publik HTTP/HTTPS yang valid.'),
  environment: z.enum(['production', 'staging', 'development']).optional(),
  group_name: z.string().trim().max(40).optional(),
  check_mode: z.enum(['rest_rpc', 'postgres']).optional(),
  interval_minutes: z.coerce.number().min(5).max(10080).optional(),
  monitoring_enabled: z.boolean().optional(),
  api_key: z.string().trim().max(2048).optional().or(z.literal('')),
  db_url: z.string().trim().max(2048).optional().or(z.literal('')),
  rpc_endpoint: z
    .string()
    .trim()
    .refine((v) => !v || SQL_IDENT_RE.test(v), 'Nama fungsi RPC tidak valid.')
    .optional()
    .or(z.literal('')),
  rest_table_probe: z
    .string()
    .trim()
    .refine((v) => !v || SQL_IDENT_RE.test(v), 'Nama tabel probe tidak valid.')
    .optional()
    .or(z.literal('')),
});

const updateSchema = createSchema.partial();

const bulkSchema = z.object({
  ids: z.array(z.string().uuid()).min(1, 'Pilih minimal satu proyek.'),
  action: z.enum(['enable', 'disable', 'check', 'delete']),
});

router.get('/', async (req, res, next) => {
  try {
    const data = await listProjects(req.user.id, {
      search: String(req.query.search || ''),
      status: String(req.query.status || ''),
      environment: String(req.query.environment || ''),
      page: Number(req.query.page || 1),
      pageSize: Math.min(100, Math.max(5, Number(req.query.pageSize || 20))),
    });
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/bulk',
  requireNonDemo('Aksi massal dinonaktifkan pada akun Demo. Daftar akun pribadi gratis untuk mengelola proyek Anda.'),
  validateBody(bulkSchema),
  async (req, res, next) => {
    try {
      const { ids, action } = req.validatedBody;
      let processed = 0;
      for (const id of ids) {
        if (action === 'enable') await updateProject(req.user.id, id, { monitoring_enabled: true });
        else if (action === 'disable') await updateProject(req.user.id, id, { monitoring_enabled: false });
        else if (action === 'delete') await deleteProject(req.user.id, id);
        else if (action === 'check') await runAndPersistProjectCheck({ projectId: id, ownerId: req.user.id, triggerSource: 'bulk' });
        processed += 1;
      }
      return res.json({ ok: true, processed, action });
    } catch (err) {
      return next(err);
    }
  }
);

router.get('/:id', async (req, res, next) => {
  try {
    const data = await getProjectDetail(req.user.id, req.params.id);
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/',
  requireNonDemo('Menambah proyek dinonaktifkan pada akun Demo. Daftar akun pribadi gratis untuk menambahkan proyek Supabase Anda.'),
  validateBody(createSchema),
  async (req, res, next) => {
    try {
      const project = await createProject(req.user.id, req.validatedBody);
      return res.status(201).json({ project });
    } catch (err) {
      return next(err);
    }
  }
);

router.put(
  '/:id',
  requireNonDemo('Mengubah proyek dinonaktifkan pada akun Demo. Daftar akun pribadi gratis untuk mengelola proyek Anda.'),
  validateBody(updateSchema),
  async (req, res, next) => {
    try {
      const project = await updateProject(req.user.id, req.params.id, req.validatedBody);
      return res.json({ project });
    } catch (err) {
      return next(err);
    }
  }
);

router.delete(
  '/:id',
  requireNonDemo('Menghapus proyek dinonaktifkan pada akun Demo. Daftar akun pribadi gratis untuk mengelola proyek Anda.'),
  async (req, res, next) => {
    try {
      const result = await deleteProject(req.user.id, req.params.id);
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  }
);

router.post('/:id/check', probeLimiter, async (req, res, next) => {
  try {
    const outcome = await runAndPersistProjectCheck({
      projectId: req.params.id,
      ownerId: req.user.id,
      triggerSource: 'manual',
    });
    return res.json(outcome);
  } catch (err) {
    return next(err);
  }
});

export default router;
