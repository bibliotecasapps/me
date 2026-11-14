import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
let state;
function reset() { state = { authorized: true, active: null, recent: [], writes: [], sends: [], providerStatus: 200, dbError: false }; }
reset();
globalThis.__emailTest = {
  authorized() { return state.authorized; },
  from(table) {
    const q = {
      op: 'select', select() { return this; }, eq() { return this; }, gte() { return this; }, is() { return this; }, gt() { return this; }, limit() { return this; }, single() { return this; },
      insert(value) { this.op = 'insert'; state.writes.push({ table, op: this.op, value }); state.active = value; return this; },
      upsert(value) { this.op = 'upsert'; state.writes.push({ table, op: this.op, value }); return this; },
      update(value) { this.op = 'update'; state.writes.push({ table, op: this.op, value }); return this; },
      delete() { this.op = 'delete'; state.writes.push({ table, op: this.op }); return this; },
      then(resolve, reject) { return Promise.resolve({ error: state.dbError ? { code: 'offline' } : null, data: table === 'authorized_emails' ? { email: 'student@example.com', source: 'manual' } : (this.op === 'select' ? state.recent : null) }).then(resolve, reject); }
    }; return q;
  }
};
registerHooks({ load(url, context, next) {
  if (url.endsWith('/lib/supabase.js')) return { format: 'module', shortCircuit: true, source: 'export function admin(){return globalThis.__emailTest;} export async function isAuthorized(){return globalThis.__emailTest.authorized();}' };
  return next(url, context);
} });
globalThis.fetch = async (url, options) => {
  state.sends.push({ url, body: JSON.parse(options.body) });
  return new Response(JSON.stringify({ id: 'test-provider-id' }), { status: state.providerStatus });
};
process.env.ADMIN_TOKEN = 'admin-test-only-token';
process.env.RESEND_API_KEY = 'test-key-not-real';
process.env.MAIL_FROM = 'Kraken Test <test@example.com>';
process.env.PUBLIC_SITE_URL = 'https://test.example';
const { default: grant } = await import('../handlers/admin/grant.js');
const { default: resend } = await import('../handlers/admin/send-access.js');
async function run(handler, body = {}, authorized = true) {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(value) { this.data = JSON.parse(value); } };
  await handler({ method: 'POST', headers: { ...(authorized ? { 'x-admin-token': process.env.ADMIN_TOKEN } : {}), 'x-forwarded-for': '192.0.2.1' }, body }, res);
  return res;
}
let checks = 0;
function check(value, label) { assert.ok(value, label); checks++; }
let r = await run(resend, { email: 'student@example.com' }, false);
check(r.statusCode === 401 && state.sends.length === 0, 'anonymous cannot send');
r = await run(resend, { email: 'invalid' });
check(r.statusCode === 400 && state.sends.length === 0, 'invalid email rejected');
state.authorized = false;
r = await run(resend, { email: 'student@example.com' });
check(r.statusCode === 403 && state.sends.length === 0, 'revoked or unknown cannot receive credentials');
reset();
r = await run(grant, { email: ' STUDENT@EXAMPLE.COM ', send_email: true });
check(r.statusCode === 200 && r.data.access_granted && r.data.email_sent, 'grant explicitly sends');
check(state.writes[0].table === 'authorized_emails' && state.sends.length === 1, 'grant saved before one provider request');
check(state.sends[0].body.to === 'student@example.com', 'email normalized');
check(state.sends[0].body.html.includes('/auth/callback?token=') && /\d{6}/.test(state.sends[0].body.text), 'message includes link and OTP');
check(state.writes.some(w => w.value?.resend_id === 'test-provider-id'), 'provider id tracked');
check(!JSON.stringify(r.data).includes(state.active.code) && !JSON.stringify(r.data).includes(state.active.token_hash), 'no credentials in response');
reset();
r = await run(grant, { email: 'student@example.com' });
check(r.statusCode === 200 && state.sends.length === 0, 'legacy grant without send flag unchanged');
reset();
r = await run(resend, { email: 'student@example.com' });
check(r.statusCode === 200 && state.sends.length === 1 && !state.writes.some(w => w.table === 'authorized_emails'), 'resend preserves buyer authorization');
reset(); state.providerStatus = 429;
r = await run(grant, { email: 'student@example.com', send_email: true });
check(r.statusCode === 502 && r.data.access_granted && r.data.email_sent === false, 'provider error retains grant and reports failure');
check(state.writes.some(w => w.table === 'magic_tokens' && w.op === 'delete'), 'undelivered token removed');
reset(); state.recent = [{ created_at: new Date().toISOString() }];
r = await run(resend, { email: 'student@example.com' });
check(r.statusCode === 429 && state.sends.length === 0 && !r.data.email_sent, 'cooldown explicit without pretending a new send');
reset(); state.dbError = true;
r = await run(resend, { email: 'student@example.com' });
check(r.statusCode === 500 && state.sends.length === 0, 'storage failure prevents sending');
reset(); delete process.env.RESEND_API_KEY;
r = await run(grant, { email: 'student@example.com', send_email: true });
check(r.statusCode === 503 && r.data.access_granted && !r.data.email_sent && state.sends.length === 0, 'missing provider configuration explicit');
console.log(`${checks} administrative email checks passed (no real email or customer mutation)`);
