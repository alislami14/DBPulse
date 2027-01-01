import { Router } from 'express';
import { requireAuth } from '../middleware/authMiddleware.js';
import { getAnalyticsOverview } from '../services/analyticsService.js';

const router = Router();
router.use(requireAuth);

function parseParams(req) {
  return {
    range: String(req.query.range || '7d'),
    from: String(req.query.from || ''),
    to: String(req.query.to || ''),
    projectId: String(req.query.projectId || ''),
  };
}

router.get('/overview', async (req, res, next) => {
  try {
    const data = await getAnalyticsOverview(req.user.id, parseParams(req));
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

router.get('/response-time', async (req, res, next) => {
  try {
    const data = await getAnalyticsOverview(req.user.id, parseParams(req));
    return res.json({
      series: data.responseSeries,
      avgResponseMs: data.stats.avgResponseMs,
      fastestResponseMs: data.stats.fastestResponseMs,
      slowestResponseMs: data.stats.slowestResponseMs,
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/success-rate', async (req, res, next) => {
  try {
    const data = await getAnalyticsOverview(req.user.id, parseParams(req));
    return res.json({
      successRate: data.stats.successRate,
      failureRate: data.stats.failureRate,
      totalChecks: data.stats.totalChecks,
      series: data.activitySeries,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
