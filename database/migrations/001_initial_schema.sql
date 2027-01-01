-- ============================================================================
-- DBPulse Initial Database Schema (Supabase PostgreSQL)
-- Centralized Supabase Database Monitoring & Keep-Alive Platform
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. USERS (Single Administrator Profile mapped to auth.users)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.users (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  full_name text NOT NULL DEFAULT 'Administrator',
  role text NOT NULL DEFAULT 'admin' CHECK (role = 'admin'),
  is_active boolean NOT NULL DEFAULT true,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 2. INTEGRATIONS (Supabase Management API Account via AES-256-GCM PAT)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'supabase' CHECK (provider IN ('supabase')),
  account_label text NOT NULL,
  encrypted_pat text NOT NULL,
  pat_masked text NOT NULL,
  status text NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'disconnected', 'invalid', 'error')),
  auto_sync_enabled boolean NOT NULL DEFAULT true,
  sync_interval_hours integer NOT NULL DEFAULT 24 CHECK (sync_interval_hours >= 1 AND sync_interval_hours <= 168),
  last_sync_at timestamptz,
  next_sync_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_integrations_owner_id ON public.integrations (owner_id);
CREATE INDEX IF NOT EXISTS idx_integrations_next_sync ON public.integrations (auto_sync_enabled, next_sync_at);

-- ----------------------------------------------------------------------------
-- 3. PROJECTS (Monitored Supabase Projects - deleting here NEVER deletes target)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  integration_id uuid REFERENCES public.integrations(id) ON DELETE SET NULL,
  project_name text NOT NULL,
  project_ref text NOT NULL,
  project_url text NOT NULL,
  environment text NOT NULL DEFAULT 'production' CHECK (environment IN ('production', 'staging', 'development')),
  group_name text NOT NULL DEFAULT 'Umum',
  connection_method text NOT NULL DEFAULT 'manual' CHECK (connection_method IN ('manual', 'supabase_import')),
  check_mode text NOT NULL DEFAULT 'rest_rpc' CHECK (check_mode IN ('rest_rpc', 'postgres')),
  monitoring_enabled boolean NOT NULL DEFAULT true,
  current_health_status text NOT NULL DEFAULT 'unknown' CHECK (
    current_health_status IN ('healthy', 'warning', 'unreachable', 'unknown', 'paused', 'disabled')
  ),
  remote_status text,
  last_response_time_ms integer,
  last_http_status integer,
  last_error_message text,
  last_checked_at timestamptz,
  last_successful_check_at timestamptz,
  next_check_at timestamptz,
  interval_minutes integer NOT NULL DEFAULT 360 CHECK (interval_minutes >= 5 AND interval_minutes <= 10080),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT projects_unique_owner_ref UNIQUE (owner_id, project_ref)
);

CREATE INDEX IF NOT EXISTS idx_projects_owner_id ON public.projects (owner_id);
CREATE INDEX IF NOT EXISTS idx_projects_integration_id ON public.projects (integration_id);
CREATE INDEX IF NOT EXISTS idx_projects_health ON public.projects (current_health_status);
CREATE INDEX IF NOT EXISTS idx_projects_next_check ON public.projects (monitoring_enabled, next_check_at);

-- ----------------------------------------------------------------------------
-- 4. PROJECT CREDENTIALS (AES-256-GCM Encrypted Secrets - backend only)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.project_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL UNIQUE REFERENCES public.projects(id) ON DELETE CASCADE,
  encrypted_api_key text,
  api_key_masked text,
  encrypted_db_url text,
  db_url_masked text,
  rpc_endpoint text DEFAULT 'dbpulse_ping',
  rest_table_probe text,
  credential_status text NOT NULL DEFAULT 'missing' CHECK (credential_status IN ('valid', 'invalid', 'missing')),
  last_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 5. MONITORING SCHEDULES (Global / Group / Project Schedules)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.monitoring_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  scope text NOT NULL CHECK (scope IN ('global', 'group', 'project')),
  project_id uuid REFERENCES public.projects(id) ON DELETE CASCADE,
  group_name text,
  interval_minutes integer NOT NULL DEFAULT 360 CHECK (interval_minutes >= 5 AND interval_minutes <= 10080),
  is_paused boolean NOT NULL DEFAULT false,
  last_run_at timestamptz,
  next_run_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_schedules_owner ON public.monitoring_schedules (owner_id);
CREATE INDEX IF NOT EXISTS idx_schedules_project ON public.monitoring_schedules (project_id);

