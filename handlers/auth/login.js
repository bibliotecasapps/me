import { admin, authClient, isAuthorized } from '../../lib/supabase.js';
import { json, readJson, clientIp, validEmail } from '../../lib/http.js';
import { issueSession, cookieHeader } from '../../lib/session.js';
import { recordAttempt, countRecent, MAX_FAILURES_PER_IP } from '../../lib/account.js';

const INVALID = { error: 'invalid_credentials', message: 'E-mail ou senha incorretos.' };

export default async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });

  const body = await readJson(req);
  const email = validEmail(body?.email);
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!email || !password || password.length > 128) return json(res, 400, INVALID);

  let supabase;
  try { supabase = admin(); } catch {
    return json(res, 503, { error: 'storage_not_configured', message: 'Login indisponível no momento.' });
  }

  const ip = clientIp(req);
  const userAgent = req.headers['user-agent'];

  if (await countRecent(supabase, { ip, success: false, reason: 'password_login' }) >= MAX_FAILURES_PER_IP) {
    return json(res, 429, { error: 'rate_limited', message: 'Muitas tentativas deste dispositivo. Tente novamente em alguns minutos.' });
  }

  try {
    const { data, error } = await authClient().auth.signInWithPassword({ email, password });
    if (error || !data?.user) {
      if (error && error.status >= 500) throw error;
      await recordAttempt(supabase, { ip, userAgent, success: false, reason: 'password_login' });
      if (error?.status === 429) {
        return json(res, 429, { error: 'rate_limited', message: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' });
      }
      return json(res, 401, INVALID);
    }

    // A compra continua sendo a fonte da verdade: ter conta não libera conteúdo.
    if (!(await isAuthorized(email))) {
      await recordAttempt(supabase, { ip, userAgent, success: false, reason: 'password_login_unauthorized' });
      return json(res, 403, {
        error: 'not_authorized',
        message: 'Este e-mail ainda não tem acesso liberado. Se você já comprou, aguarde a confirmação do pagamento ou fale com o suporte.'
      });
    }

    await recordAttempt(supabase, { ip, userAgent, success: true, reason: 'password_login' });
    res.setHeader('Set-Cookie', cookieHeader(issueSession(email)));
    return json(res, 200, { ok: true, redirect: '/members' });
  } catch (err) {
    console.error('[auth/login] ' + (err?.code || err?.status || err?.name || 'error'));
    return json(res, 500, { error: 'server_error', message: 'Não foi possível entrar agora. Tente novamente.' });
  }
}
