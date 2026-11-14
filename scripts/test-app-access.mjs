import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// Test fixtures only; no production calls, downloads or credential changes.
const buyers = new Set(['buyer@example.com', 'other@example.com']);
let failures = 0, dbError = false;
globalThis.__appTestBuyers = buyers;
globalThis.__appTestDb = { from() {
  const q = { select() { return this; }, eq() { return this; }, gte() { return this; },
    insert(row) { if (!dbError && !row.success) failures++; return this; },
    then(resolve, reject) { return Promise.resolve({ count: failures, error: dbError ? { code: 'offline' } : null }).then(resolve, reject); } };
  return q;
} };
registerHooks({ load(url, context, next) {
  if (url.endsWith('/lib/supabase.js')) return { format: 'module', shortCircuit: true,
    source: 'export function admin(){return globalThis.__appTestDb;} export async function isAuthorized(email){return globalThis.__appTestBuyers.has(email);}' };
  return next(url, context);
} });
process.env.SESSION_SECRET = 'app-test-only-signing-secret-32-chars';
process.env.OWNER_ACCESS_ENABLED = 'true';
process.env.OWNER_ACCESS_CODE = '1234567890123456';
process.env.KRAKEN_APP_ENABLED = 'true';
process.env.KRAKEN_APP_PASSWORD = 'demo-app-password-for-testing';
process.env.KRAKEN_APP_DOWNLOAD_URL = 'https://downloads.example.test/kraken-app.zip';
process.env.KRAKEN_APP_INSTALL_COMMAND = 'kraken --help';
const { default: endpoint } = await import('../handlers/app-access.js');
const { default: logout } = await import('../handlers/logout.js');
const { issueSession, sign } = await import('../lib/session.js');
// Sessão do antigo acesso por código compartilhado (removido). Deve ser sempre recusada.
const issueTempSession = () => { const now = Math.floor(Date.now() / 1000); return sign({ kind: 'temp', iat: now, exp: now + 3600 }); };
const { ownerCookie, isOwner, adminAuthorized } = await import('../lib/owner.js');
const { memberDownloads } = await import('../lib/app-access.js');
const buyer = 'kraken_sess=' + issueSession('buyer@example.com');
const other = 'kraken_sess=' + issueSession('other@example.com');
const owner = ownerCookie().split(';')[0];
let checks = 0;
const check = (value, label) => { assert.ok(value, label); checks++; };
async function run({ cookie = buyer, method = 'GET', body = {}, url = '/api/app-access', origin = 'https://members.example.test', ip = '192.0.2.7' } = {}, handler = endpoint) {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(text = '') { this.body = text; } };
  await handler({ method, body, url, headers: { host: 'members.example.test', origin, cookie, 'x-forwarded-for': ip } }, res);
  return res;
}
const secret = process.env.KRAKEN_APP_PASSWORD;
const download = process.env.KRAKEN_APP_DOWNLOAD_URL;
const action = { method: 'POST', body: { password: secret } };
const denied = await run({ cookie: '', ...action });
check(denied.statusCode === 401, 'knowing the app password cannot replace member login');
check((await run({ cookie: 'kraken_sess=' + issueTempSession(), ...action })).statusCode === 401, 'old shared student sessions cannot unlock paid app');
process.env.TEMP_ACCESS_ENABLED = 'true'; process.env.MEMBERS_ACCESS_CODE = '123456';
check((await run({ cookie: 'kraken_sess=' + issueTempSession(), ...action })).statusCode === 401, 'shared-code sessions stay refused even if the old variables are turned back on');
delete process.env.TEMP_ACCESS_ENABLED; delete process.env.MEMBERS_ACCESS_CODE;
const locked = await run();
check(locked.statusCode === 200 && JSON.parse(locked.body).unlocked === false, 'base buyer starts locked');
check(!locked.body.includes(secret) && !locked.body.includes(download) && !locked.body.includes('kraken --help'), 'locked response reveals neither password nor resources');
const noDownload = await run({ url: '/api/app-access?download=1' });
check(noDownload.statusCode === 403 && !noDownload.headers.Location, 'direct download requires app unlock');
check((await run({ ...action, origin: 'https://untrusted.example.test' })).statusCode === 403, 'cross-site unlock rejected');
check((await run({ ...action, method: 'PUT' })).statusCode === 405, 'unsupported method rejected');
check((await run({ method: 'POST', body: { password: 'wrong' } })).statusCode === 401, 'incorrect app password denied');
const valid = await run(action);
check(valid.statusCode === 200 && JSON.parse(valid.body).unlocked, 'correct app password unlocks an active buyer');
check(!valid.body.includes(secret) && !valid.body.includes(download), 'unlock response uses protected local download endpoint');
check(/HttpOnly; Secure; SameSite=Strict; Path=\/api\/app-access/.test(valid.headers['Set-Cookie']), 'app cookie has restricted scope and secure flags');
const appCookie = valid.headers['Set-Cookie'].split(';')[0];
const unlockedCookie = buyer + '; ' + appCookie;
const resources = await run({ cookie: unlockedCookie });
check(JSON.parse(resources.body).command === 'kraken --help', 'installation command available after unlock');
const actual = await run({ cookie: unlockedCookie, url: '/api/app-access?download=1' });
check(actual.statusCode === 302 && actual.headers.Location === download, 'authorized download reaches configured asset');
check(actual.headers['Cache-Control'].includes('no-store'), 'download redirect cannot be cached publicly');
check((await run({ cookie: other + '; ' + appCookie, url: '/api/app-access?download=1' })).statusCode === 403, 'unlock cannot transfer to another student');
check((await run({ cookie: appCookie, url: '/api/app-access?download=1' })).statusCode === 401, 'app cookie alone is insufficient');
check((await run({ cookie: buyer + '; ' + appCookie + 'tampered', url: '/api/app-access?download=1' })).statusCode === 403, 'tampered app cookie denied');
const appToken = appCookie.split('=')[1];
const relabeled = { headers: { cookie: 'kraken_owner=' + appToken, origin: 'https://members.example.test', host: 'members.example.test', 'x-kraken-admin': '1' } };
check(!isOwner(relabeled) && !adminAuthorized(relabeled), 'app unlock never creates owner or admin privileges');
buyers.delete('buyer@example.com');
check((await run({ cookie: unlockedCookie, url: '/api/app-access?download=1' })).statusCode === 401, 'base membership revocation blocks an existing app cookie');
buyers.add('buyer@example.com');
process.env.KRAKEN_APP_PASSWORD = 'rotated-app-password-for-testing';
check((await run({ cookie: unlockedCookie, url: '/api/app-access?download=1' })).statusCode === 403, 'rotating app password invalidates existing unlocks');
process.env.KRAKEN_APP_PASSWORD = secret;
process.env.KRAKEN_APP_ENABLED = 'false';
check((await run({ cookie: unlockedCookie, url: '/api/app-access?download=1' })).statusCode === 503, 'kill switch blocks existing unlocks');
process.env.KRAKEN_APP_ENABLED = 'true';
process.env.KRAKEN_APP_DOWNLOAD_URL = 'http://downloads.example.test/insecure';
check((await run({ cookie: owner, url: '/api/app-access?download=1' })).statusCode === 503, 'insecure or missing resource does not unlock even for owners');
process.env.KRAKEN_APP_DOWNLOAD_URL = download;
check((await run({ cookie: owner, url: '/api/app-access?download=1' })).statusCode === 302, 'existing owner access includes the app');
const expired = sign({ kind: 'paid_app', subject: 'buyer@example.com', version: 'irrelevant', exp: 1 });
check((await run({ cookie: buyer + '; kraken_app=' + expired, url: '/api/app-access?download=1' })).statusCode === 403, 'expired token denied');
failures = 5;
check((await run(action)).statusCode === 429, 'guess attempts are limited before comparison');
failures = 0; dbError = true;
check((await run(action)).statusCode === 503, 'rate-limit storage outage fails closed');
dbError = false;
check((await run({ ...action, ip: '' })).statusCode === 503, 'missing client IP cannot bypass rate limit');
const relock = await run({ cookie: unlockedCookie, method: 'POST', body: { action: 'lock' } });
check(relock.headers['Set-Cookie'].includes('Path=/api/app-access; Max-Age=0'), 'relock clears only the app cookie');
const out = await run({ method: 'POST' }, logout);
check(out.headers['Set-Cookie'].some(c => c.startsWith('kraken_app=') && c.includes('Max-Age=0')), 'student logout also clears paid app access');
process.env.KRAKEN_APP_DOWNLOAD_URL = 'https://drive.google.com/file/d/examplePaidFile/view?usp=sharing';
const catalog = memberDownloads([{ title: 'old app link', url: 'https://drive.google.com/file/d/examplePaidFile/preview' }, { title: 'skill', url: 'https://example.test/free.md' }]);
check(catalog[0].url === '' && catalog[1].url.endsWith('free.md'), 'paid resource cannot remain exposed through a duplicate legacy link');
console.log(`${checks} paid app access checks passed (no production calls)`);
