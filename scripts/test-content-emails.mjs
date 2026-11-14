// Testa: validação do conteúdo do painel, lembrete de Pix não pago, descadastro e aviso de aula.
// Usa o banco simulado (lib/demo-db.js) e um Resend falso. Nada em produção é tocado.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

registerHooks({ load(url, context, next) {
  if (url.endsWith('/lib/supabase.js')) return { format: 'module', shortCircuit: true, source: "import { demoDb } from './demo-db.js'; export function admin(){return demoDb;} export async function isAuthorized(e){const {data}=await demoDb.from('authorized_emails').select('email').eq('email',e).is('revoked_at',null).maybeSingle(); return !!data;}" };
  return next(url, context);
} });
Object.assign(process.env, { SESSION_SECRET: 'content-test-secret-32-characters-long', RESEND_API_KEY: 'test', MAIL_FROM: 'Test <t@example.com>', ADMIN_TOKEN: 'admin-test-token', CRON_SECRET: 'cron-test-secret', PUBLIC_SITE_URL: 'https://site.test' });
const sent = [];
globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init.body);
  (Array.isArray(body) ? body : [body]).forEach(b => sent.push({ url: String(url), ...b }));
  return new Response(JSON.stringify(Array.isArray(body) ? { data: [] } : { id: 'x' }), { status: 200 });
};
const { demoDb } = await import('../lib/demo-db.js');
const { validateContent, defaultContent, loadContent } = await import('../lib/content-store.js');
const { runRecovery } = await import('../lib/recovery.js');
const { unsubscribeUrl, readUnsubscribeToken } = await import('../lib/unsubscribe.js');
const { default: contentApi } = await import('../handlers/admin/content.js');
const { default: notify } = await import('../handlers/admin/notify-lesson.js');
const { default: cron } = await import('../handlers/cron/recovery.js');
const { default: unsub } = await import('../handlers/email/unsubscribe.js');

let checks = 0; const check = (ok, label) => { assert.ok(ok, label); checks++; };
const call = async (handler, { method = 'GET', url = '/', body, headers = {} } = {}) => {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(v) { this.raw = v; try { this.data = JSON.parse(v); } catch {} } };
  await handler({ method, url, body, headers: { host: 'site.test', ...headers } }, res);
  return res;
};
const adminH = { 'x-admin-token': 'admin-test-token' };

