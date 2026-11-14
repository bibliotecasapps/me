export const ATTEMPT_WINDOW_SECONDS = 15 * 60;
export const MAX_FAILURES_PER_IP = 10;
export const MAX_REGISTRATIONS_PER_IP = 10;
export const MAX_RESET_REQUESTS_PER_IP = 10;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 72;
export const RESET_TTL_MINUTES = 30;

export function passwordProblem(value) {
  if (typeof value !== 'string' || !value) return 'invalid';
  if (value.length < PASSWORD_MIN_LENGTH) return 'too_short';
  if (value.length > PASSWORD_MAX_LENGTH) return 'too_long';
  return null;
}

export async function recordAttempt(supabase, { ip, userAgent, success, reason }) {
  try {
    await supabase.from('access_attempts').insert({
      ip,
      user_agent: userAgent?.slice(0, 300) || null,
      success,
      reason: reason?.slice(0, 60) || null
    });
  } catch (err) {
    console.error('[auth] attempt_log_err ' + (err?.code || 'err'));
  }
}

export async function countRecent(supabase, { ip, success, reason }) {
  if (!ip) return 0;
  try {
    let query = supabase
      .from('access_attempts')
      .select('id', { count: 'exact', head: true })
      .eq('ip', ip)
      .gte('attempted_at', new Date(Date.now() - ATTEMPT_WINDOW_SECONDS * 1000).toISOString());
    if (typeof success === 'boolean') query = query.eq('success', success);
    if (reason) query = query.eq('reason', reason);
    const { count, error } = await query;
    if (error) throw error;
    return count || 0;
  } catch (err) {
    console.error('[auth] rate_limit_err ' + (err?.code || 'err'));
    return 0;
  }
}

// Procura o usuário pelo e-mail em TODAS as páginas do Supabase Auth (antes só olhava os 50 primeiros).
export async function findUserByEmail(supabase, email) {
  const alvo = String(email || '').toLowerCase();
  for (let page = 1; page <= 200; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const users = data?.users || [];
    const user = users.find(u => (u.email || '').toLowerCase() === alvo);
    if (user) return user;
    if (users.length < 1000) return null;
  }
  return null;
}
