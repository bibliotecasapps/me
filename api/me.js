import { isOwner } from '../lib/owner.js';
import { readSession } from '../lib/session.js';
import { isAuthorized } from '../lib/supabase.js';
import { json } from '../lib/http.js';

export default async function handler(req, res) {
  if (isOwner(req)) return json(res, 200, { authenticated: true, kind: 'owner', authorized: true, role: 'owner' });
  const session = readSession(req);
  if (session?.kind !== 'email' || typeof session.email !== 'string') return json(res, 200, { authenticated: false });
  try {
    const authorized = await isAuthorized(session.email);
    return json(res, 200, { authenticated: true, kind: 'email', email: session.email, authorized });
  } catch (err) {
    console.error('[me] ' + (err?.code || err?.name || 'error'));
    return json(res, 500, { error: 'server_error' });
  }
}
