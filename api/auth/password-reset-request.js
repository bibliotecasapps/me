import { admin, isAuthorized } from '../../lib/supabase.js';
import { json, readJson, clientIp, validEmail, originFromReq } from '../../lib/http.js';
import { hashToken, randomToken } from '../../lib/session.js';
import { emailConfigured, sendPasswordResetEmail } from '../../lib/email.js';
import { countRecent, recordAttempt, MAX_RESET_REQUESTS_PER_IP, RESET_TTL_MINUTES } from '../../lib/account.js';
import { findUserByEmail } from '../../lib/account.js';

// Resposta genérica — não vaza se o e-mail existe.
const GENERIC_OK = {
  ok: true,
  message: 'Se este e-mail tiver uma conta, você vai receber um link para criar uma nova senha. Confira também spam e promoções; o link vale 30 minutos.'
};

export default async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
  const body = await readJson(req);
  const email = validEmail(body?.email);
  if (!email) return json(res, 400, { error: 'invalid_email', message: 'Informe um e-mail válido.' });

  if (!emailConfigured()) {
    return json(res, 503, { error: 'email_not_configured', message: 'Envio de e-mail não está configurado.' });
  }

  let supabase;
  try { supabase = admin(); } catch {
    return json(res, 503, { error: 'storage_not_configured' });
  }

  const ip = clientIp(req);
  const userAgent = req.headers['user-agent'];

  if (await countRecent(supabase, { ip, reason: 'password_reset_request' }) >= MAX_RESET_REQUESTS_PER_IP) {
    return json(res, 429, { error: 'rate_limited', message: 'Muitas solicitações. Aguarde alguns minutos.' });
  }
  await recordAttempt(supabase, { ip, userAgent, success: true, reason: 'password_reset_request' });

  try {
    // Confere se existe conta — sem vazar a resposta.
    const user = await findUserByEmail(supabase, email);
    // Aluno antigo (comprou, mas nunca criou senha) também recebe o link para criar a primeira senha.
    if (!user && !(await isAuthorized(email))) {
      // Resposta idêntica à do fluxo real para não vazar a existência.
      return json(res, 200, GENERIC_OK);
    }

    const token = randomToken();
    const tokenHash = hashToken(token);
    const expiresAt = new Date(Date.now() + RESET_TTL_MINUTES * 60_000).toISOString();

    const { error: insErr } = await supabase.from('password_reset_tokens').insert({
      token_hash: tokenHash,
      email,
      expires_at: expiresAt,
      ip,
      user_agent: userAgent?.slice(0, 300) || null
    });
    if (insErr) throw insErr;

    const link = `${originFromReq(req)}/?reset=${encodeURIComponent(token)}`;
    const sendResult = await sendPasswordResetEmail({ to: email, link });

    if (!sendResult.sent) {
      await supabase.from('password_reset_tokens').delete().eq('token_hash', tokenHash);
      return json(res, 502, { error: 'send_failed', message: 'Não conseguimos enviar o e-mail agora. Tente de novo em instantes.' });
    }

    await supabase.from('password_reset_tokens')
      .update({ resend_id: sendResult.id || null, send_status: 'accepted', sent_at: new Date().toISOString() })
      .eq('token_hash', tokenHash);

    return json(res, 200, GENERIC_OK);
  } catch (err) {
    console.error('[auth/password-reset-request] ' + (err?.code || err?.name || 'error'));
    // Em erro inesperado também devolve resposta genérica para não vazar.
    return json(res, 200, GENERIC_OK);
  }
}
