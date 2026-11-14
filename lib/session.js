import { createHmac, randomBytes, timingSafeEqual, createHash } from 'node:crypto';

const COOKIE_NAME = 'kraken_sess';
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

function b64urlEncode(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(str) {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  return Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64');
}

function requireSecret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 24) throw new Error('SESSION_SECRET not configured');
  return s;
}

export function sign(payload) {
  const body = b64urlEncode(JSON.stringify(payload));
  const mac = createHmac('sha256', requireSecret()).update(body).digest();
  return `${body}.${b64urlEncode(mac)}`;
}

export function verify(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const mac = createHmac('sha256', requireSecret()).update(body).digest();
  const given = b64urlDecode(sig);
  if (given.length !== mac.length) return null;
  if (!timingSafeEqual(mac, given)) return null;
  try {
    const payload = JSON.parse(b64urlDecode(body).toString('utf8'));
    if (!payload || typeof payload !== 'object') return null;
    if (typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function cookieHeader(token, maxAge = MAX_AGE_SECONDS) {
  const parts = [
    `${COOKIE_NAME}=${token}`,
    'HttpOnly',
    'Secure',
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${maxAge}`
  ];
  return parts.join('; ');
}

export function clearCookieHeader() {
  return `${COOKIE_NAME}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}

export function readSession(req) {
  const raw = req.headers?.cookie;
  if (!raw) return null;
  const target = raw.split(';').map(p => p.trim()).find(p => p.startsWith(COOKIE_NAME + '='));
  if (!target) return null;
  return verify(target.slice(COOKIE_NAME.length + 1));
}

export function issueSession(email) {
  const now = Math.floor(Date.now() / 1000);
  return sign({ kind: 'email', email: email.toLowerCase(), iat: now, exp: now + MAX_AGE_SECONDS });
}

export function hashToken(raw) {
  return createHash('sha256').update(raw).digest('hex');
}

export function randomToken() {
  return b64urlEncode(randomBytes(32));
}

export function randomCode() {
  const n = randomBytes(4).readUInt32BE(0) % 1_000_000;
  return String(n).padStart(6, '0');
}
