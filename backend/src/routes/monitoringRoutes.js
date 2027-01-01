import { Router } from 'express';
import { requireAuth, requireNonDemo } from '../middleware/authMiddleware.js';
import { probeLimiter } from '../middleware/rateLimiter.js';
import { supabaseAdmin } from '../config/supabase.js';
import { runAndPersistProjectCheck } from '../services/checkRunnerService.js';
import { recordAuditLog } from '../services/auditService.js';

const router = Router();
router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const { data: projects, error } = await supabaseAdmin
      .from('projects')
      .select('id, project_name, project_ref, project_url, environment, group_name, check_mode, monitoring_enabled, is_sandbox, current_health_status, last_response_time_ms, last_http_status, last_error_message, last_checked_at, last_successful_check_at, next_check_at, interval_minutes')
      .eq('owner_id', req.user.id)
      .order('project_name', { ascending: true });
    if (error) throw error;
    return res.json({ projects: projects || [] });
  } catch (err) {
    return next(err);
  }
});

router.get('/logs', async (req, res, next) => {
  try {
    const projectId = String(req.query.projectId || '');
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(100, Math.max(5, Number(req.query.pageSize || 25)));
    const from = (page - 1) * pageSize;

    let query = supabaseAdmin
      .from('monitoring_logs')
      .select('*, projects!inner(project_name, project_ref, owner_id)', { count: 'exact' })
      .eq('projects.owner_id', req.user.id)
      .order('checked_at', { ascending: false });

    if (projectId) query = query.eq('project_id', projectId);

    const { data, count, error } = await query.range(from, from + pageSize - 1);
    if (error) throw error;
    return res.json({ rows: data || [], total: count || 0 });
  } catch (err) {
    return next(err);
  }
});

router.get('/status', async (req, res, next) => {
  try {
    const { data: projects, error } = await supabaseAdmin
      .from('projects')
      .select('current_health_status, monitoring_enabled')
      .eq('owner_id', req.user.id);
    if (error) throw error;

    const list = projects || [];
    return res.json({
      total: list.length,
      enabled: list.filter((p) => p.monitoring_enabled).length,
      healthy: list.filter((p) => p.current_health_status === 'healthy').length,
      warning: list.filter((p) => p.current_health_status === 'warning').length,
      unreachable: list.filter((p) => p.current_health_status === 'unreachable').length,
      paused: list.filter((p) => p.current_health_status === 'paused').length,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/run', probeLimiter, async (req, res, next) => {
  try {
    const { data: projects } = await supabaseAdmin
      .from('projects')
      .select('id, is_sandbox')
      .eq('owner_id', req.user.id)
      .eq('monitoring_enabled', true);

    const all = projects || [];
    const realProjects = all.filter((p) => !p.is_sandbox);
    const skippedSandbox = all.length - realProjects.length;

    const results = [];
    for (const p of realProjects) {
      const outcome = await runAndPersistProjectCheck({ projectId: p.id, ownerId: req.user.id, triggerSource: 'manual' });
      results.push({ id: p.id, status: outcome.result.healthStatus, responseTimeMs: outcome.result.responseTimeMs });
    }

    const message = req.user.is_demo && realProjects.length === 0
      ? 'Proyek di akun Demo menggunakan data sandbox. Gunakan Cek Uptime di Daftar Aplikasi atau daftar akun pribadi untuk memantau database Supabase Anda.'
      : undefined;

    return res.json({ ok: true, checked: results.length, skippedSandbox, results, message });
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/pause',
  requireNonDemo('Menjeda monitoring dinonaktifkan di akun Demo.'),
  async (req, res, next) => {
    try {
      const { projectId } = req.body || {};
      let query = supabaseAdmin
        .from('projects')
        .update({ monitoring_enabled: false, current_health_status: 'disabled', next_check_at: null })
        .eq('owner_id', req.user.id);
      if (projectId) query = query.eq('id', projectId);
      await query;

      await recordAuditLog({
        ownerId: req.user.id,
        projectId: projectId || null,
        eventType: 'monitoring_stopped',
        status: 'success',
        message: projectId ? 'Monitoring proyek dijeda.' : 'Monitoring seluruh proyek dijeda.',
      });
      return res.json({ ok: true });
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  '/resume',
  requireNonDemo('Melanjutkan monitoring dinonaktifkan di akun Demo.'),
  async (req, res, next) => {
    try {
      const { projectId } = req.body || {};
      let query = supabaseAdmin
        .from('projects')
        .update({ monitoring_enabled: true, current_health_status: 'unknown', next_check_at: new Date().toISOString() })
        .eq('owner_id', req.user.id);
      if (projectId) query = query.eq('id', projectId);
      await query;

      await recordAuditLog({
        ownerId: req.user.id,
        projectId: projectId || null,
        eventType: 'monitoring_started',
        status: 'success',
        message: projectId ? 'Monitoring proyek dilanjutkan.' : 'Monitoring seluruh proyek dilanjutkan.',
      });
      return res.json({ ok: true });
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
