import { adminAuthorized } from '../../lib/owner.js';
import { isAuthorized } from '../../lib/supabase.js';
import { json, readJson, validEmail } from '../../lib/http.js';
import { sendAccess } from '../../lib/send-access.js';

export default async function handler(req, res) {
  if (!adminAuthorized(req)) return json(res, 401, { error: 'unauthorized' });
  if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
  const email = validEmail((await readJson(req))?.email);
  if (!email) return json(res, 400, { error: 'invalid_email' });
  try {
    if (!await isAuthorized(email)) return json(res, 403, { error: 'not_authorized', message: 'Este e-mail não está ativo. Use Liberar e enviar acesso primeiro' });
    const { status, ...result } = await sendAccess(email, req);
    return json(res, status, { ok: result.email_sent, email, ...result });
  } catch {
    console.error('[admin/send-access] request_failed');
    return json(res, 500, { error: 'server_error', message: 'Não foi possível enviar agora. O cadastro não foi alterado; tente novamente' });
  }
}
