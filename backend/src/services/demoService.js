import { env, isDbConfigured } from '../config/env.js';
import { supabaseAdmin } from '../config/supabase.js';

const DEMO_PUBLIC_APPS = [
  {
    app_name: 'Supabase Status',
    app_url: 'https://status.supabase.com',
    icon_url: 'https://status.supabase.com/favicon.ico',
    description: 'Halaman status operasional resmi Supabase (uji uptime real-time).',
    category: 'Status',
    is_pinned: true,
    uptime_status: 'online',
    last_http_status: 200,
    last_response_time_ms: 185,
  },
  {
    app_name: 'Supabase Docs',
    app_url: 'https://supabase.com/docs',
    icon_url: 'https://supabase.com/favicon/favicon-32x32.png',
    description: 'Dokumentasi resmi PostgreSQL, Auth, Storage, dan Edge Functions.',
    category: 'Dokumentasi',
    is_pinned: true,
    uptime_status: 'online',
    last_http_status: 200,
    last_response_time_ms: 220,
  },
  {
    app_name: 'Vercel Status',
    app_url: 'https://www.vercel-status.com',
    icon_url: 'https://www.vercel-status.com/favicon.ico',
    description: 'Status jaringan edge dan deployment platform Vercel.',
    category: 'Status',
    is_pinned: true,
    uptime_status: 'online',
    last_http_status: 200,
    last_response_time_ms: 164,
  },
];

const DEMO_SANDBOX_PROJECTS = [
  {
    project_name: 'Demo Toko Online DB',
    project_ref: 'demo-toko-online',
    project_url: 'https://demo-toko-online.supabase.co',
    environment: 'production',
    group_name: 'E-Commerce',
    connection_method: 'manual',
    check_mode: 'rest_rpc',
    monitoring_enabled: true,
    is_sandbox: true,
    current_health_status: 'healthy',
    last_response_time_ms: 182,
    last_http_status: 200,
    last_error_message: null,
    interval_minutes: 360,
  },
  {
    project_name: 'Demo Portal Akademik',
    project_ref: 'demo-portal-akademik',
    project_url: 'https://demo-portal-akademik.supabase.co',
    environment: 'production',
    group_name: 'Akademik',
    connection_method: 'manual',
    check_mode: 'rest_rpc',
    monitoring_enabled: true,
    is_sandbox: true,
    current_health_status: 'healthy',
    last_response_time_ms: 264,
    last_http_status: 200,
    last_error_message: null,
    interval_minutes: 360,
  },
  {
    project_name: 'Demo Staging API',
    project_ref: 'demo-staging-api',
    project_url: 'https://demo-staging-api.supabase.co',
    environment: 'staging',
    group_name: 'Internal',
    connection_method: 'manual',
    check_mode: 'rest_rpc',
    monitoring_enabled: true,
    is_sandbox: true,
    current_health_status: 'warning',
    last_response_time_ms: 2740,
    last_http_status: 200,
    last_error_message: 'Response time melewati ambang peringatan (2500 ms).',
    interval_minutes: 360,
  },
];

async function findAuthUserByEmail(email) {
  const target = email.toLowerCase();
  let page = 1;
  while (page <= 10) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 100 });
    if (error) throw error;
    const users = data?.users || [];
    const found = users.find((u) => String(u.email || '').toLowerCase() === target);
    if (found) return found;
    if (users.length < 100) break;
    page += 1;
  }
  return null;
}

async function ensureDemoAuthAndProfile() {
  const email = env.demoEmail;
  const password = env.demoPassword;

  const { data: existingProfile } = await supabaseAdmin
    .from('users')
    .select('id, email, full_name, role, is_active, is_demo')
    .eq('email', email)
    .maybeSingle();

  let userId = existingProfile?.id || null;

  if (!userId) {
    const existingAuth = await findAuthUserByEmail(email);
    if (existingAuth) {
      userId = existingAuth.id;
      await supabaseAdmin.auth.admin.updateUserById(userId, {
        password,
        email_confirm: true,
        user_metadata: { full_name: 'Pengguna Demo' },
      });
    } else {
      const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: 'Pengguna Demo' },
      });
      if (createErr) throw createErr;
      userId = created.user.id;
    }
  }

  const { data: profile, error: profErr } = await supabaseAdmin
    .from('users')
    .upsert(
      {
        id: userId,
        email,
        full_name: 'Pengguna Demo',
        role: 'user',
        is_active: true,
        is_demo: true,
      },
      { onConflict: 'id' }
    )
    .select('id, email, full_name, role, is_active, is_demo')
    .single();

  if (profErr) throw profErr;

  await supabaseAdmin
    .from('user_settings')
    .upsert({ user_id: profile.id }, { onConflict: 'user_id' });

  return profile;
}

