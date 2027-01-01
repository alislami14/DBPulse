-- ============================================================================
-- DBPulse Extended Suite:
-- 1. Website Uptime Check on public.web_apps
-- 2. Real-Time Webhook Events & encrypted per-project webhook secret
-- 3. Opt-in Admin Read-Only Table Explorer encrypted key
-- ============================================================================

-- 1. Website Uptime columns on public.web_apps
ALTER TABLE public.web_apps
  ADD COLUMN IF NOT EXISTS uptime_status text NOT NULL DEFAULT 'unknown'
    CHECK (uptime_status IN ('online', 'degraded', 'down', 'unknown')),
  ADD COLUMN IF NOT EXISTS last_http_status integer,
  ADD COLUMN IF NOT EXISTS last_response_time_ms integer,
  ADD COLUMN IF NOT EXISTS last_uptime_error text,
  ADD COLUMN IF NOT EXISTS last_checked_at timestamptz;

-- 2. Encrypted Webhook Secret & opt-in Admin Table Explorer Key on public.project_credentials
ALTER TABLE public.project_credentials
  ADD COLUMN IF NOT EXISTS encrypted_webhook_secret text,
  ADD COLUMN IF NOT EXISTS webhook_secret_masked text,
  ADD COLUMN IF NOT EXISTS encrypted_explorer_key text,
  ADD COLUMN IF NOT EXISTS explorer_key_masked text;

-- 3. Real-Time Webhook Events table (sanitized summaries only)
CREATE TABLE IF NOT EXISTS public.webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('INSERT', 'UPDATE', 'DELETE', 'CUSTOM')),
  schema_name text NOT NULL DEFAULT 'public',
  table_name text NOT NULL,
  record_id text,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  source text NOT NULL DEFAULT 'supabase_webhook',
  received_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_owner_time
  ON public.webhook_events (owner_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_webhook_events_project_time
  ON public.webhook_events (project_id, received_at DESC);

ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.webhook_events FROM anon;
GRANT SELECT ON public.webhook_events TO authenticated;

DROP POLICY IF EXISTS webhook_events_owner_select ON public.webhook_events;
CREATE POLICY webhook_events_owner_select ON public.webhook_events
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = owner_id);

-- 4. Allow webhook_received in audit_logs & notifications
ALTER TABLE public.audit_logs DROP CONSTRAINT IF EXISTS audit_logs_event_type_check;
ALTER TABLE public.audit_logs ADD CONSTRAINT audit_logs_event_type_check CHECK (
  event_type IN (
    'project_created', 'project_updated', 'project_deleted',
    'monitoring_started', 'monitoring_stopped',
    'manual_check', 'automatic_check', 'check_failed', 'check_recovered',
    'sync_started', 'sync_completed', 'sync_failed',
    'credential_updated', 'scheduler_updated', 'data_activity_detected',
    'webhook_received'
  )
);

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (
  type IN (
    'check_failed', 'check_recovered', 'high_latency', 'credential_invalid',
    'integration_disconnected', 'sync_failed', 'scheduler_issue', 'worker_issue',
    'data_activity_detected', 'webhook_received'
  )
);
