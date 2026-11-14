import { admin, isAuthorized } from '../../lib/supabase.js';
import { json, readJson, clientIp, validEmail } from '../../lib/http.js';
import { hashToken, issueSession, cookieHeader } from '../../lib/session.js';
import { recordAttempt, passwordProblem, PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH } from '../../lib/account.js';
import { findUserByEmail } from '../../lib/account.js';

const PASSWORD_MESSAGES = {
  too_short: `A senha precisa ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`,
  too_long: `A senha é muito longa. Use no máximo ${PASSWORD_MAX_LENGTH} caracteres.`,
  invalid: 'Informe uma senha válida.'
};

export default async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });

  const body = await readJson(req);
  const token = typeof body?.token === 'string' ? body.token.trim() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  const emailHint = validEmail(body?.email);

  if (!token || token.length < 20) return json(res, 400, { error: 'invalid_token', message: 'Link inválido. Peça um novo.' });
  const problem = passwordProblem(password);
  if (problem) return json(res, 400, { error: 'invalid_password', message: PASSWORD_MESSAGES[problem] });

  let supabase;
  try { supabase = admin(); } catch {
    return json(res, 503, { error: 'storage_not_configured' });
  }

  const ip = clientIp(req);
  const userAgent = req.headers['user-agent'];

  try {
    const tokenHash = hashToken(token);
    const nowIso = new Date().toISOString();

    // Consumo atômico: UPDATE … WHERE token_hash=? AND used_at IS NULL AND expires_at > now()
    const { data: claimed, error: upErr } = await supabase
      .from('password_reset_tokens')
      .update({ used_at: nowIso })
      .eq('token_hash', tokenHash)
      .is('used_at', null)
      .gt('expires_at', nowIso)
      .select('email');
    if (upErr) throw upErr;

    if (!claimed || claimed.length === 0) {
      await recordAttempt(supabase, { ip, userAgent, success: false, reason: 'password_reset_invalid' });
      return json(res, 400, { error: 'invalid_or_expired', message: 'Link expirado ou já usado. Peça um novo.' });
    }

    const email = claimed[0].email;
    if (emailHint && emailHint !== email) {
      // Protege contra token colado em um e-mail diferente — não libera.
      return json(res, 400, { error: 'invalid_token', message: 'Link inválido para este e-mail.' });
    }

    // Localiza o usuário pelo e-mail e atualiza a senha.
    const user = await findUserByEmail(supabase, email);
    if (user) {
      const { error: updErr } = await supabase.auth.admin.updateUserById(user.id, { password });
      if (updErr) throw updErr;
    } else {
      // Aluno antigo sem conta de senha: cria a conta agora, já confirmada (o link chegou no e-mail dele).
      const { error: newErr } = await supabase.auth.admin.createUser({ email, password, email_confirm: true });
      if (newErr) throw newErr;
    }

    await recordAttempt(supabase, { ip, userAgent, success: true, reason: 'password_reset_confirm' });

    // Emite sessão se o e-mail estiver autorizado — mas só isso.
    if (await isAuthorized(email)) {
      res.setHeader('Set-Cookie', cookieHeader(issueSession(email)));
      return json(res, 200, { ok: true, authorized: true, redirect: '/members' });
    }
    return json(res, 200, {
      ok: true,
      authorized: false,
      message: 'Senha atualizada. Assim que o pagamento deste e-mail estiver confirmado, entre com e-mail e senha.'
    });
  } catch (err) {
    console.error('[auth/password-reset-confirm] ' + (err?.code || err?.status || err?.name || 'error'));
    return json(res, 500, { error: 'server_error', message: 'Não foi possível atualizar a senha agora. Tente novamente.' });
  }
}
