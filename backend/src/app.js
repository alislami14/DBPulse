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

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (env.corsOrigins.includes(origin) || env.corsOrigins.includes('*')) {
          return callback(null, true);
        }
        return callback(new Error('Origin tidak diizinkan oleh kebijakan CORS DBPulse.'));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '2mb' }));
  app.use('/api', apiLimiter);

  app.use('/api/auth', authRoutes);
  app.use('/api/projects', projectsRoutes);
  app.use('/api/integrations', integrationsRoutes);
  app.use('/api/monitoring', monitoringRoutes);
  app.use('/api/scheduler', schedulerRoutes);
  app.use('/api/notifications', notificationsRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/data-activity', dataActivityRoutes);
  app.use('/api/apps', appsRoutes);
  app.use('/api/webhooks', webhookRoutes);
  app.use('/api/explorer', explorerRoutes);
  app.use('/api', systemRoutes);

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  app.use(errorHandler);
  return app;
}
