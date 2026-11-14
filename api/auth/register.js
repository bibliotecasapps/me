import { admin, isAuthorized } from '../../lib/supabase.js';
import { json, readJson, clientIp, validEmail } from '../../lib/http.js';
import { issueSession, cookieHeader } from '../../lib/session.js';
import { cleanName, saveProfileName } from '../../lib/community.js';
import {
  recordAttempt,
  countRecent,
  passwordProblem,
  MAX_REGISTRATIONS_PER_IP,
  PASSWORD_MIN_LENGTH,
  PASSWORD_MAX_LENGTH
} from '../../lib/account.js';

const PASSWORD_MESSAGES = {
  too_short: `A senha precisa ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`,
  too_long: `A senha é muito longa. Use no máximo ${PASSWORD_MAX_LENGTH} caracteres.`,
  invalid: 'Informe uma senha válida.'
};

function alreadyExists(error) {
  const msg = String(error?.message || '').toLowerCase();
  return error?.code === 'email_exists' || error?.code === 'user_already_exists' ||
    msg.includes('already been registered') || msg.includes('already exists');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });

  const body = await readJson(req);
  const email = validEmail(body?.email);
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!email) return json(res, 400, { error: 'invalid_email', message: 'Informe um e-mail válido.' });
  const problem = passwordProblem(password);
  if (problem) return json(res, 400, { error: 'invalid_password', message: PASSWORD_MESSAGES[problem] });

  let supabase;
  try { supabase = admin(); } catch {
    return json(res, 503, { error: 'storage_not_configured', message: 'Cadastro indisponível no momento.' });
  }

  const ip = clientIp(req);
  const userAgent = req.headers['user-agent'];

  if (await countRecent(supabase, { ip, reason: 'password_register' }) >= MAX_REGISTRATIONS_PER_IP) {
    return json(res, 429, { error: 'rate_limited', message: 'Muitas contas criadas deste dispositivo. Tente novamente em alguns minutos.' });
  }

  try {
    // Conta criada já confirmada: a compra é a fonte da verdade.
    const { error } = await supabase.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) {
      if (alreadyExists(error)) {
        return json(res, 409, { error: 'email_exists', message: 'Já existe uma conta com este e-mail. Entre com a sua senha.' });
      }
      if (error.code === 'weak_password') {
        return json(res, 400, { error: 'invalid_password', message: 'Senha muito fraca. Use letras e números.' });
      }
      throw error;
    }

    await recordAttempt(supabase, { ip, userAgent, success: true, reason: 'password_register' });
    // Nome que aparece na área de membros e no chat (opcional; nunca bloqueia o cadastro).
    const name = cleanName(body?.name);
    if (name) { try { await saveProfileName(email, name); } catch (err) { console.warn('[auth/register] profile ' + (err?.code || 'err')); } }

    if (!(await isAuthorized(email))) {
      return json(res, 200, {
        ok: true,
        authorized: false,
        message: 'Conta criada! Assim que o pagamento deste e-mail for confirmado, entre com o e-mail e a senha.'
      });
    }

    res.setHeader('Set-Cookie', cookieHeader(issueSession(email)));
    return json(res, 200, { ok: true, authorized: true, redirect: '/members' });
  } catch (err) {
    console.error('[auth/register] ' + (err?.code || err?.status || err?.name || 'error'));
    return json(res, 500, { error: 'server_error', message: 'Não foi possível criar a conta agora. Tente novamente.' });
  }
}
