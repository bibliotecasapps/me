import { createClient } from '@supabase/supabase-js';

let cached = null;

export function admin() {
  if (cached) return cached;
  // Modo demonstração do servidor local (iniciar.bat). Exige as duas variáveis,
  // que só o scripts/dev-server.mjs define — nunca vale na Vercel.
  if (process.env.KRAKEN_DEMO === '1' && process.env.KRAKEN_DEV === '1' && globalThis.__krakenDemoDb) {
    cached = globalThis.__krakenDemoDb;
    return cached;
  }
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Supabase env vars missing');
  cached = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return cached;
}

// Cliente novo por requisição para signInWithPassword — nunca compartilhar com admin().
export function authClient() {
  if (process.env.KRAKEN_DEMO === '1' && process.env.KRAKEN_DEV === '1' && globalThis.__krakenDemoDb) return globalThis.__krakenDemoDb;
  const url = process.env.SUPABASE_URL;
  const anon = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anon) throw new Error('Supabase env vars missing');
  return createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

export async function isAuthorized(email) {
  const { data, error } = await admin()
    .from('authorized_emails')
    .select('email, revoked_at')
    .eq('email', email.toLowerCase())
    .is('revoked_at', null)
    .maybeSingle();
  if (error) throw error;
  return !!data;
}
