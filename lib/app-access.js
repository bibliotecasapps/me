import { createHash, timingSafeEqual } from 'node:crypto';
import { isOwner } from './owner.js';
import { readSession, sign, verify } from './session.js';
import { isAuthorized } from './supabase.js';

const COOKIE = 'kraken_app';
const TTL = 12 * 60 * 60;
const fingerprint = value => createHash('sha256').update(value).digest('hex');

export function appDownloadUrl() {
  try {
    const url = new URL(process.env.KRAKEN_APP_DOWNLOAD_URL);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
export function appReady() {
  return process.env.KRAKEN_APP_ENABLED === 'true' &&
    (process.env.KRAKEN_APP_PASSWORD || '').length >= 12 && !!appDownloadUrl();
}
export async function appIdentity(req) {
  if (isOwner(req)) return { owner: true, subject: 'owner' };
  const session = readSession(req);
  if (session?.kind !== 'email' || typeof session.email !== 'string') return null;
  const email = session.email.toLowerCase();
  return await isAuthorized(email) ? { owner: false, subject: email } : null;
}
export function appPasswordMatches(password) {
  const expected = process.env.KRAKEN_APP_PASSWORD || '';
  if (expected.length < 12 || typeof password !== 'string' || password.length > 128) return false;
  return timingSafeEqual(Buffer.from(fingerprint(password)), Buffer.from(fingerprint(expected)));
}
export function appCookie(subject, clear = false) {
  const now = Math.floor(Date.now() / 1000);
  const token = clear ? '' : sign({ kind: 'paid_app', subject,
    version: fingerprint(process.env.KRAKEN_APP_PASSWORD || ''), iat: now, exp: now + TTL });
  return `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/api/app-access; Max-Age=${clear ? 0 : TTL}`;
}
export function appUnlocked(req, identity) {
  if (!appReady() || !identity) return false;
  if (identity.owner) return true;
  const part = String(req.headers?.cookie || '').split(';').map(p => p.trim()).find(p => p.startsWith(COOKIE + '='));
  if (!part) return false;
  try {
    const payload = verify(part.slice(COOKIE.length + 1));
    return payload?.kind === 'paid_app' && payload.subject === identity.subject &&
      payload.version === fingerprint(process.env.KRAKEN_APP_PASSWORD || '');
  } catch { return false; }
}
export function appResources() {
  return { download: '/api/app-access?download=1',
    command: (process.env.KRAKEN_APP_INSTALL_COMMAND || '').trim().slice(0, 12000) };
}

// Do not leave a second, unprotected copy of the paid resource in the old link list.
function resourceKey(value) {
  try {
    const url = new URL(value);
    if (url.hostname === 'drive.google.com') {
      const id = url.pathname.match(/\/(?:file\/d|folders)\/([\w-]+)/)?.[1] || url.searchParams.get('id');
      if (id) return 'drive:' + id;
    }
    return url.origin + url.pathname.replace(/\/$/, '');
  } catch { return null; }
}
export function memberDownloads(items) {
  const paid = resourceKey(appDownloadUrl());
  return items.map(item => paid && resourceKey(item.url) === paid
    ? { ...item, url: '', description: 'Acesso exclusivo em Executores → Kraken App', descricao: 'Acesso exclusivo em Executores → Kraken App' } : item);
}
