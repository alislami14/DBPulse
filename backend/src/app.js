import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { apiLimiter } from './middleware/rateLimiter.js';
import { errorHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/authRoutes.js';
import projectsRoutes from './routes/projectsRoutes.js';
import integrationsRoutes from './routes/integrationsRoutes.js';
import monitoringRoutes from './routes/monitoringRoutes.js';
import schedulerRoutes from './routes/schedulerRoutes.js';
import notificationsRoutes from './routes/notificationsRoutes.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import dataActivityRoutes from './routes/dataActivityRoutes.js';
import appsRoutes from './routes/appsRoutes.js';
import webhookRoutes from './routes/webhookRoutes.js';
import explorerRoutes from './routes/explorerRoutes.js';
import systemRoutes from './routes/systemRoutes.js';

function noStore(_req, res, next) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  next();
}

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(
    helmet({
      frameguard: { action: 'deny' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      hsts: env.isProd ? { maxAge: 63072000, includeSubDomains: true, preload: true } : false,
      crossOriginResourcePolicy: { policy: 'same-site' },
    })
  );
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (env.corsOrigins.includes(origin)) {
          return callback(null, true);
        }
        if (!env.isProd && env.corsOrigins.includes('*')) {
          return callback(null, true);
        }
        const err = new Error('Origin tidak diizinkan oleh kebijakan CORS DBPulse.');
        err.statusCode = 403;
        return callback(err);
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '256kb' }));
  app.use('/api', apiLimiter);

  app.use('/api/auth', noStore, authRoutes);
  app.use('/api/projects', projectsRoutes);
  app.use('/api/integrations', noStore, integrationsRoutes);
  app.use('/api/monitoring', monitoringRoutes);
  app.use('/api/scheduler', schedulerRoutes);
  app.use('/api/notifications', notificationsRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/data-activity', dataActivityRoutes);
  app.use('/api/apps', appsRoutes);
  app.use('/api/webhooks/config', noStore);
  app.use('/api/webhooks', webhookRoutes);
  app.use('/api/explorer', noStore, explorerRoutes);
  app.use('/api', systemRoutes);

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  app.use(errorHandler);
  return app;
}
