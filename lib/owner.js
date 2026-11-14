import { createHash, timingSafeEqual } from 'node:crypto';
import { sign, verify } from './session.js';

const COOKIE = 'kraken_owner';
export const OWNER_TTL = 8 * 60 * 60;
export function ownerEnabled() {
  return process.env.OWNER_ACCESS_ENABLED === 'true' && /^\d{16}$/.test(process.env.OWNER_ACCESS_CODE || '');
}
function fingerprint(value) { return createHash('sha256').update(value).digest('hex'); }
export function ownerCodeMatches(code) {
  if (!ownerEnabled() || !/^\d{16}$/.test(code)) return false;
  return timingSafeEqual(Buffer.from(fingerprint(code)), Buffer.from(fingerprint(process.env.OWNER_ACCESS_CODE)));
}
export function ownerCookie(clear = false) {
  const now = Math.floor(Date.now() / 1000);
  const token = clear ? '' : sign({ kind: 'owner', version: fingerprint(process.env.OWNER_ACCESS_CODE), iat: now, exp: now + OWNER_TTL });
  return `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${clear ? 0 : OWNER_TTL}`;
}
export function isOwner(req) {
  if (!ownerEnabled()) return false;
  const part = String(req.headers?.cookie || '').split(';').map(p => p.trim()).find(p => p.startsWith(COOKIE + '='));
  if (!part) return false;
  try {
    const session = verify(part.slice(COOKIE.length + 1));
    return session?.kind === 'owner' && session.version === fingerprint(process.env.OWNER_ACCESS_CODE);
  } catch { return false; }
}
export function sameOrigin(req) {
  try {
    const origin = new URL(req.headers.origin);
    const host = req.headers.host;
    if (origin.host !== host) return false;
    // Em produção só HTTPS. O servidor local (iniciar.bat) liga KRAKEN_DEV=1 para aceitar http://localhost.
    if (origin.protocol === 'https:') return true;
    return process.env.KRAKEN_DEV === '1' && origin.protocol === 'http:' && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin.host);
  } catch { return false; }
}
export function adminAuthorized(req) {
  const expected = process.env.ADMIN_TOKEN;
  const header = req.headers['x-admin-token'] || req.headers.authorization;
  if (expected && header) {
    const given = String(header).replace(/^Bearer\s+/i, '').trim();
    if (given.length === expected.length && timingSafeEqual(Buffer.from(fingerprint(given)), Buffer.from(fingerprint(expected)))) return true;
  }
  return req.headers['x-kraken-admin'] === '1' && sameOrigin(req) && isOwner(req);
}
