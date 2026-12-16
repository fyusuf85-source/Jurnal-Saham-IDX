import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL?.trim() ?? '';
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';

/**
 * Tolak service_role di browser. Service key tidak boleh pernah masuk bundle.
 * Key format baru (sb_publishable_...) tidak berbentuk JWT, jadi role = null.
 */
function readJwtRole(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const parsed = JSON.parse(atob(payload)) as { role?: unknown };
    return typeof parsed.role === 'string' ? parsed.role : null;
  } catch {
    return null;
  }
}

const keyRole = anonKey ? readJwtRole(anonKey) : null;

export const supabaseConfig = {
  url,
  configured: Boolean(url && anonKey),
  error:
    keyRole === 'service_role'
      ? 'Kunci yang dipakai adalah service_role. Ganti dengan anon/publishable key; service key tidak boleh ada di browser.'
      : null,
};

if (keyRole === 'service_role') {
  // Gagal keras: jangan biarkan aplikasi berjalan dengan kunci rahasia.
  throw new Error(supabaseConfig.error ?? 'service_role tidak diizinkan di client.');
}

export const supabase: SupabaseClient | null = supabaseConfig.configured
  ? createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
      global: {
        headers: { 'x-application-name': 'jurnal-saham-idx' },
      },
    })
  : null;

export function getSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Supabase belum dikonfigurasi. Isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY.',
    );
  }
  return supabase;
}
