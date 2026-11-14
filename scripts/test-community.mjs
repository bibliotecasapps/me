// Testa: chat da Comunidade e da Mentoria (quem pode ver, quem pode escrever, nomes e e-mails escondidos).
// Usa o banco simulado (lib/demo-db.js). Nada em produção é tocado.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

registerHooks({ load(url, context, next) {
  if (url.endsWith('/lib/supabase.js')) return { format: 'module', shortCircuit: true, source: "import { demoDb } from './demo-db.js'; export function admin(){return demoDb;} export async function isAuthorized(e){const {data}=await demoDb.from('authorized_emails').select('email').eq('email',e).is('revoked_at',null).maybeSingle(); return !!data;}" };
  return next(url, context);
} });
Object.assign(process.env, { SESSION_SECRET: 'community-test-secret-32-characters', OWNER_ACCESS_ENABLED: 'true', OWNER_ACCESS_CODE: '1234567890123456', ADMIN_TOKEN: 'admin-test-token' });

const { demoDb } = await import('../lib/demo-db.js');
const { issueSession, cookieHeader } = await import('../lib/session.js');
const { ownerCookie } = await import('../lib/owner.js');
const { default: chat } = await import('../handlers/chat.js');
const { default: mentoria } = await import('../handlers/admin/mentoria.js');
const { cleanName, defaultName } = await import('../lib/community.js');

let checks = 0;
const check = (cond, msg) => { assert.ok(cond, msg); checks++; };
const T = demoDb._tables;
T.authorized_emails.push({ email: 'ana@aluno.com', revoked_at: null }, { email: 'bia@aluno.com', revoked_at: null }, { email: 'rev@aluno.com', revoked_at: '2026-01-01T00:00:00Z' });
T.checkout_attempts.push({ tx_id: 't1', email: 'bia@aluno.com', amount_cents: 30000, status: 'paid' }, { tx_id: 't2', email: 'ana@aluno.com', amount_cents: 5000, status: 'paid' }, { tx_id: 't3', email: 'ana@aluno.com', amount_cents: 30000, status: 'pending' });

const cookieOf = email => cookieHeader(issueSession(email)).split(';')[0];
const ownerOf = () => ownerCookie().split(';')[0];
async function call(handler, { method = 'GET', url = '/api/chat', cookie = '', body, origin = 'https://site.test', headers = {} } = {}) {
  const req = { method, url, headers: { cookie, host: 'site.test', origin, ...headers }, body };
  let status = 0, payload = '';
  const res = { statusCode: 200, setHeader() {}, end(b) { status = this.statusCode; payload = b; } };
  await handler(req, res);
  return { status, data: JSON.parse(payload || '{}') };
}
const ana = cookieOf('ana@aluno.com'), bia = cookieOf('bia@aluno.com');

check((await call(chat, { url: '/api/chat?room=geral' })).status === 401, 'visitor without login cannot read the chat');
check((await call(chat, { url: '/api/chat?room=geral', cookie: cookieOf('rev@aluno.com') })).status === 401, 'revoked student cannot read the chat');
check((await call(chat, { url: '/api/chat?room=geral', cookie: ana })).status === 200, 'student reads the community');
let r = await call(chat, { url: '/api/chat?room=mentoria', cookie: ana });
check(r.status === 403 && r.data.me.mentoria === false, 'cheap or unpaid purchase does not open the mentoria');
r = await call(chat, { url: '/api/chat?room=mentoria', cookie: bia });
check(r.status === 200 && r.data.me.mentoria === true, 'paid R$ 250+ plan opens the mentoria automatically');

