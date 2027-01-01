import { Router } from 'express';
import { z } from 'zod';
import { env, isDbConfigured, isEncryptionConfigured } from '../config/env.js';
import { supabaseAdmin } from '../config/supabase.js';
import { requireAuth, requireNonDemo } from '../middleware/authMiddleware.js';
import { validateBody } from '../middleware/validate.js';
import { getSystemSettings, getUserSettings, updateUserSettings } from '../services/settingsService.js';
import { sanitizePostgrestSearch } from '../utils/ssrfGuard.js';

const router = Router();

router.get('/health', (_req, res) => {
  return res.json({
    status: 'ok',
    service: 'dbpulse-backend',
    timezone: 'Asia/Jakarta',
    dbConfigured: isDbConfigured,
    encryptionConfigured: isEncryptionConfigured,
    timestamp: new Date().toISOString(),
  });
});

router.get('/system/status', requireAuth, async (req, res, next) => {
  try {
    let dbStatus = 'disconnected';
    let integrationsCount = 0;
    let connectedIntegrations = 0;
    const settings = await getSystemSettings();

    if (isDbConfigured && supabaseAdmin) {
      const { error } = await supabaseAdmin.from('system_settings').select('id').eq('id', 'default').maybeSingle();
      dbStatus = error ? 'error' : 'healthy';

      const { data: ints } = await supabaseAdmin
        .from('integrations')
        .select('status')
        .eq('owner_id', req.user.id);
      integrationsCount = (ints || []).length;
      connectedIntegrations = (ints || []).filter((i) => i.status === 'connected').length;
    }

    const now = Date.now();
    const workerFresh = settings.last_worker_heartbeat_at
      ? now - new Date(settings.last_worker_heartbeat_at).getTime() < 2 * 60_000
      : false;
    const schedulerFresh = settings.last_scheduler_run_at
      ? now - new Date(settings.last_scheduler_run_at).getTime() < 60 * 60_000
      : false;

    return res.json({
      backend: { status: 'healthy', label: 'Backend API', detail: `Port ${env.port}` },
      database: { status: dbStatus, label: 'Database DBPulse', detail: dbStatus === 'healthy' ? 'Terhubung' : 'Belum terhubung' },
      scheduler: {
        status: settings.last_scheduler_run_at ? (schedulerFresh ? 'healthy' : 'warning') : 'unknown',
        label: 'Scheduler',
        detail: settings.last_scheduler_run_at
          ? `Terakhir: ${settings.last_scheduler_run_at}`
          : 'Belum pernah dijalankan',
        lastRunAt: settings.last_scheduler_run_at,
      },
      worker: {
        status: settings.last_worker_heartbeat_at ? (workerFresh ? 'healthy' : 'warning') : 'unknown',
        label: 'Worker',
        detail: settings.last_worker_heartbeat_at
          ? workerFresh
            ? `Aktif (${settings.last_worker_id || 'worker'})`
            : 'Heartbeat tidak baru'
          : 'Worker belum aktif',
        lastHeartbeatAt: settings.last_worker_heartbeat_at,
      },
      supabaseIntegration: {
        status: connectedIntegrations > 0 ? 'healthy' : integrationsCount > 0 ? 'warning' : 'unknown',
        label: 'Supabase Integration',
        detail: `${connectedIntegrations} / ${integrationsCount} akun terhubung`,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/activity-logs', requireAuth, async (req, res, next) => {
  try {
    const search = String(req.query.search || '').trim();
    const eventType = String(req.query.eventType || '').trim();
    const fromDate = String(req.query.from || '').trim();
    const toDate = String(req.query.to || '').trim();
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(100, Math.max(5, Number(req.query.pageSize || 20)));
    const offset = (page - 1) * pageSize;

    let query = supabaseAdmin
      .from('audit_logs')
      .select('*, projects(project_name, project_ref)', { count: 'exact' })
      .eq('owner_id', req.user.id)
      .order('created_at', { ascending: false });

    if (search) {
      const safeSearch = sanitizePostgrestSearch(search);
      if (safeSearch) query = query.ilike('message', `%${safeSearch}%`);
    }
    if (eventType) query = query.eq('event_type', eventType);
    if (fromDate) query = query.gte('created_at', new Date(fromDate).toISOString());
    if (toDate) {
      const end = new Date(toDate);
      end.setHours(23, 59, 59, 999);
      query = query.lte('created_at', end.toISOString());
    }

    const { data, count, error } = await query.range(offset, offset + pageSize - 1);
    if (error) throw error;
    return res.json({ rows: data || [], total: count || 0 });
  } catch (err) {
    return next(err);
  }
});

const settingsSchema = z.object({
  app_name: z.string().trim().min(2).max(40).optional(),
  language: z.string().trim().max(10).optional(),
  timezone: z.string().trim().max(40).optional(),
  date_format: z.string().trim().max(40).optional(),
  theme_default: z.enum(['light', 'dark', 'system']).optional(),
  default_interval_minutes: z.coerce.number().min(5).max(10080).optional(),
  timeout_ms: z.coerce.number().min(3000).max(60000).optional(),
  max_retries: z.coerce.number().min(0).max(5).optional(),
  concurrency: z.coerce.number().min(1).max(10).optional(),
  warning_threshold_ms: z.coerce.number().min(500).max(30000).optional(),
  alert_cooldown_minutes: z.coerce.number().min(5).max(1440).optional(),
  log_retention_days: z.coerce.number().min(7).max(365).optional(),
  browser_notifications: z.boolean().optional(),
  email_alerts_enabled: z.boolean().optional(),
  alert_email: z.string().trim().email().optional().nullable().or(z.literal('')),
  failure_alerts: z.boolean().optional(),
  recovery_alerts: z.boolean().optional(),
});

router.get('/settings', requireAuth, async (req, res, next) => {
  try {
    const settings = await getUserSettings(req.user.id);
    return res.json({ settings });
  } catch (err) {
    return next(err);
  }
});

router.put(
  '/settings',
  requireAuth,
  requireNonDemo('Pengaturan akun Demo bersifat read-only. Ganti tema tetap bisa dilakukan lewat tombol Light/Dark di header.'),
  validateBody(settingsSchema),
  async (req, res, next) => {
    try {
      const clean = { ...req.validatedBody };
      if (clean.alert_email === '') clean.alert_email = null;
      const settings = await updateUserSettings(req.user.id, clean, {
        isAdmin: req.user.role === 'admin',
      });
      return res.json({ settings });
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
