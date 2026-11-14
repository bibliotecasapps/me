import { adminAuthorized } from '../../lib/owner.js';
import { admin } from '../../lib/supabase.js';
import { json } from '../../lib/http.js';



export default async function handler(req, res) {
  if (!adminAuthorized(req)) return json(res, 401, { error: 'unauthorized' });
  try {
    const { data, error } = await admin()
      .from('authorized_emails')
      .select('email, granted_at, source, revoked_at')
      .order('granted_at', { ascending: false })
      .limit(500);
    if (error) throw error;
    return json(res, 200, { emails: data });
  } catch (err) {
    console.error('[admin/list] ' + (err?.code || err?.name || 'error'));
    return json(res, 500, { error: 'server_error' });
  }
}
