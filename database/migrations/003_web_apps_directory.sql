-- ============================================================================
-- DBPulse Web Apps Directory & Launcher (My Apps)
-- Allows the administrator to catalog web apps with icons auto-fetched from
-- each app URL and optionally link them to monitored Supabase projects.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.web_apps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  app_name text NOT NULL,
  app_url text NOT NULL,
  icon_url text,
  description text,
  category text NOT NULL DEFAULT 'Umum',
  is_pinned boolean NOT NULL DEFAULT false,
  last_icon_fetched_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, app_url)
);

CREATE INDEX IF NOT EXISTS idx_web_apps_owner_pinned
  ON public.web_apps (owner_id, is_pinned DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_web_apps_project_id
  ON public.web_apps (project_id);

DROP TRIGGER IF EXISTS trg_web_apps_updated_at ON public.web_apps;
CREATE TRIGGER trg_web_apps_updated_at
  BEFORE UPDATE ON public.web_apps
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.web_apps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.web_apps FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.web_apps TO authenticated;

DROP POLICY IF EXISTS web_apps_owner_all ON public.web_apps;
CREATE POLICY web_apps_owner_all ON public.web_apps
  FOR ALL TO authenticated
  USING ((select auth.uid()) = owner_id)
  WITH CHECK ((select auth.uid()) = owner_id);
