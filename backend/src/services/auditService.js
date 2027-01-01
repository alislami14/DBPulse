import { supabaseAdmin, isDbConfigured } from '../config/supabase.js';
import { sanitizeForLog } from '../utils/crypto.js';
import { logger } from '../utils/logger.js';

export async function recordAuditLog({
  ownerId = null,
  projectId = null,
  eventType,
  status = 'success',
  message,
  metadata = {},
}) {
  if (!isDbConfigured || !supabaseAdmin) return null;
  try {
    const { data, error } = await supabaseAdmin
      .from('audit_logs')
      .insert({
        owner_id: ownerId,
        project_id: projectId,
        event_type: eventType,
        status,
        message: String(message || '').slice(0, 500),
        metadata: sanitizeForLog(metadata),
      })
      .select('id')
      .single();

    if (error) {
      logger.warn('Failed to write audit_log', { eventType, error: error.message });
      return null;
    }
    return data;
  } catch (err) {
    logger.warn('Exception writing audit_log', { eventType, error: err?.message });
    return null;
  }
}