-- ----------------------------------------------------------------------------
-- 6. MONITORING JOBS (Queue with locking, deduplication, retry)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.monitoring_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  schedule_id uuid REFERENCES public.monitoring_schedules(id) ON DELETE SET NULL,
  trigger_source text NOT NULL DEFAULT 'scheduler' CHECK (trigger_source IN ('manual', 'scheduler', 'bulk', 'api')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed', 'cancelled')),
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 3,
  idempotency_key text,
  scheduled_for timestamptz NOT NULL DEFAULT now(),
  locked_by text,
  locked_at timestamptz,
  lock_expires_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Deduplication: at most one active (pending or running) job per project
CREATE UNIQUE INDEX IF NOT EXISTS idx_jobs_active_project_dedup
  ON public.monitoring_jobs (project_id)
  WHERE status IN ('pending', 'running');

CREATE INDEX IF NOT EXISTS idx_jobs_status_scheduled ON public.monitoring_jobs (status, scheduled_for ASC);
CREATE INDEX IF NOT EXISTS idx_jobs_schedule_id ON public.monitoring_jobs (schedule_id);

-- ----------------------------------------------------------------------------
-- 7. MONITORING LOGS (Per-check telemetry)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.monitoring_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  job_id uuid REFERENCES public.monitoring_jobs(id) ON DELETE SET NULL,
  trigger_source text NOT NULL DEFAULT 'scheduler' CHECK (trigger_source IN ('manual', 'scheduler', 'bulk', 'api')),
  check_mode text NOT NULL DEFAULT 'rest_rpc',
  health_status text NOT NULL CHECK (health_status IN ('healthy', 'warning', 'unreachable', 'unknown', 'paused', 'disabled')),
  response_time_ms integer,
  http_status integer,
  attempts integer NOT NULL DEFAULT 1,
  error_message text,
  checked_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_monitoring_logs_project_time ON public.monitoring_logs (project_id, checked_at DESC);
CREATE INDEX IF NOT EXISTS idx_monitoring_logs_job_id ON public.monitoring_logs (job_id);
CREATE INDEX IF NOT EXISTS idx_monitoring_logs_checked_at ON public.monitoring_logs (checked_at DESC);

-- ----------------------------------------------------------------------------
-- 8. NOTIFICATIONS (Deduplicated with cooldown window)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  project_id uuid REFERENCES public.projects(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (
    type IN (
      'check_failed',
      'check_recovered',
      'high_latency',
      'credential_invalid',
      'integration_disconnected',
      'sync_failed',
      'scheduler_issue',
      'worker_issue'
    )
  ),
  severity text NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'danger', 'success')),
  dedup_key text,
  title text NOT NULL,
  message text NOT NULL,
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_owner_read ON public.notifications (owner_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_project_id ON public.notifications (project_id);
CREATE INDEX IF NOT EXISTS idx_notifications_dedup_time ON public.notifications (dedup_key, created_at DESC);

-- ----------------------------------------------------------------------------
-- 9. AUDIT LOGS (All 14 operational events - ZERO secrets allowed)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (
    event_type IN (
      'project_created',
      'project_updated',
      'project_deleted',
      'monitoring_started',
      'monitoring_stopped',
      'manual_check',
      'automatic_check',
      'check_failed',
      'check_recovered',
      'sync_started',
      'sync_completed',
      'sync_failed',
      'credential_updated',
      'scheduler_updated'
    )
  ),
  status text NOT NULL DEFAULT 'success' CHECK (status IN ('success', 'warning', 'failed')),
  message text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_owner_time ON public.audit_logs (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_project_id ON public.audit_logs (project_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_event_type ON public.audit_logs (event_type);

-- ----------------------------------------------------------------------------
-- 10. SYSTEM SETTINGS (Singleton configuration + runtime heartbeats)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.system_settings (
  id text PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  app_name text NOT NULL DEFAULT 'DBPulse',
  language text NOT NULL DEFAULT 'id',
  timezone text NOT NULL DEFAULT 'Asia/Jakarta',
  date_format text NOT NULL DEFAULT 'DD MMM YYYY HH:mm',
  theme_default text NOT NULL DEFAULT 'system' CHECK (theme_default IN ('light', 'dark', 'system')),
  default_interval_minutes integer NOT NULL DEFAULT 360 CHECK (default_interval_minutes >= 5 AND default_interval_minutes <= 10080),
  timeout_ms integer NOT NULL DEFAULT 15000 CHECK (timeout_ms >= 3000 AND timeout_ms <= 60000),
  max_retries integer NOT NULL DEFAULT 3 CHECK (max_retries >= 0 AND max_retries <= 5),
  concurrency integer NOT NULL DEFAULT 3 CHECK (concurrency >= 1 AND concurrency <= 10),
  warning_threshold_ms integer NOT NULL DEFAULT 2500 CHECK (warning_threshold_ms >= 500 AND warning_threshold_ms <= 30000),
  alert_cooldown_minutes integer NOT NULL DEFAULT 30 CHECK (alert_cooldown_minutes >= 5 AND alert_cooldown_minutes <= 1440),
  log_retention_days integer NOT NULL DEFAULT 90 CHECK (log_retention_days >= 7 AND log_retention_days <= 365),
  browser_notifications boolean NOT NULL DEFAULT false,
  email_alerts_enabled boolean NOT NULL DEFAULT false,
  alert_email text,
  failure_alerts boolean NOT NULL DEFAULT true,
  recovery_alerts boolean NOT NULL DEFAULT true,
  last_scheduler_run_at timestamptz,
  last_worker_heartbeat_at timestamptz,
  last_worker_id text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 11. SYNC LOGS (Supabase Management API sync history)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sync_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  integration_id uuid NOT NULL REFERENCES public.integrations(id) ON DELETE CASCADE,
  trigger_source text NOT NULL DEFAULT 'manual' CHECK (trigger_source IN ('manual', 'automatic')),
  status text NOT NULL CHECK (status IN ('running', 'success', 'failed')),
  remote_count integer NOT NULL DEFAULT 0,
  imported_count integer NOT NULL DEFAULT 0,
  updated_count integer NOT NULL DEFAULT 0,
  error_message text,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_sync_logs_integration_time ON public.sync_logs (integration_id, started_at DESC);

-- ============================================================================
-- TRIGGERS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_users_updated_at ON public.users;
CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_integrations_updated_at ON public.integrations;
CREATE TRIGGER trg_integrations_updated_at BEFORE UPDATE ON public.integrations FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_projects_updated_at ON public.projects;
CREATE TRIGGER trg_projects_updated_at BEFORE UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_project_credentials_updated_at ON public.project_credentials;
CREATE TRIGGER trg_project_credentials_updated_at BEFORE UPDATE ON public.project_credentials FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_monitoring_schedules_updated_at ON public.monitoring_schedules;
CREATE TRIGGER trg_monitoring_schedules_updated_at BEFORE UPDATE ON public.monitoring_schedules FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_monitoring_jobs_updated_at ON public.monitoring_jobs;
CREATE TRIGGER trg_monitoring_jobs_updated_at BEFORE UPDATE ON public.monitoring_jobs FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_system_settings_updated_at ON public.system_settings;
CREATE TRIGGER trg_system_settings_updated_at BEFORE UPDATE ON public.system_settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) ON ALL 11 TABLES
-- Backend uses service_role key; clients never query secret tables directly.
-- ============================================================================

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monitoring_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monitoring_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monitoring_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_logs ENABLE ROW LEVEL SECURITY;

-- Deny all direct anon access
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;

-- Strict owner policies for authenticated (backend service_role bypasses RLS safely)
DROP POLICY IF EXISTS users_owner_select ON public.users;
CREATE POLICY users_owner_select ON public.users FOR SELECT TO authenticated USING ((select auth.uid()) = id);
DROP POLICY IF EXISTS users_owner_update ON public.users;
CREATE POLICY users_owner_update ON public.users FOR UPDATE TO authenticated USING ((select auth.uid()) = id) WITH CHECK ((select auth.uid()) = id);

-- Credentials & Integrations PATs are strictly backend-only (no client SELECT/WRITE)
DROP POLICY IF EXISTS integrations_deny_client ON public.integrations;
CREATE POLICY integrations_deny_client ON public.integrations FOR ALL TO authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS project_credentials_deny_client ON public.project_credentials;
CREATE POLICY project_credentials_deny_client ON public.project_credentials FOR ALL TO authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS projects_owner_all ON public.projects;
CREATE POLICY projects_owner_all ON public.projects FOR ALL TO authenticated USING ((select auth.uid()) = owner_id) WITH CHECK ((select auth.uid()) = owner_id);

DROP POLICY IF EXISTS schedules_owner_all ON public.monitoring_schedules;
CREATE POLICY schedules_owner_all ON public.monitoring_schedules FOR ALL TO authenticated USING ((select auth.uid()) = owner_id) WITH CHECK ((select auth.uid()) = owner_id);

DROP POLICY IF EXISTS jobs_owner_select ON public.monitoring_jobs;
CREATE POLICY jobs_owner_select ON public.monitoring_jobs FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.owner_id = (select auth.uid()))
);

DROP POLICY IF EXISTS logs_owner_select ON public.monitoring_logs;
CREATE POLICY logs_owner_select ON public.monitoring_logs FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.owner_id = (select auth.uid()))
);

DROP POLICY IF EXISTS notifications_owner_all ON public.notifications;
CREATE POLICY notifications_owner_all ON public.notifications FOR ALL TO authenticated USING ((select auth.uid()) = owner_id) WITH CHECK ((select auth.uid()) = owner_id);

DROP POLICY IF EXISTS audit_logs_owner_select ON public.audit_logs;
CREATE POLICY audit_logs_owner_select ON public.audit_logs FOR SELECT TO authenticated USING ((select auth.uid()) = owner_id);

DROP POLICY IF EXISTS system_settings_admin_select ON public.system_settings;
CREATE POLICY system_settings_admin_select ON public.system_settings FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.users u WHERE u.id = (select auth.uid()) AND u.role = 'admin' AND u.is_active = true)
);

DROP POLICY IF EXISTS sync_logs_owner_select ON public.sync_logs;
CREATE POLICY sync_logs_owner_select ON public.sync_logs FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.integrations i WHERE i.id = integration_id AND i.owner_id = (select auth.uid()))
);

-- Seed default singleton settings row
INSERT INTO public.system_settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;
