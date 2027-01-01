-- ============================================================================
-- DBPulse Multi-User & Hybrid Demo Account Migration
-- 1. Expands public.users to support 'admin' and 'user' roles + is_demo flag
-- 2. Adds privilege column protection trigger on public.users
-- 3. Adds is_sandbox flag on public.projects for Demo sandbox projects
-- 4. Creates per-user public.user_settings table with strict RLS
-- ============================================================================

-- 1. Users: allow 'admin' and 'user' roles, default new accounts to 'user'
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE public.users
  ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'user'));
ALTER TABLE public.users ALTER COLUMN role SET DEFAULT 'user';
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;

-- Protect privilege columns from direct client updates via authenticated role
CREATE OR REPLACE FUNCTION public.protect_user_privilege_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_setting('role', true) <> 'service_role' THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.is_active IS DISTINCT FROM OLD.is_active
       OR NEW.is_demo IS DISTINCT FROM OLD.is_demo THEN
      RAISE EXCEPTION 'Privilege columns cannot be modified directly';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_users_protect_privileges ON public.users;
CREATE TRIGGER trg_users_protect_privileges
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.protect_user_privilege_columns();

-- 2. Projects: mark demo sandbox projects so worker/checks never probe dummy refs
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS is_sandbox boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_projects_sandbox
  ON public.projects (is_sandbox, monitoring_enabled);

-- 3. Per-user settings (isolated from global system_settings)
CREATE TABLE IF NOT EXISTS public.user_settings (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  language text NOT NULL DEFAULT 'id',
  timezone text NOT NULL DEFAULT 'Asia/Jakarta',
  date_format text NOT NULL DEFAULT 'DD MMM YYYY HH:mm',
  theme_default text NOT NULL DEFAULT 'system' CHECK (theme_default IN ('light', 'dark', 'system')),
  default_interval_minutes integer NOT NULL DEFAULT 360 CHECK (default_interval_minutes >= 5 AND default_interval_minutes <= 10080),
  timeout_ms integer NOT NULL DEFAULT 15000 CHECK (timeout_ms >= 3000 AND timeout_ms <= 60000),
  max_retries integer NOT NULL DEFAULT 3 CHECK (max_retries >= 0 AND max_retries <= 5),
  warning_threshold_ms integer NOT NULL DEFAULT 2500 CHECK (warning_threshold_ms >= 500 AND warning_threshold_ms <= 30000),
  alert_cooldown_minutes integer NOT NULL DEFAULT 30 CHECK (alert_cooldown_minutes >= 5 AND alert_cooldown_minutes <= 1440),
  log_retention_days integer NOT NULL DEFAULT 90 CHECK (log_retention_days >= 7 AND log_retention_days <= 365),
  browser_notifications boolean NOT NULL DEFAULT false,
  email_alerts_enabled boolean NOT NULL DEFAULT false,
  alert_email text,
  failure_alerts boolean NOT NULL DEFAULT true,
  recovery_alerts boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_user_settings_updated_at ON public.user_settings;
CREATE TRIGGER trg_user_settings_updated_at
  BEFORE UPDATE ON public.user_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_settings FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.user_settings TO authenticated;

DROP POLICY IF EXISTS user_settings_owner_all ON public.user_settings;
CREATE POLICY user_settings_owner_all ON public.user_settings
  FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

-- 4. Seed user_settings for existing users
INSERT INTO public.user_settings (user_id)
SELECT id FROM public.users
ON CONFLICT (user_id) DO NOTHING;
