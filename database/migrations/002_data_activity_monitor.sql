-- ============================================================================
-- DBPulse Table Activity & Incoming Data Monitor (Opsi 2)
-- Tracks aggregate row statistics (pg_stat_user_tables) deltas per project
-- without ever reading private user row contents.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.project_table_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  schema_name text NOT NULL DEFAULT 'public',
  table_name text NOT NULL,
  live_rows bigint NOT NULL DEFAULT 0,
  total_inserts bigint NOT NULL DEFAULT 0,
  total_updates bigint NOT NULL DEFAULT 0,
  total_deletes bigint NOT NULL DEFAULT 0,
  captured_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, schema_name, table_name)
);

CREATE INDEX IF NOT EXISTS idx_table_snapshots_project
  ON public.project_table_snapshots (project_id, table_name);

CREATE TABLE IF NOT EXISTS public.data_activity_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  schema_name text NOT NULL DEFAULT 'public',
  table_name text NOT NULL,
  inserts_delta bigint NOT NULL DEFAULT 0 CHECK (inserts_delta >= 0),
  updates_delta bigint NOT NULL DEFAULT 0 CHECK (updates_delta >= 0),
  deletes_delta bigint NOT NULL DEFAULT 0 CHECK (deletes_delta >= 0),
  live_rows_after bigint NOT NULL DEFAULT 0,
  detected_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_data_activity_owner_time
  ON public.data_activity_events (owner_id, detected_at DESC);
CREATE INDEX IF NOT EXISTS idx_data_activity_project_time
  ON public.data_activity_events (project_id, detected_at DESC);

DROP TRIGGER IF EXISTS trg_table_snapshots_updated_at ON public.project_table_snapshots;
CREATE TRIGGER trg_table_snapshots_updated_at
  BEFORE UPDATE ON public.project_table_snapshots
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.project_table_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.data_activity_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.project_table_snapshots FROM anon;
REVOKE ALL ON public.data_activity_events FROM anon;
GRANT SELECT ON public.project_table_snapshots TO authenticated;
GRANT SELECT ON public.data_activity_events TO authenticated;

DROP POLICY IF EXISTS table_snapshots_owner_select ON public.project_table_snapshots;
CREATE POLICY table_snapshots_owner_select ON public.project_table_snapshots
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.owner_id = (select auth.uid()))
  );

DROP POLICY IF EXISTS data_activity_owner_select ON public.data_activity_events;
CREATE POLICY data_activity_owner_select ON public.data_activity_events
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = owner_id);

ALTER TABLE public.audit_logs DROP CONSTRAINT IF EXISTS audit_logs_event_type_check;
ALTER TABLE public.audit_logs ADD CONSTRAINT audit_logs_event_type_check CHECK (
  event_type IN (
    'project_created', 'project_updated', 'project_deleted',
    'monitoring_started', 'monitoring_stopped',
    'manual_check', 'automatic_check', 'check_failed', 'check_recovered',
    'sync_started', 'sync_completed', 'sync_failed',
    'credential_updated', 'scheduler_updated', 'data_activity_detected'
  )
);

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (
  type IN (
    'check_failed', 'check_recovered', 'high_latency', 'credential_invalid',
    'integration_disconnected', 'sync_failed', 'scheduler_issue', 'worker_issue',
    'data_activity_detected'
  )
);
