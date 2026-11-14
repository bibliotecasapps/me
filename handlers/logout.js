import { ownerCookie } from '../lib/owner.js';
import { json } from '../lib/http.js';
import { clearCookieHeader } from '../lib/session.js';
import { appCookie } from '../lib/app-access.js';
import { mediaCookie } from '../lib/media.js';

export default async function handler(req, res) {
  if (req.method !== 'POST' && req.method !== 'GET') return json(res, 405, { error: 'method_not_allowed' });
  res.setHeader('Set-Cookie', [clearCookieHeader(), ownerCookie(true), appCookie('', true), mediaCookie('', true)]);
  if (req.method === 'GET') {
    res.statusCode = 302;
    res.setHeader('Location', '/');
    return res.end();
  }
  return json(res, 200, { ok: true });
}
