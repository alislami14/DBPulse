import { Router } from 'express';
import { requireAuth, requireNonDemo } from '../middleware/authMiddleware.js';
import { webhookLimiter } from '../middleware/rateLimiter.js';
import {
  getWebhookConfig,
  generateWebhookSecret,
  ingestProjectWebhook,
  sendTestWebhookEvent,
  listWebhookEvents,
} from '../services/webhookService.js';

const router = Router();

// Public verified ingest endpoint for Supabase Database Webhooks
router.post('/ingest/:projectRef', webhookLimiter, async (req, res, next) => {
  try {
    const providedSecret = String(req.headers['x-dbpulse-webhook-secret'] || '').trim();
    const event = await ingestProjectWebhook({
      projectRef: req.params.projectRef,
      providedSecret,
      payload: req.body,
      source: 'supabase_webhook',
    });
    return res.status(201).json({ ok: true, id: event.id });
  } catch (err) {
    return next(err);
  }
});

// Authenticated routes below
router.use(requireAuth);

router.get('/events', async (req, res, next) => {
  try {
    const data = await listWebhookEvents(req.user.id, {
      projectId: String(req.query.projectId || ''),
      eventType: String(req.query.eventType || '').toUpperCase(),
      page: Number(req.query.page || 1),
      pageSize: Math.min(100, Math.max(5, Number(req.query.pageSize || 20))),
    });
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

router.get('/config/:projectId', async (req, res, next) => {
  try {
    const config = await getWebhookConfig(req.user.id, req.params.projectId);
    return res.json(config);
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/config/:projectId/secret',
  requireNonDemo('Membuat atau merotasi webhook secret dinonaktifkan pada akun Demo.'),
  async (req, res, next) => {
  try {
    const result = await generateWebhookSecret(req.user.id, req.params.projectId);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

router.post('/config/:projectId/test', async (req, res, next) => {
  try {
    const event = await sendTestWebhookEvent(req.user.id, req.params.projectId);
    return res.status(201).json({ ok: true, event });
  } catch (err) {
    return next(err);
  }
});

export default router;
