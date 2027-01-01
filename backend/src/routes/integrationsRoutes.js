import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireNonDemo } from '../middleware/authMiddleware.js';
import { validateBody } from '../middleware/validate.js';
import { supabaseAdmin } from '../config/supabase.js';
import {
  listIntegrations,
  connectIntegration,
  testSupabasePat,
  fetchRemoteProjectsForIntegration,
  importSelectedProjects,
  syncIntegration,
} from '../services/integrationService.js';

const router = Router();
router.use(requireAuth);

const DEMO_INTEGRATION_MSG =
  'Integrasi akun Supabase (PAT) dinonaktifkan di Mode Demo demi keamanan. Daftar akun pribadi gratis untuk menghubungkan akun Supabase Anda.';

const connectSchema = z.object({
  accountLabel: z.string().trim().min(2, 'Label akun minimal 2 karakter.').max(60),
  pat: z.string().trim().min(10, 'Personal Access Token tidak valid.'),
  autoSyncEnabled: z.boolean().optional(),
  syncIntervalHours: z.coerce.number().min(1).max(168).optional(),
});

const testSchema = z.object({
  pat: z.string().trim().min(10, 'Masukkan Personal Access Token.'),
});

const importSchema = z.object({
  integrationId: z.string().uuid(),
  projectRefs: z.array(z.string().trim().min(1)),
});

const patchSchema = z.object({
  autoSyncEnabled: z.boolean().optional(),
  syncIntervalHours: z.coerce.number().min(1).max(168).optional(),
});

router.get('/', async (req, res, next) => {
  try {
    const data = await listIntegrations(req.user.id);
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

router.post('/', requireNonDemo(DEMO_INTEGRATION_MSG), validateBody(connectSchema), async (req, res, next) => {
  try {
    const result = await connectIntegration(req.user.id, req.validatedBody);
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
});

router.post('/test', requireNonDemo(DEMO_INTEGRATION_MSG), validateBody(testSchema), async (req, res, next) => {
  try {
    const projects = await testSupabasePat(req.validatedBody.pat);
    return res.json({
      ok: true,
      projectCount: projects.length,
      message: `Koneksi berhasil. ${projects.length} proyek ditemukan di akun Supabase.`,
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id/remote-projects', requireNonDemo(DEMO_INTEGRATION_MSG), async (req, res, next) => {
  try {
    const projects = await fetchRemoteProjectsForIntegration(req.user.id, req.params.id);
    return res.json({ projects });
  } catch (err) {
    return next(err);
  }
});

router.post('/import', requireNonDemo(DEMO_INTEGRATION_MSG), validateBody(importSchema), async (req, res, next) => {
  try {
    const result = await importSelectedProjects(
      req.user.id,
      req.validatedBody.integrationId,
      req.validatedBody.projectRefs
    );
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/sync', requireNonDemo(DEMO_INTEGRATION_MSG), async (req, res, next) => {
  try {
    const result = await syncIntegration(req.user.id, req.params.id, 'manual');
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

router.put('/:id', requireNonDemo(DEMO_INTEGRATION_MSG), validateBody(patchSchema), async (req, res, next) => {
  try {
    const updates = {};
    if (req.validatedBody.autoSyncEnabled !== undefined) {
      updates.auto_sync_enabled = req.validatedBody.autoSyncEnabled;
    }
    if (req.validatedBody.syncIntervalHours !== undefined) {
      updates.sync_interval_hours = req.validatedBody.syncIntervalHours;
      updates.next_sync_at = new Date(Date.now() + req.validatedBody.syncIntervalHours * 3600_000).toISOString();
    }
    const { data, error } = await supabaseAdmin
      .from('integrations')
      .update(updates)
      .eq('id', req.params.id)
      .eq('owner_id', req.user.id)
      .select('id, owner_id, provider, account_label, pat_masked, status, auto_sync_enabled, sync_interval_hours, last_sync_at, next_sync_at, last_error, created_at, updated_at')
      .single();
    if (error) throw error;
    return res.json({ integration: data });
  } catch (err) {
    return next(err);
  }
});

export default router;
