import { admin } from '../../lib/supabase.js';
import { json, readJson, clientIp } from '../../lib/http.js';
import { ownerEnabled, ownerCodeMatches, ownerCookie, sameOrigin } from '../../lib/owner.js';

export default async function handler(req, res) {
  if (!sameOrigin(req)) return json(res, 403, { error: 'invalid_origin' });
  if (req.method === 'DELETE') {
    res.setHeader('Set-Cookie', ownerCookie(true));
    return json(res, 200, { ok: true });
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
  if (!ownerEnabled()) return json(res, 503, { error: 'owner_disabled' });
  const ip = clientIp(req);
  if (!ip) return json(res, 503, { error: 'ip_unavailable' });
  try {
    const db = admin();
    const { count, error } = await db.from('access_attempts')
      .select('id', { count: 'exact', head: true }).eq('ip', ip).eq('reason', 'owner_wrong_code').eq('success', false)
      .gte('attempted_at', new Date(Date.now() - 15 * 60_000).toISOString());
    if (error) throw error;
    if (count >= 5) { res.setHeader('Retry-After', '900'); return json(res, 429, { error: 'too_many_attempts' }); }
    const body = await readJson(req);
    const code = typeof body?.code === 'string' ? body.code.replace(/[\s-]/g, '') : '';
    const ok = ownerCodeMatches(code);
    const { error: logError } = await db.from('access_attempts').insert({
      ip, success: ok, reason: ok ? 'owner_ok' : 'owner_wrong_code',
      user_agent: String(req.headers['user-agent'] || '').slice(0, 300)
    });
    if (logError) throw logError;
    if (!ok) return json(res, 401, { error: 'invalid_code' });
    res.setHeader('Set-Cookie', ownerCookie());
    return json(res, 200, { ok: true, redirect: '/admin' });
  } catch {
    console.error('[auth/owner-code] verification_failed');
    return json(res, 503, { error: 'verification_unavailable' });
  }
}
