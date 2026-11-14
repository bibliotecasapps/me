// Testa: aviso de pagamento do checkout externo (Getfy). Banco simulado e Resend falso; nada em produção.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ load(url, context, next) {
  if (url.endsWith('/lib/supabase.js')) return { format: 'module', shortCircuit: true, source: "import { demoDb } from './demo-db.js'; export function admin(){return demoDb;} export async function isAuthorized(e){const {data}=await demoDb.from('authorized_emails').select('email').eq('email',e).is('revoked_at',null).maybeSingle(); return !!data;}" };
  return next(url, context);
} });
Object.assign(process.env, { SESSION_SECRET: 'getfy-test-secret-32-characters-long', RESEND_API_KEY: 'test', MAIL_FROM: 'Kraken <acesso@site.test>', PAYMENT_WEBHOOK_SECRET: 'token-getfy-123', PUBLIC_SITE_URL: 'https://site.test' });
const sent = [];
globalThis.fetch = async (url, init) => { sent.push(JSON.parse(init.body)); return new Response(JSON.stringify({ id: 'mail_' + sent.length }), { status: 200 }); };
const { demoDb } = await import('../lib/demo-db.js');
const { default: hook } = await import('../handlers/webhooks/payments.js');
const { mentoriaAccess } = await import('../lib/community.js');
let checks = 0; const check = (c, m) => { assert.ok(c, m); checks++; };
async function call(payload, { token = 'token-getfy-123', headers = {} } = {}) {
  const raw = Buffer.from(JSON.stringify(payload));
  const req = { method: 'POST', url: '/api/webhooks/payments' + (token ? '?token=' + token : ''), headers: { 'content-type': 'application/json', host: 'site.test', ...headers }, body: raw };
  let status = 0, out = '';
  const res = { statusCode: 200, setHeader() {}, end(b) { status = this.statusCode; out = b; } };
  await hook(req, res); return { status, data: JSON.parse(out) };
}
const T = demoDb._tables;
const paid = { event: 'order.paid', data: { id: 'ord_1', status: 'paid', amount: '297.00', customer: { name: 'Ana Souza', email: 'Ana@Cliente.com' } } };

check((await call(paid, { token: 'errado' })).status === 401, 'wrong token is rejected');
check((await call(paid, { token: '' })).status === 401, 'missing token is rejected');
let r = await call(paid);
check(r.status === 200 && r.data.action === 'granted', 'paid order grants access');
check(T.authorized_emails.some(a => a.email === 'ana@cliente.com' && !a.revoked_at && a.source === 'getfy'), 'e-mail is authorized (lowercased)');
check(sent.length === 1 && sent[0].to === 'ana@cliente.com' && /chat\.whatsapp\.com/.test(sent[0].html), 'welcome e-mail goes out with the WhatsApp group');
check(T.member_profiles.find(p => p.email === 'ana@cliente.com')?.display_name === 'Ana', 'buyer first name becomes the chat name');
check((await mentoriaAccess('ana@cliente.com')).allowed, 'R$ 297 purchase opens the mentoria');
r = await call(paid);
check(r.data.duplicate === true && sent.length === 1, 'repeated notice does not send a second e-mail');

r = await call({ data: { id: 'ord_2', status: 'approved', total: '50,00', customer: { email: 'bia@cliente.com' } } });
check(r.data.action === 'granted' && !(await mentoriaAccess('bia@cliente.com')).allowed, 'R$ 50 purchase gets access without mentoria');
r = await call({ data: { id: 'ord_3', status: 'paid', amount: '10.00', customer: { email: 'barato@cliente.com' } } });
check(r.data.ignored === 'amount_below_minimum' && !T.authorized_emails.some(a => a.email === 'barato@cliente.com'), 'amount below the minimum is ignored');
r = await call({ data: { id: 'ord_4', status: 'pending', customer: { email: 'pend@cliente.com' } } });
check(r.data.action === 'recorded' && !T.authorized_emails.some(a => a.email === 'pend@cliente.com'), 'pending Pix does not grant access');
r = await call({ data: { id: 'ord_1', status: 'refunded', customer: { email: 'ana@cliente.com' } } });
check(r.data.action === 'revoked' && T.authorized_emails.find(a => a.email === 'ana@cliente.com').revoked_at, 'refund revokes the access');
T.authorized_emails.push({ email: 'manual@cliente.com', source: 'manual', revoked_at: null });
await call({ data: { id: 'ord_9', status: 'chargeback', customer: { email: 'manual@cliente.com' } } });
check(!T.authorized_emails.find(a => a.email === 'manual@cliente.com').revoked_at, 'manual grants are never revoked by the checkout');
check((await call({ test: true })).data.ignored === 'test_event', 'test events from the panel are ignored');
check((await call({ data: { id: 'x', status: 'paid' } })).status === 400, 'paid notice without e-mail is rejected');
console.log(`${checks} external checkout (Getfy) checks passed (simulated database, fake e-mail)`);
