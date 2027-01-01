import { createClient } from '@supabase/supabase-js';
import { env, isDbConfigured } from './env.js';

export { isDbConfigured };

export const supabaseAdmin = isDbConfigured
  ? createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
  : null;

export const supabaseAuth = isDbConfigured
  ? createClient(env.supabaseUrl, env.supabaseAnonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
  : null;

export function requireDb() {
  if (!isDbConfigured || !supabaseAdmin) {
    const err = new Error(
      'Database DBPulse belum dikonfigurasi. Lengkapi SUPABASE_URL, SUPABASE_ANON_KEY, dan SUPABASE_SERVICE_ROLE_KEY pada backend/.env.'
    );
    err.statusCode = 503;
    throw err;
  }
  return supabaseAdmin;
}
