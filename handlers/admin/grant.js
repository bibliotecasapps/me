import { adminAuthorized } from '../../lib/owner.js';
import { admin } from '../../lib/supabase.js';
import { json, readJson, validEmail } from '../../lib/http.js';
import { sendAccess } from '../../lib/send-access.js';



export default async function handler(req, res) {
  if (!adminAuthorized(req)) return json(res, 401, { error: 'unauthorized' });
  if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
  const body = await readJson(req);
  const email = validEmail(body?.email);
  if (!email) return json(res, 400, { error: 'invalid_email' });
  const source = typeof body?.source === 'string' ? body.source.slice(0, 60) : 'manual';
  const notes = typeof body?.notes === 'string' ? body.notes.slice(0, 500) : null;

  try {
    const { data, error } = await admin()
      .from('authorized_emails')
      .upsert({
        email,
        source,
        notes,
        granted_by: 'admin',
        granted_at: new Date().toISOString(),
        revoked_at: null
      }, { onConflict: 'email' })
      .select()
      .single();
    if (error) throw error;
    if (body.send_email === true) {
      try {
        const { status, ...result } = await sendAccess(email, req);
        return json(res, status, { ok: result.email_sent, access_granted: true, email: data.email, source: data.source, ...result });
      } catch {
        return json(res, 502, { error: 'send_failed', access_granted: true, email_sent: false, message: 'O acesso foi liberado, mas não foi possível enviar o e-mail. Use Reenviar e-mail' });
      }
    }
    return json(res, 200, { ok: true, email: data.email, source: data.source });
  } catch (err) {
    console.error('[admin/grant] ' + (err?.code || err?.name || 'error'));
    return json(res, 500, { error: 'server_error' });
  }
}
