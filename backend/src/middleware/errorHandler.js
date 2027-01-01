import { logger } from '../utils/logger.js';

export function errorHandler(err, _req, res, _next) {
  let status = Number(err?.statusCode || err?.status || 500);
  if (err?.message && /CORS/i.test(err.message)) {
    status = 403;
  }

  const message =
    status >= 500
      ? 'Terjadi kesalahan internal pada server.'
      : err?.message || 'Terjadi kesalahan pada server.';

  logger.error('API request error', {
    status,
    error: err?.message,
  });

  if (res.headersSent) return;
  res.status(status).json({ error: message });
}
