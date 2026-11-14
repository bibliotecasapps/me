// Testa "Esqueci minha senha" com muitos alunos e com aluno antigo sem senha (banco falso, e-mail falso).
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ load(url, context, next) {
  if (url.endsWith('/lib/supabase.js')) return { format: 'module', shortCircuit: true, source: "export function admin(){return globalThis.__db;} export async function isAuthorized(e){return globalThis.__paid.has(e);}" };
  return next(url, context);
} });
Object.assign(process.env, { SESSION_SECRET: 'reset-test-secret-32-characters-long!', RESEND_API_KEY: 'test', MAIL_FROM: 'Kraken <acesso@site.test>', PUBLIC_SITE_URL: 'https://site.test' });
const sent = [];
globalThis.fetch = async (url, init) => { sent.push(JSON.parse(init.body)); return new Response(JSON.stringify({ id: 'mail_' + sent.length }), { status: 200 }); };

const users = Array.from({ length: 2500 }, (_, i) => ({ id: 'u' + i, email: `aluno${i}@x.test` }));
const tokens = []; let passwordSet = null; let created = null;
function table(name) {
  const q = { _f: [], _op: 'select', _row: null,
    select() { return q; }, insert(row) { if (name === 'password_reset_tokens') tokens.push({ ...row, used_at: null }); return Promise.resolve({ error: null }); },
    update(v) { q._op = 'update'; q._row = v; return q; }, delete() { q._op = 'delete'; return q; },
    eq(k, v) { q._f.push(r => r[k] === v); return q; }, is(k, v) { q._f.push(r => (r[k] ?? null) === v); return q; },
    gt(k, v) { q._f.push(r => r[k] > v); return q; }, gte() { return q; },
    then(ok, bad) {
      let rows = name === 'password_reset_tokens' ? tokens.filter(r => q._f.every(f => f(r))) : [];
      if (q._op === 'update') rows.forEach(r => Object.assign(r, q._row));
      return Promise.resolve({ data: rows, error: null, count: 0 }).then(ok, bad);
    } };
  return q;
}
globalThis.__db = { from: table, auth: { admin: {
  async listUsers({ page, perPage }) { return { data: { users: users.slice((page - 1) * perPage, page * perPage) }, error: null }; },
  async updateUserById(id, { password }) { passwordSet = { id, password }; return { error: null }; },
  async createUser(u) { created = u; return { data: { user: { id: 'novo' } }, error: null }; } } } };
globalThis.__paid = new Set(['aluno2400@x.test', 'antigo@x.test']);

const { default: request } = await import('../handlers/auth/password-reset-request.js');
const { default: confirm } = await import('../handlers/auth/password-reset-confirm.js');
function call(handler, body) {
  return new Promise(resolve => {
    const req = { method: 'POST', headers: { host: 'site.test', 'x-forwarded-proto': 'https', 'content-type': 'application/json' }, body,
      socket: { remoteAddress: '1.2.3.4' }, [Symbol.asyncIterator]: async function* () { yield Buffer.from(JSON.stringify(body)); } };
    const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(t) { resolve({ status: this.statusCode, body: JSON.parse(t || '{}'), headers: this.headers }); },
      writeHead(s, h) { this.statusCode = s; Object.assign(this.headers, h || {}); return this; } };
    handler(req, res);
  });
}
const tokenFrom = mail => decodeURIComponent((mail.html || mail.text).match(/reset=([^"&\s<]+)/)[1]);
let n = 0;

// 1. Aluno depois da posição 50 recebe o link e troca a senha.
let r = await call(request, { email: 'aluno2400@x.test' });
assert.equal(r.status, 200); assert.equal(sent.length, 1); n++;
r = await call(confirm, { token: tokenFrom(sent[0]), password: 'novaSenha123' });
assert.equal(r.status, 200); assert.equal(passwordSet.id, 'u2400'); n++;

// 2. Aluno antigo que comprou mas nunca criou senha: recebe link e a conta é criada.
r = await call(request, { email: 'antigo@x.test' });
assert.equal(r.status, 200); assert.equal(sent.length, 2); n++;
r = await call(confirm, { token: tokenFrom(sent[1]), password: 'primeiraSenha1' });
assert.equal(r.status, 200); assert.equal(created.email, 'antigo@x.test'); assert.equal(created.email_confirm, true); n++;

// 3. E-mail sem compra e sem conta: resposta igual, nenhum e-mail sai.
r = await call(request, { email: 'ninguem@x.test' });
assert.equal(r.status, 200); assert.equal(sent.length, 2); n++;

// 4. Link usado não funciona de novo.
r = await call(confirm, { token: tokenFrom(sent[0]), password: 'outraSenha123' });
assert.equal(r.status, 400); n++;

console.log(`${n} password reset checks passed (fake database, fake e-mail)`);
