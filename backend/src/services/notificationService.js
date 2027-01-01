import { supabaseAdmin, isDbConfigured } from '../config/supabase.js';
import { getUserSettings } from './settingsService.js';
import { logger } from '../utils/logger.js';

/**
 * Inserts notification with deduplication and cooldown window so repeated failures
 * do not flood the administrator.
 */
export async function createNotification({
  ownerId,
  projectId = null,
  type,
  severity = 'info',
  title,
  message,
  dedupKey = null,
  cooldownMinutes = null,
}) {
  if (!isDbConfigured || !supabaseAdmin || !ownerId) return null;

  try {
    const settings = await getUserSettings(ownerId);
    if (type === 'check_failed' && !settings.failure_alerts) return null;
    if (type === 'check_recovered' && !settings.recovery_alerts) return null;

    const effectiveKey = dedupKey || `${type}:${projectId || 'global'}`;
    const cooldown = Number(cooldownMinutes ?? settings.alert_cooldown_minutes ?? 30);
    const sinceIso = new Date(Date.now() - cooldown * 60_000).toISOString();

    const { data: recent } = await supabaseAdmin
      .from('notifications')
      .select('id')
      .eq('owner_id', ownerId)
      .eq('dedup_key', effectiveKey)
      .gte('created_at', sinceIso)
      .limit(1);

    if (recent && recent.length > 0) {
      return { deduplicated: true, skipped: true };
    }

    const { data, error } = await supabaseAdmin
      .from('notifications')
      .insert({
        owner_id: ownerId,
        project_id: projectId,
        type,
        severity,
        dedup_key: effectiveKey,
        title: String(title).slice(0, 140),
        message: String(message).slice(0, 500),
      })
      .select('*')
      .single();

    if (error) {
      logger.warn('Failed to create notification', { type, error: error.message });
      return null;
    }
    return data;
  } catch (err) {
    logger.warn('Exception creating notification', { type, error: err?.message });
    return null;
  }
}
