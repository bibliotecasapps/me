import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { Readable } from 'node:stream';
import { createHmac } from 'node:crypto';
let rows, sends, providerFailure, grantFailure, checkpointFailure;
function reset() { rows = { payment_events: [], authorized_emails: [], magic_tokens: [] }; sends = []; providerFailure = false; grantFailure = false; checkpointFailure = false; }
reset();
const clone = value => JSON.parse(JSON.stringify(value));
globalThis.__purchaseDb = { from(table) {
  const q = {
    op: 'select', filters: [], value: null, opts: {}, one: false,
    select() { return this; }, eq(key, value) { this.filters.push(row => row[key] === value); return this; },
    gte() { return this; }, limit() { return this; }, maybeSingle() { this.one = true; return this; },
    insert(value) { this.op = 'insert'; this.value = value; return this; },
    upsert(value, opts = {}) { this.op = 'upsert'; this.value = value; this.opts = opts; return this; },
    update(value) { this.op = 'update'; this.value = value; return this; },
    delete() { this.op = 'delete'; return this; },
    then(resolve, reject) {
      let error = null, data = null;
      const target = rows[table];
      const matches = target.filter(row => this.filters.every(filter => filter(row)));
      if (table === 'authorized_emails' && grantFailure && this.op === 'upsert') error = { code: 'simulated_grant_failure' };
      else if (table === 'payment_events' && checkpointFailure && this.op === 'update') error = { code: 'simulated_checkpoint_failure' };
      else if (this.op === 'insert') {
        if (table === 'payment_events' && target.some(row => row.event_id === this.value.event_id)) error = { code: '23505' };
        else target.push(clone(this.value));
      } else if (this.op === 'upsert') {
        const key = this.opts.onConflict || 'email';
        const existing = target.find(row => row[key] === this.value[key]);
        if (!existing) target.push(clone(this.value)); else if (!this.opts.ignoreDuplicates) Object.assign(existing, clone(this.value));
      } else if (this.op === 'update') matches.forEach(row => Object.assign(row, clone(this.value)));
      else if (this.op === 'delete') rows[table] = target.filter(row => !matches.includes(row));
      else data = this.one ? clone(matches[0] || null) : clone(matches);
      return Promise.resolve({ data, error }).then(resolve, reject);
    }
  }; return q;
} };
registerHooks({ load(url, context, next) {
  if (url.endsWith('/lib/supabase.js')) return { format: 'module', shortCircuit: true, source: 'export function admin(){return globalThis.__purchaseDb;}' };
  return next(url, context);
} });
globalThis.fetch = async (url, options) => {
  sends.push({ body: JSON.parse(options.body), key: options.headers['Idempotency-Key'] });
  return new Response(JSON.stringify({ id: 'provider-test-id' }), { status: providerFailure ? 503 : 200 });
};
process.env.BRAVOPAY_WEBHOOK_SECRET = 'test-only-webhook-secret';
process.env.BRAVOPAY_KRAKEN_PRODUCT_IDS = 'product-test';
process.env.SESSION_SECRET = 'test-only-session-secret-long-enough';
process.env.RESEND_API_KEY = 'test-only-api-key';
process.env.MAIL_FROM = 'Test <test@example.com>';
process.env.PUBLIC_SITE_URL = 'https://test.example';
const { default: webhook } = await import('../handlers/webhooks/bravopay.js');
const paid = id => ({ id, type: 'transaction.paid', data: { id: 'tx-' + id, product_id: 'product-test', status: 'PAID', customer: { email: 'buyer@example.com' } } });
async function run(evt, signed = true) {
  const raw = JSON.stringify(evt), t = Math.floor(Date.now() / 1000);
  const req = Readable.from([Buffer.from(raw)]);
  req.method = 'POST'; req.headers = { host: 'test.example', 'x-forwarded-for': '192.0.2.1', ...(signed ? { 'bravopay-signature': `t=${t},v1=${createHmac('sha256', process.env.BRAVOPAY_WEBHOOK_SECRET).update(t + '.' + raw).digest('hex')}` } : {}) };
  const res = { setHeader() {}, end(body) { this.data = JSON.parse(body); } };
  await webhook(req, res); return res;
}
let checks = 0;
function check(value, label) { assert.ok(value, label); checks++; }
let response = await run(paid('unsigned'), false);
check(response.statusCode === 401 && sends.length === 0, 'unsigned payment cannot send or grant');
response = await run({ ...paid('other'), data: { ...paid('other').data, product_id: 'another-product' } });
check(response.statusCode === 200 && sends.length === 0 && rows.authorized_emails.length === 0, 'unrelated product ignored');
reset();
response = await run(paid('paid-1'));
check(response.statusCode === 200 && response.data.email_status === 'accepted', 'paid triggers automatic email');
check(rows.authorized_emails.length === 1 && sends.length === 1, 'one grant and one email');
check(sends[0].body.to === 'buyer@example.com' && sends[0].body.html.includes('/auth/callback?token='), 'buyer receives working access message format');
check(!!sends[0].key && rows.payment_events[0].raw._kraken_delivery.status === 'accepted', 'delivery checkpoint and provider idempotency key recorded');
response = await run(paid('paid-1'));
check(response.data.duplicate === true && sends.length === 1, 'duplicate paid does not resend');
reset(); providerFailure = true;
response = await run(paid('retry-email'));
check(response.statusCode === 503 && rows.authorized_emails.length === 1, 'provider failure retains access and requests webhook retry');
providerFailure = false;
response = await run(paid('retry-email'));
check(response.statusCode === 200 && response.data.retried === true, 'duplicate resumes incomplete email');
check(sends[0].key === sends[1].key && JSON.stringify(sends[0].body) === JSON.stringify(sends[1].body), 'retry uses identical credentials and payload for provider dedup');
check(rows.magic_tokens.length === 1, 'retry does not create extra credential rows');
reset(); grantFailure = true;
response = await run(paid('retry-grant'));
check(response.statusCode === 500 && sends.length === 0, 'grant database error cannot pretend successful access');
grantFailure = false;
response = await run(paid('retry-grant'));
check(response.statusCode === 200 && sends.length === 1, 'failed grant recovers on webhook replay');
reset();
rows.payment_events.push({ event_id: 'old-event', provider: 'bravopay', raw: paid('old-event') });
response = await run(paid('old-event'));
check(response.data.duplicate && sends.length === 0, 'historical replay does not trigger bulk old email');
reset(); providerFailure = true;
await run(paid('revoked-between-retries'));
rows.authorized_emails[0].revoked_at = new Date().toISOString(); providerFailure = false;
response = await run(paid('revoked-between-retries'));
check(response.data.action === 'email_skipped_access_revoked' && sends.length === 1 && !!rows.authorized_emails[0].revoked_at, 'retry cannot reopen refunded buyer');
reset();
await run(paid('before-refund'));
response = await run({ id: 'refund', type: 'transaction.refunded', data: { ...paid('before-refund').data, status: 'REFUNDED' } });
check(response.data.action === 'revoked' && !!rows.authorized_emails[0].revoked_at && sends.length === 1, 'refund revokes without access email');
reset();
response = await run({ id: 'created', type: 'transaction.created', data: paid('created').data });
check(response.data.action === 'recorded' && sends.length === 0, 'unpaid event cannot send access');
console.log(`${checks} purchase email checks passed (simulated payments and provider, no customer changes)`);