// ---- validação ----
const base = defaultContent();
check(validateContent(base).aulas.length === base.aulas.length, 'default content is valid');
const bad = defaultContent(); bad.links[0].itens[0].url = 'javascript:alert(1)';
assert.throws(() => validateContent(bad), /https:\/\//); checks++;
const dup = defaultContent(); dup.aulas[1].itens[0].id = dup.aulas[0].itens[0].id;
assert.throws(() => validateContent(dup), /repetido/); checks++;
const reserved = defaultContent(); reserved.links.push({ id: 'executores', titulo: 'x', itens: [] });
assert.throws(() => validateContent(reserved), /reservado/); checks++;

// ---- API de conteúdo ----
check((await call(contentApi)).statusCode === 401, 'content API requires admin');
const edited = defaultContent(); edited.aulas[0].itens.push({ id: 'aula-nova', titulo: 'Aula nova', src: 'assets/videos/nova/index.m3u8', novo: true });
let r = await call(contentApi, { method: 'PUT', body: { content: edited }, headers: adminH });
check(r.statusCode === 200, 'admin saves content');
check((await loadContent()).content.aulas[0].itens.some(i => i.id === 'aula-nova'), 'members area reads saved content');
r = await call(contentApi, { method: 'PUT', body: { content: bad }, headers: adminH });
check(r.statusCode === 400 && /https/.test(r.data.message), 'invalid content explains the field');

// ---- aviso de aula ----
demoDb._tables.authorized_emails.push({ email: 'b@aluno.com', revoked_at: null }, { email: 'c@aluno.com', revoked_at: '2026-01-01T00:00:00Z' }, { email: 'd@aluno.com', revoked_at: null });
demoDb._tables.email_optout.push({ email: 'd@aluno.com' }, { email: 'sair@x.com' });
r = await call(notify, { url: '/api/admin/notify-lesson?lessonId=aula-nova', headers: adminH });
check(r.data.recipients === 2, 'notice goes to active, subscribed students only (revoked and opted-out skipped)');
sent.length = 0;
r = await call(notify, { method: 'POST', body: { lessonId: 'aula-nova', confirm: true }, headers: adminH });
check(r.statusCode === 200 && sent.length === 2 && sent.every(m => /Aula nova/.test(m.subject) && m.headers['List-Unsubscribe']), 'lesson e-mail sent with unsubscribe header');
check(!!(await loadContent()).content.aulas[0].itens.find(i => i.id === 'aula-nova').avisadoEm, 'notice date saved on the lesson');
r = await call(notify, { method: 'POST', body: { lessonId: 'principal' }, headers: adminH });
check(r.statusCode === 400, 'notice needs explicit confirmation');

// ---- lembrete de Pix ----
const now = Date.now(); const ago = h => new Date(now - h * 3600_000).toISOString();
demoDb._tables.checkout_attempts.push(
  { tx_id: 't1', email: 'pendente@x.com', name: 'Maria Silva', status: 'pending', created_at: ago(3), reminder_sent_at: null },
  { tx_id: 't2', email: 'aluno@demo.com', name: 'Aluno', status: 'pending', created_at: ago(3), reminder_sent_at: null },
  { tx_id: 't3', email: 'recente@x.com', name: 'R', status: 'pending', created_at: ago(0.2), reminder_sent_at: null },
  { tx_id: 't4', email: 'velho@x.com', name: 'V', status: 'pending', created_at: ago(72), reminder_sent_at: null },
  { tx_id: 't5', email: 'pagou@x.com', name: 'P', status: 'pending', created_at: ago(5), reminder_sent_at: null },
  { tx_id: 't6', email: 'pagou@x.com', name: 'P', status: 'paid', created_at: ago(4), reminder_sent_at: null },
  { tx_id: 't7', email: 'sair@x.com', name: 'D', status: 'pending', created_at: ago(2), reminder_sent_at: null }
);
sent.length = 0;
check((await call(cron, { headers: { authorization: 'Bearer errado' } })).statusCode === 401, 'cron rejects wrong secret');
r = await call(cron, { headers: { authorization: 'Bearer cron-test-secret' } });
check(r.statusCode === 200 && r.data.sent === 1 && sent.length === 1 && sent[0].to === 'pendente@x.com', 'only the eligible unpaid buyer gets a reminder');
check(/Maria/.test(sent[0].subject + sent[0].html) && /pix_pendente/.test(sent[0].html), 'reminder is personal and tracks the campaign');
check(r.data.skipped_student === 1 && r.data.skipped_paid_later === 1 && r.data.skipped_optout === 1, 'students, later buyers and opted-out are skipped');
sent.length = 0;
r = await call(cron, { headers: { authorization: 'Bearer cron-test-secret' } });
check(r.data.sent === 0 && sent.length === 0, 'reminder is never sent twice');

// ---- descadastro ----
const link = unsubscribeUrl('https://site.test', 'Novo@X.com');
check(readUnsubscribeToken(new URL(link).searchParams.get('t')) === 'novo@x.com', 'unsubscribe link carries signed e-mail');
const path = link.replace('https://site.test', '');
r = await call(unsub, { url: path });
check(r.statusCode === 200 && !demoDb._tables.email_optout.some(o => o.email === 'novo@x.com'), 'opening the link only asks for confirmation');
r = await call(unsub, { method: 'POST', url: path, body: {} });
check(r.statusCode === 200 && demoDb._tables.email_optout.some(o => o.email === 'novo@x.com'), 'confirming unsubscribes');
check((await call(unsub, { url: '/api/email/unsubscribe?t=forjado' })).statusCode === 400, 'forged unsubscribe link rejected');

console.log(`${checks} content, notice, reminder and unsubscribe checks passed (simulated database)`);
