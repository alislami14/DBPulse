import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const parseOrigins = (raw) =>
  String(raw || 'http://localhost:5175')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  corsOrigins: parseOrigins(process.env.CORS_ORIGIN),
  supabaseUrl: (process.env.SUPABASE_URL || '').trim(),
  supabaseAnonKey: (process.env.SUPABASE_ANON_KEY || '').trim(),
  supabaseServiceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  adminEmail: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
  demoEmail: (process.env.DEMO_EMAIL || 'demo@dbpulse.app').trim().toLowerCase(),
  demoPassword: (process.env.DEMO_PASSWORD || 'DBPulseDemo2026!').trim(),
  encryptionKey: (process.env.ENCRYPTION_KEY || '').trim(),
  schedulerSecret: (process.env.SCHEDULER_SECRET || '').trim(),
  cronSecret: (process.env.CRON_SECRET || '').trim(),
  workerConcurrency: Math.min(10, Math.max(1, Number(process.env.WORKER_CONCURRENCY || 3))),
  defaultTimeoutMs: Math.min(60000, Math.max(3000, Number(process.env.DEFAULT_TIMEOUT_MS || 15000))),
};

export const isDbConfigured = Boolean(
  env.supabaseUrl &&
    /^https?:\/\//i.test(env.supabaseUrl) &&
    env.supabaseAnonKey &&
    env.supabaseServiceRoleKey
);

export const isEncryptionConfigured = /^[0-9a-f]{64}$/i.test(env.encryptionKey);