r = await call(chat, { method: 'POST', cookie: ana, body: { action: 'send', room: 'mentoria', body: 'oi' } });
check(r.status === 403, 'student without mentoria cannot write there');
r = await call(chat, { method: 'POST', cookie: ana, body: { action: 'send', room: 'geral', body: '  Olá turma  ' } });
check(r.status === 200, 'student writes in the community');
check((await call(chat, { method: 'POST', cookie: ana, body: { action: 'send', room: 'geral', body: 'spam' } })).status === 429, 'flood protection blocks a second message right away');
check((await call(chat, { method: 'POST', cookie: bia, body: { action: 'send', room: 'geral', body: '   ' } })).status === 400, 'empty message is rejected');
check((await call(chat, { method: 'POST', cookie: bia, origin: 'https://evil.test', body: { action: 'send', room: 'geral', body: 'x' } })).status === 403, 'other sites cannot post as the student');

r = await call(chat, { url: '/api/chat?room=geral', cookie: bia });
const msg = r.data.messages.find(m => m.body === 'Olá turma');
check(msg && msg.name === 'Ana' && !('email' in msg) && msg.mine === false, 'other students see the name, never the e-mail');
r = await call(chat, { url: '/api/chat?room=geral', cookie: ana });
check(r.data.messages.find(m => m.body === 'Olá turma').mine === true, 'author sees the message as theirs');

check(cleanName('a@b.com') === null && cleanName('x') === null && cleanName('  Ana   Paula ') === 'Ana Paula', 'names cannot be an e-mail or too short');
check(defaultName('joao.silva99@gmail.com') === 'Joao', 'default name comes from the e-mail without exposing it');
r = await call(chat, { method: 'POST', cookie: ana, body: { action: 'name', name: 'Aninha' } });
check(r.status === 200 && (await call(chat, { url: '/api/chat?room=geral', cookie: ana })).data.me.name === 'Aninha', 'student changes the chat name');

const owner = ownerOf();
r = await call(chat, { url: '/api/chat?room=mentoria', cookie: owner });
check(r.status === 200 && r.data.me.owner, 'owner reads the mentoria');
r = await call(chat, { url: '/api/chat?room=geral', cookie: owner });
check(r.data.messages.some(m => m.email === 'ana@aluno.com'), 'owner sees the e-mail for support');
check((await call(chat, { method: 'POST', cookie: ana, body: { action: 'delete', id: msg.id } })).status === 403, 'student cannot delete messages');
check((await call(chat, { method: 'POST', cookie: owner, body: { action: 'delete', id: msg.id } })).status === 200, 'owner deletes a message');
check(!(await call(chat, { url: '/api/chat?room=geral', cookie: bia })).data.messages.some(m => m.id === msg.id), 'deleted message disappears for everyone');
r = await call(chat, { method: 'POST', cookie: owner, body: { action: 'send', room: 'mentoria', body: 'Bem-vindos' } });
check(r.status === 200 && T.chat_messages.find(m => m.id === r.data.id).staff === true, 'owner messages are marked as staff');

const adminHeaders = { 'x-admin-token': 'admin-test-token' };
check((await call(mentoria, { url: '/api/admin/mentoria', cookie: ana })).status === 401, 'students cannot open the mentoria admin');
r = await call(mentoria, { method: 'POST', url: '/api/admin/mentoria', headers: adminHeaders, body: { action: 'grant', email: 'ana@aluno.com' } });
check(r.status === 200 && (await call(chat, { url: '/api/chat?room=mentoria', cookie: ana })).status === 200, 'owner grants the mentoria by hand');
r = await call(mentoria, { method: 'POST', url: '/api/admin/mentoria', headers: adminHeaders, body: { action: 'revoke', email: 'bia@aluno.com' } });
check((await call(chat, { url: '/api/chat?room=mentoria', cookie: bia })).status === 403, 'owner can block a paid student from the mentoria');
r = await call(mentoria, { url: '/api/admin/mentoria', headers: adminHeaders });
check(r.data.members.length === 2 && r.data.members.find(m => m.email === 'bia@aluno.com').ativo === false, 'admin list shows granted and blocked students');

console.log(`${checks} community and mentoria checks passed (simulated database)`);
