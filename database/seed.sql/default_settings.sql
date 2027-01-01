-- Default DBPulse seed configuration (Asia/Jakarta, Bahasa Indonesia)
-- Jalankan setelah database/migrations/001_initial_schema.sql

INSERT INTO public.system_settings (
  id,
  app_name,
  language,
  timezone,
  date_format,
  theme_default,
  default_interval_minutes,
  timeout_ms,
  max_retries,
  concurrency,
  warning_threshold_ms,
  alert_cooldown_minutes,
  log_retention_days,
  browser_notifications,
  email_alerts_enabled,
  failure_alerts,
  recovery_alerts
) VALUES (
  'default',
  'DBPulse',
  'id',
  'Asia/Jakarta',
  'DD MMM YYYY HH:mm',
  'system',
  360,
  15000,
  3,
  3,
  2500,
  30,
  90,
  false,
  false,
  true,
  true
)
ON CONFLICT (id) DO NOTHING;

-- Catatan pembuatan Single Administrator:
-- 1. Buat user di Supabase Dashboard -> Authentication -> Users -> Add user
--    (email: admin@domain-anda.com, centang Auto Confirm User).
-- 2. Salin UUID user tersebut lalu jalankan:
--    INSERT INTO public.users (id, email, full_name, role, is_active)
--    VALUES ('<UUID_DARI_AUTH_USERS>', 'admin@domain-anda.com', 'Administrator', 'admin', true)
--    ON CONFLICT (id) DO NOTHING;
