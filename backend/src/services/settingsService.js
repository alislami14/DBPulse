import { supabaseAdmin, isDbConfigured } from '../config/supabase.js';
import { logger } from '../utils/logger.js';

const DEFAULT_SYSTEM_SETTINGS = {
  id: 'default',
  app_name: 'DBPulse',
  language: 'id',
  timezone: 'Asia/Jakarta',
  date_format: 'DD MMM YYYY HH:mm',
  theme_default: 'system',
  default_interval_minutes: 360,
  timeout_ms: 15000,
  max_retries: 3,
  concurrency: 3,
  warning_threshold_ms: 2500,
  alert_cooldown_minutes: 30,
  log_retention_days: 90,
  browser_notifications: false,
  email_alerts_enabled: false,
  alert_email: null,
  failure_alerts: true,
  recovery_alerts: true,
  last_scheduler_run_at: null,
  last_worker_heartbeat_at: null,
  last_worker_id: null,
};

const USER_SETTING_KEYS = [
  'language',
  'timezone',
  'date_format',
  'theme_default',
  'default_interval_minutes',
  'timeout_ms',
  'max_retries',
  'warning_threshold_ms',
  'alert_cooldown_minutes',
  'log_retention_days',
  'browser_notifications',
  'email_alerts_enabled',
  'alert_email',
  'failure_alerts',
  'recovery_alerts',
];

const GLOBAL_SETTING_KEYS = ['app_name', 'concurrency'];

export async function getSystemSettings() {
  if (!isDbConfigured || !supabaseAdmin) {
    return { ...DEFAULT_SYSTEM_SETTINGS };
  }

  const { data, error } = await supabaseAdmin
    .from('system_settings')
    .select('*')
    .eq('id', 'default')
    .maybeSingle();

  if (error) throw error;
  if (!data) {
    const { data: inserted, error: insErr } = await supabaseAdmin
      .from('system_settings')
      .insert({ id: 'default' })
      .select('*')
      .single();
    if (insErr) throw insErr;
    return inserted;
  }
  return data;
}

export async function updateSystemSettings(updates) {
  if (!isDbConfigured || !supabaseAdmin) {
    throw new Error('Database DBPulse belum dikonfigurasi.');
  }
  const { data, error } = await supabaseAdmin
    .from('system_settings')
    .upsert({ id: 'default', ...updates }, { onConflict: 'id' })
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function getUserSettings(userId) {
  const system = await getSystemSettings();
  if (!isDbConfigured || !supabaseAdmin || !userId) {
    return { ...system };
  }

  const { data, error } = await supabaseAdmin
    .from('user_settings')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw error;

  let userRow = data;
  if (!userRow) {
    const { data: inserted, error: insErr } = await supabaseAdmin
      .from('user_settings')
      .upsert({ user_id: userId }, { onConflict: 'user_id' })
      .select('*')
      .single();
    if (insErr) throw insErr;
    userRow = inserted;
  }

  return {
    ...system,
    ...userRow,
    app_name: system.app_name,
    concurrency: system.concurrency,
    last_scheduler_run_at: system.last_scheduler_run_at,
    last_worker_heartbeat_at: system.last_worker_heartbeat_at,
    last_worker_id: system.last_worker_id,
  };
}

export async function updateUserSettings(userId, updates = {}, { isAdmin = false } = {}) {
  if (!isDbConfigured || !supabaseAdmin) {
    throw new Error('Database DBPulse belum dikonfigurasi.');
  }

  const userPatch = {};
  const globalPatch = {};

  for (const [k, v] of Object.entries(updates)) {
    if (v === undefined) continue;
    if (USER_SETTING_KEYS.includes(k)) {
      userPatch[k] = v;
    } else if (GLOBAL_SETTING_KEYS.includes(k) && isAdmin) {
      globalPatch[k] = v;
    }
  }

  if (Object.keys(userPatch).length > 0) {
    const { error } = await supabaseAdmin
      .from('user_settings')
      .upsert({ user_id: userId, ...userPatch }, { onConflict: 'user_id' });
    if (error) throw error;
  }

  if (Object.keys(globalPatch).length > 0 && isAdmin) {
    await updateSystemSettings(globalPatch);
  }

  return getUserSettings(userId);
}

export async function recordWorkerHeartbeat(workerId) {
  if (!isDbConfigured || !supabaseAdmin) return;
  try {
    await supabaseAdmin
      .from('system_settings')
      .update({
        last_worker_heartbeat_at: new Date().toISOString(),
        last_worker_id: workerId,
      })
      .eq('id', 'default');
  } catch (err) {
    logger.warn('Failed to update worker heartbeat', { error: err?.message });
  }
}

export async function recordSchedulerRun() {
  if (!isDbConfigured || !supabaseAdmin) return;
  try {
    await supabaseAdmin
      .from('system_settings')
      .update({ last_scheduler_run_at: new Date().toISOString() })
      .eq('id', 'default');
  } catch (err) {
    logger.warn('Failed to update scheduler run timestamp', { error: err?.message });
  }
}
