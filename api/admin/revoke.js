import { adminAuthorized } from '../../lib/owner.js';
import { admin } from '../../lib/supabase.js';
import { json, readJson, validEmail } from '../../lib/http.js';



export default async function handler(req, res) {
  if (!adminAuthorized(req)) return json(res, 401, { error: 'unauthorized' });
  if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
  const body = await readJson(req);
  const email = validEmail(body?.email);
  if (!email) return json(res, 400, { error: 'invalid_email' });
  try {
    const { error } = await admin()
      .from('authorized_emails')
      .update({ revoked_at: new Date().toISOString() })
      .eq('email', email);
    if (error) throw error;
    return json(res, 200, { ok: true, email });
  } catch (err) {
    console.error('[admin/revoke] ' + (err?.code || err?.name || 'error'));
    return json(res, 500, { error: 'server_error' });
  }
}