async function seedDemoWebApps(ownerId) {
  const { count } = await supabaseAdmin
    .from('web_apps')
    .select('id', { count: 'exact', head: true })
    .eq('owner_id', ownerId);

  if ((count || 0) > 0) return;

  const nowIso = new Date().toISOString();
  await supabaseAdmin.from('web_apps').insert(
    DEMO_PUBLIC_APPS.map((app) => ({
      ...app,
      owner_id: ownerId,
      last_checked_at: nowIso,
      last_icon_fetched_at: nowIso,
    }))
  );
}

async function seedDemoSandboxData(ownerId) {
  const { count } = await supabaseAdmin
    .from('projects')
    .select('id', { count: 'exact', head: true })
    .eq('owner_id', ownerId);

  if ((count || 0) > 0) return;

  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const nextIso = new Date(now + 360 * 60_000).toISOString();

  const { data: insertedProjects, error: projErr } = await supabaseAdmin
    .from('projects')
    .insert(
      DEMO_SANDBOX_PROJECTS.map((p) => ({
        ...p,
        owner_id: ownerId,
        last_checked_at: nowIso,
        last_successful_check_at: nowIso,
        next_check_at: nextIso,
      }))
    )
    .select('*');

  if (projErr) throw projErr;
  const byRef = new Map((insertedProjects || []).map((p) => [p.project_ref, p]));
  const toko = byRef.get('demo-toko-online');
  const akademik = byRef.get('demo-portal-akademik');
  const staging = byRef.get('demo-staging-api');

  if (!toko || !akademik || !staging) return;

  // Global schedule for demo account
  await supabaseAdmin.from('monitoring_schedules').insert({
    owner_id: ownerId,
    scope: 'global',
    interval_minutes: 360,
    is_paused: false,
    last_run_at: nowIso,
    next_run_at: nextIso,
  });

  // Deterministic 14-day monitoring logs (2 checks per day per project)
  const logs = [];
  for (let dayOffset = 13; dayOffset >= 0; dayOffset -= 1) {
    for (const slotHour of [2, 10]) {
      const checkedAt = new Date(now - dayOffset * 86_400_000 - slotHour * 3_600_000);
      if (checkedAt.getTime() > now) continue;
      const ts = checkedAt.toISOString();

      // Toko Online DB: steady healthy
      logs.push({
        project_id: toko.id,
        trigger_source: 'scheduler',
        check_mode: 'rest_rpc',
        health_status: 'healthy',
        response_time_ms: 145 + ((dayOffset * 13 + slotHour * 7) % 90),
        http_status: 200,
        attempts: 1,
        error_message: null,
        checked_at: ts,
      });

      // Portal Akademik: healthy with one transient failure 4 days ago
      const akademFailed = dayOffset === 4 && slotHour === 10;
      logs.push({
        project_id: akademik.id,
        trigger_source: 'scheduler',
        check_mode: 'rest_rpc',
        health_status: akademFailed ? 'unreachable' : 'healthy',
        response_time_ms: akademFailed ? null : 210 + ((dayOffset * 19 + slotHour * 5) % 140),
        http_status: akademFailed ? null : 200,
        attempts: akademFailed ? 3 : 1,
        error_message: akademFailed ? 'Timeout saat menghubungi database target (sandbox demo).' : null,
        checked_at: ts,
      });

      // Staging API: mix of healthy and warning latency
      const stagingWarn = dayOffset === 0 || dayOffset === 2 || dayOffset === 6 || (dayOffset === 9 && slotHour === 2);
      logs.push({
        project_id: staging.id,
        trigger_source: 'scheduler',
        check_mode: 'rest_rpc',
        health_status: stagingWarn ? 'warning' : 'healthy',
        response_time_ms: stagingWarn ? 2580 + ((dayOffset * 41) % 390) : 340 + ((dayOffset * 23) % 210),
        http_status: 200,
        attempts: 1,
        error_message: stagingWarn ? 'Response time melewati ambang peringatan (2500 ms).' : null,
        checked_at: ts,
      });
    }
  }
  await supabaseAdmin.from('monitoring_logs').insert(logs);

  // Table snapshots
  await supabaseAdmin.from('project_table_snapshots').insert([
    { project_id: toko.id, schema_name: 'public', table_name: 'orders', live_rows: 1482, total_inserts: 1510, total_updates: 420, total_deletes: 28, captured_at: nowIso },
    { project_id: toko.id, schema_name: 'public', table_name: 'products', live_rows: 326, total_inserts: 340, total_updates: 890, total_deletes: 14, captured_at: nowIso },
    { project_id: toko.id, schema_name: 'public', table_name: 'customers', live_rows: 912, total_inserts: 924, total_updates: 185, total_deletes: 12, captured_at: nowIso },
    { project_id: akademik.id, schema_name: 'public', table_name: 'courses', live_rows: 48, total_inserts: 48, total_updates: 64, total_deletes: 0, captured_at: nowIso },
    { project_id: akademik.id, schema_name: 'public', table_name: 'submissions', live_rows: 2340, total_inserts: 2358, total_updates: 612, total_deletes: 18, captured_at: nowIso },
  ]);

  // Data activity delta events
  await supabaseAdmin.from('data_activity_events').insert([
    { owner_id: ownerId, project_id: toko.id, schema_name: 'public', table_name: 'orders', inserts_delta: 14, updates_delta: 5, deletes_delta: 0, live_rows_after: 1482, detected_at: new Date(now - 2 * 3_600_000).toISOString() },
    { owner_id: ownerId, project_id: toko.id, schema_name: 'public', table_name: 'customers', inserts_delta: 6, updates_delta: 2, deletes_delta: 0, live_rows_after: 912, detected_at: new Date(now - 5 * 3_600_000).toISOString() },
    { owner_id: ownerId, project_id: akademik.id, schema_name: 'public', table_name: 'submissions', inserts_delta: 22, updates_delta: 9, deletes_delta: 1, live_rows_after: 2340, detected_at: new Date(now - 8 * 3_600_000).toISOString() },
    { owner_id: ownerId, project_id: toko.id, schema_name: 'public', table_name: 'products', inserts_delta: 2, updates_delta: 11, deletes_delta: 0, live_rows_after: 326, detected_at: new Date(now - 18 * 3_600_000).toISOString() },
    { owner_id: ownerId, project_id: akademik.id, schema_name: 'public', table_name: 'courses', inserts_delta: 0, updates_delta: 3, deletes_delta: 0, live_rows_after: 48, detected_at: new Date(now - 36 * 3_600_000).toISOString() },
    { owner_id: ownerId, project_id: toko.id, schema_name: 'public', table_name: 'orders', inserts_delta: 19, updates_delta: 7, deletes_delta: 1, live_rows_after: 1468, detected_at: new Date(now - 48 * 3_600_000).toISOString() },
  ]);

  // Sample real-time webhook events
  await supabaseAdmin.from('webhook_events').insert([
    { owner_id: ownerId, project_id: toko.id, event_type: 'INSERT', schema_name: 'public', table_name: 'orders', record_id: 'ord-9482', summary: { id: 'ord-9482', status: 'paid', total_idr: 245000 }, source: 'demo_sandbox', received_at: new Date(now - 45 * 60_000).toISOString() },
    { owner_id: ownerId, project_id: toko.id, event_type: 'INSERT', schema_name: 'public', table_name: 'customers', record_id: 'cst-3021', summary: { id: 'cst-3021', segment: 'member', verified: true }, source: 'demo_sandbox', received_at: new Date(now - 3 * 3_600_000).toISOString() },
    { owner_id: ownerId, project_id: akademik.id, event_type: 'UPDATE', schema_name: 'public', table_name: 'submissions', record_id: 'sub-7714', summary: { id: 'sub-7714', status: 'graded', score: 92 }, source: 'demo_sandbox', received_at: new Date(now - 6 * 3_600_000).toISOString() },
    { owner_id: ownerId, project_id: toko.id, event_type: 'INSERT', schema_name: 'public', table_name: 'products', record_id: 'prd-118', summary: { id: 'prd-118', category: 'elektronik', active: true }, source: 'demo_sandbox', received_at: new Date(now - 19 * 3_600_000).toISOString() },
  ]);

  // Notifications (1 unread)
  await supabaseAdmin.from('notifications').insert([
    {
      owner_id: ownerId,
      project_id: staging.id,
      type: 'high_latency',
      severity: 'warning',
      dedup_key: `demo:high_latency:${staging.id}`,
      title: 'Response Time Tinggi: Demo Staging API',
      message: 'Latensi pemeriksaan sandbox mencapai 2740 ms (melewati ambang 2500 ms).',
      is_read: false,
      created_at: new Date(now - 90 * 60_000).toISOString(),
    },
    {
      owner_id: ownerId,
      project_id: toko.id,
      type: 'data_activity_detected',
      severity: 'info',
      dedup_key: `demo:activity:${toko.id}`,
      title: 'Aktivitas Data: Demo Toko Online DB',
      message: 'Terdeteksi +14 baris baru dan 5 pembaruan pada tabel orders.',
      is_read: true,
      read_at: new Date(now - 60 * 60_000).toISOString(),
      created_at: new Date(now - 2 * 3_600_000).toISOString(),
    },
    {
      owner_id: ownerId,
      project_id: akademik.id,
      type: 'check_recovered',
      severity: 'success',
      dedup_key: `demo:recovered:${akademik.id}`,
      title: 'Proyek Pulih: Demo Portal Akademik',
      message: 'Koneksi sandbox kembali sehat setelah sempat mengalami timeout singkat.',
      is_read: true,
      read_at: new Date(now - 3 * 86_400_000).toISOString(),
      created_at: new Date(now - 4 * 86_400_000).toISOString(),
    },
  ]);

  // Audit logs
  await supabaseAdmin.from('audit_logs').insert([
    { owner_id: ownerId, project_id: staging.id, event_type: 'automatic_check', status: 'warning', message: 'Pemeriksaan otomatis Demo Staging API: warning (2740 ms).', created_at: new Date(now - 90 * 60_000).toISOString() },
    { owner_id: ownerId, project_id: toko.id, event_type: 'webhook_received', status: 'success', message: 'Demo Toko Online DB: webhook INSERT pada tabel orders (id: ord-9482).', created_at: new Date(now - 45 * 60_000).toISOString() },
    { owner_id: ownerId, project_id: toko.id, event_type: 'data_activity_detected', status: 'success', message: 'Aktivitas data terdeteksi pada orders (+14 insert, 5 update).', created_at: new Date(now - 2 * 3_600_000).toISOString() },
    { owner_id: ownerId, project_id: akademik.id, event_type: 'automatic_check', status: 'success', message: 'Pemeriksaan otomatis Demo Portal Akademik: healthy (264 ms).', created_at: new Date(now - 3 * 3_600_000).toISOString() },
    { owner_id: ownerId, project_id: toko.id, event_type: 'automatic_check', status: 'success', message: 'Pemeriksaan otomatis Demo Toko Online DB: healthy (182 ms).', created_at: new Date(now - 4 * 3_600_000).toISOString() },
    { owner_id: ownerId, project_id: akademik.id, event_type: 'check_recovered', status: 'success', message: 'Demo Portal Akademik kembali normal (245 ms).', created_at: new Date(now - 4 * 86_400_000).toISOString() },
  ]);
}

export async function ensureDemoUserAndSeed() {
  if (!isDbConfigured || !supabaseAdmin) {
    const err = new Error('Database DBPulse belum dikonfigurasi pada backend/.env.');
    err.statusCode = 503;
    throw err;
  }

  const profile = await ensureDemoAuthAndProfile();
  await Promise.all([
    seedDemoWebApps(profile.id),
    seedDemoSandboxData(profile.id),
  ]);
  return profile;
}
