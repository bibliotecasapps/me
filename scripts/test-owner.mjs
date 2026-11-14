import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// In-memory storage only: never contacts production or sends email.
let failures = 0;
let storageError = false;
let writes = [];
globalThis.__ownerTestDb = { from(table) {
  const query = {
    select() { return this; }, eq() { return this; }, gte() { return this; }, is() { return this; },
    order() { return this; }, limit() { return this; },
    insert(value) { writes.push({ table, value }); if (!value.success) failures++; return this; },
    update(value) { writes.push({ table, value }); return this; },
    upsert(value) { writes.push({ table, value }); return this; },
    single() { this.one = true; return this; },
    then(resolve, reject) { return Promise.resolve({ count: failures, error: storageError ? { code: 'offline' } : null, data: table === 'authorized_emails' ? (this.one ? { email: 'test@example.com', source: 'manual' } : []) : null }).then(resolve, reject); }
  }; return query;
} };
registerHooks({ load(url, context, next) {
  if (url.endsWith('/lib/supabase.js')) return { format: 'module', shortCircuit: true, source: 'export function admin(){return globalThis.__ownerTestDb;} export async function isAuthorized(){return false;}' };
  return next(url, context);
} });
process.env.SESSION_SECRET = 'test-only-session-secret-32-characters';
process.env.OWNER_ACCESS_ENABLED = 'true';
process.env.OWNER_ACCESS_CODE = '1234567890123456';
process.env.ADMIN_TOKEN = 'test-only-existing-admin-header';
const { ownerCookie, isOwner, adminAuthorized } = await import('../lib/owner.js');
const { issueSession, sign } = await import('../lib/session.js');
const issueTempSession = () => { const now = Math.floor(Date.now() / 1000); return sign({ kind: 'temp', iat: now, exp: now + 3600 }); };
const { default: login } = await import('../handlers/auth/owner-code.js');
const { default: members } = await import('../handlers/members.js');
const { default: panel } = await import('../handlers/owner-panel.js');
const { default: list } = await import('../handlers/admin/list.js');
const { default: grant } = await import('../handlers/admin/grant.js');
const { default: revoke } = await import('../handlers/admin/revoke.js');
const { default: me } = await import('../handlers/me.js');
const { default: logout } = await import('../handlers/logout.js');
const headers = { host: 'test.example', origin: 'https://test.example', 'x-forwarded-for': '192.0.2.1', 'x-kraken-admin': '1' };
async function run(handler, { method = 'POST', body = {}, cookie = '', extra = {} } = {}) {
  const response = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(body = '') { this.body = body; } };
  await handler({ method, body, headers: { ...headers, cookie, ...extra } }, response);
  return response;
}
let checks = 0;
function check(condition, label) { assert.ok(condition, label); checks++; }
const ok = await run(login, { body: { code: '1234 5678 9012 3456' } });
check(ok.statusCode === 200, 'correct code accepts grouped digits');
const cookie = ok.headers['Set-Cookie'].split(';')[0];
check(/HttpOnly; Secure; SameSite=Strict/.test(ok.headers['Set-Cookie']), 'secure cookie');
check(isOwner({ headers: { cookie } }), 'owner session recognized');
check(!isOwner({ headers: { cookie: cookie + 'tampered' } }), 'tampering rejected');
check(!isOwner({ headers: { cookie: 'kraken_owner=' + sign({ kind: 'owner', version: 'wrong', exp: 1 }) } }), 'expired cookie rejected');
check((await run(me, { cookie })).body.includes('"role":"owner"'), 'owner reported without buyer lookup');
check((await run(members, { method: 'GET', cookie })).body.includes('href="/admin"'), 'owner opens classroom and sees admin link');
check((await run(members, { method: 'GET' })).statusCode === 302, 'anonymous classroom blocked');
check((await run(panel, { method: 'GET', cookie })).body.includes('id="students"'), 'owner panel includes management');
check(!(await run(panel, { method: 'GET' })).body.includes('id="students"'), 'anonymous receives login only');
check((await run(list, { cookie })).statusCode === 200, 'owner may list students');
for (const [label, token] of [['student', issueSession('test@example.com')], ['temporary', issueTempSession()]]) {
  check((await run(list, { cookie: 'kraken_sess=' + token })).statusCode === 401, label + ' cannot administer');
}
check((await run(list, { cookie, extra: { origin: 'https://attacker.example' } })).statusCode === 401, 'cross-origin owner request rejected');
check((await run(list, { cookie, extra: { 'x-kraken-admin': '' } })).statusCode === 401, 'browser requests require custom header');
check(adminAuthorized({ headers: { 'x-admin-token': process.env.ADMIN_TOKEN } }), 'existing admin integration preserved');
for (const handler of [grant, revoke]) {
  check((await run(handler, { body: { email: 'test@example.com' } })).statusCode === 401, 'anonymous cannot mutate');
  const before = writes.length;
  check((await run(handler, { cookie, body: { email: 'test@example.com' } })).statusCode === 200, 'owner mutation succeeds');
  check(writes.length > before, 'owner management reaches mocked storage');
}
check((await run(login, { body: { code: process.env.OWNER_ACCESS_CODE }, extra: { origin: 'https://attacker.example' } })).statusCode === 403, 'cross-origin login rejected');
for (let i = 0; i < 5; i++) check((await run(login, { body: { code: '0000000000000000' } })).statusCode === 401, 'wrong code denied');
check((await run(login, { body: { code: process.env.OWNER_ACCESS_CODE } })).statusCode === 429, 'five failures lock attempts');
failures = 0; storageError = true;
check((await run(login, { body: { code: process.env.OWNER_ACCESS_CODE } })).statusCode === 503, 'storage failure denies login');
storageError = false;
process.env.OWNER_ACCESS_CODE = '6543210987654321';
check(!isOwner({ headers: { cookie } }), 'rotation invalidates existing sessions');
process.env.OWNER_ACCESS_CODE = '1234567890123456';
process.env.OWNER_ACCESS_ENABLED = 'false';
check(!isOwner({ headers: { cookie } }), 'kill switch invalidates existing sessions');
check((await run(login, { body: { code: process.env.OWNER_ACCESS_CODE } })).statusCode === 503, 'disabled owner login rejected');
const loggedOut = await run(logout);
check(loggedOut.headers['Set-Cookie'].every(value => value.includes('Max-Age=0')), 'logout clears student and owner cookies');
check((await run(login, { method: 'DELETE' })).headers['Set-Cookie'].includes('Max-Age=0'), 'owner logout available even disabled');
console.log(`${checks} owner access checks passed (mock storage, no production mutations)`);
