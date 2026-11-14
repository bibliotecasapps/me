import { admin } from '../lib/supabase.js';
import { json, readJson, clientIp } from '../lib/http.js';
import { sameOrigin } from '../lib/owner.js';
import { appReady, appIdentity, appPasswordMatches, appCookie, appUnlocked, appResources, appDownloadUrl } from '../lib/app-access.js';

export default async function handler(req, res) {
  if (!['GET', 'POST'].includes(req.method)) return json(res, 405, { error: 'method_not_allowed' });
  if (req.method === 'POST' && !sameOrigin(req)) return json(res, 403, { error: 'invalid_origin' });
  let identity;
  try { identity = await appIdentity(req); }
  catch { return json(res, 503, { error: 'verification_unavailable', message: 'Não foi possível verificar seu acesso agora' }); }
  if (!identity) return json(res, 401, { error: 'member_required', message: 'Entre novamente na área de membros' });
  const ready = appReady();
  const unlocked = appUnlocked(req, identity);
  if (req.method === 'GET') {
    const url = new URL(req.url || '/api/app-access', 'https://members.invalid');
    if (url.searchParams.get('download') === '1') {
      if (!ready) return json(res, 503, { error: 'app_not_ready' });
      if (!unlocked) return json(res, 403, { error: 'app_password_required' });
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('Location', appDownloadUrl());
      res.statusCode = 302;
      return res.end();
    }
    return json(res, 200, { ready, unlocked, ...(unlocked ? appResources() : {}) });
  }
  const body = await readJson(req);
  if (body.action === 'lock') {
    res.setHeader('Set-Cookie', appCookie('', true));
    return json(res, 200, { ok: true });
  }
  if (!ready) return json(res, 503, { error: 'app_not_ready', message: 'O download do app está sendo preparado' });
  if (identity.owner) return json(res, 200, { ready: true, unlocked: true, ...appResources() });
  const password = typeof body.password === 'string' ? body.password.trim() : '';
  if (!password || password.length > 128) return json(res, 400, { error: 'invalid_password', message: 'Informe a senha do app' });
  const ip = clientIp(req);
  if (!ip) return json(res, 503, { error: 'verification_unavailable' });
  try {
    const db = admin();
    const { count, error } = await db.from('access_attempts').select('id', { count: 'exact', head: true })
      .eq('ip', ip).eq('reason', 'app_password_wrong').eq('success', false)
      .gte('attempted_at', new Date(Date.now() - 15 * 60 * 1000).toISOString());
    if (error) throw error;
    if ((count || 0) >= 5) return json(res, 429, { error: 'too_many_attempts', message: 'Muitas tentativas — tente novamente em 15 minutos' });
    const ok = appPasswordMatches(password);
    const result = await db.from('access_attempts').insert({ ip,
      user_agent: String(req.headers['user-agent'] || '').slice(0, 300),
      success: ok, reason: ok ? 'app_password_ok' : 'app_password_wrong' });
    if (result.error) throw result.error;
    if (!ok) return json(res, 401, { error: 'incorrect_app_password', message: 'Senha do app incorreta' });
    res.setHeader('Set-Cookie', appCookie(identity.subject));
    return json(res, 200, { ready: true, unlocked: true, ...appResources() });
  } catch {
    return json(res, 503, { error: 'verification_unavailable', message: 'Não foi possível liberar o app agora — tente novamente' });
  }
}
