import { supabaseAdmin, isDbConfigured } from '../config/supabase.js';
import { logger } from '../utils/logger.js';

const LOCK_TTL_MINUTES = 5;

export async function enqueueCheckJob({
  projectId,
  scheduleId = null,
  triggerSource = 'scheduler',
  scheduledFor = new Date().toISOString(),
  maxAttempts = 3,
}) {
  if (!isDbConfigured || !supabaseAdmin) return { created: false, reason: 'db_unconfigured' };

  const idempotencyKey = `${projectId}:${triggerSource}:${scheduledFor.slice(0, 16)}`;

  const { data, error } = await supabaseAdmin
    .from('monitoring_jobs')
    .insert({
      project_id: projectId,
      schedule_id: scheduleId,
      trigger_source: triggerSource,
      status: 'pending',
      attempts: 0,
      max_attempts: maxAttempts,
      idempotency_key: idempotencyKey,
      scheduled_for: scheduledFor,
    })
    .select('*')
    .single();

  if (error) {
    // 23505 = unique violation on idx_jobs_active_project_dedup (deduplicated cleanly)
    if (error.code === '23505') {
      return { created: false, deduplicated: true };
    }
    throw error;
  }

  return { created: true, job: data };
}

export async function recoverStaleLocks() {
  if (!isDbConfigured || !supabaseAdmin) return 0;
  const nowIso = new Date().toISOString();

  const { data: stale } = await supabaseAdmin
    .from('monitoring_jobs')
    .select('id, attempts, max_attempts')
    .eq('status', 'running')
    .lt('lock_expires_at', nowIso);

  if (!stale || stale.length === 0) return 0;

  let recovered = 0;
  for (const job of stale) {
    const nextStatus = job.attempts >= job.max_attempts ? 'failed' : 'pending';
    await supabaseAdmin
      .from('monitoring_jobs')
      .update({
        status: nextStatus,
        locked_by: null,
        locked_at: null,
        lock_expires_at: null,
        error_message: nextStatus === 'failed' ? 'Lock kedaluwarsa melewati batas retry.' : 'Lock kedaluwarsa, dikembalikan ke antrean.',
      })
      .eq('id', job.id);
    recovered += 1;
  }

  logger.warn('Recovered stale job locks', { recovered });
  return recovered;
}

export async function claimNextJobs({ workerId, limit = 3 }) {
  if (!isDbConfigured || !supabaseAdmin) return [];
  const now = new Date();
  const lockExpires = new Date(now.getTime() + LOCK_TTL_MINUTES * 60_000).toISOString();

  const { data: candidates, error } = await supabaseAdmin
    .from('monitoring_jobs')
    .select('*')
    .eq('status', 'pending')
    .lte('scheduled_for', now.toISOString())
    .order('scheduled_for', { ascending: true })
    .limit(limit);

  if (error || !candidates?.length) return [];

  const claimed = [];
  for (const job of candidates) {
    // Optimistic atomic lock: succeeds only if status is still 'pending'
    const { data: locked } = await supabaseAdmin
      .from('monitoring_jobs')
      .update({
        status: 'running',
        attempts: (job.attempts || 0) + 1,
        locked_by: workerId,
        locked_at: now.toISOString(),
        lock_expires_at: lockExpires,
        started_at: job.started_at || now.toISOString(),
      })
      .eq('id', job.id)
      .eq('status', 'pending')
      .select('*')
      .maybeSingle();

    if (locked) claimed.push(locked);
  }
  return claimed;
}

export async function completeJob(jobId) {
  if (!isDbConfigured || !supabaseAdmin) return;
  await supabaseAdmin
    .from('monitoring_jobs')
    .update({
      status: 'completed',
      finished_at: new Date().toISOString(),
      locked_by: null,
      locked_at: null,
      lock_expires_at: null,
      error_message: null,
    })
    .eq('id', jobId);
}

export async function failJob(job, errorMessage) {
  if (!isDbConfigured || !supabaseAdmin) return;
  const canRetry = (job.attempts || 1) < (job.max_attempts || 3);
  await supabaseAdmin
    .from('monitoring_jobs')
    .update({
      status: canRetry ? 'pending' : 'failed',
      finished_at: canRetry ? null : new Date().toISOString(),
      locked_by: null,
      locked_at: null,
      lock_expires_at: null,
      error_message: String(errorMessage || 'Job gagal dijalankan.').slice(0, 500),
      scheduled_for: canRetry
        ? new Date(Date.now() + 30_000 * (job.attempts || 1)).toISOString()
        : job.scheduled_for,
    })
    .eq('id', job.id);
}
