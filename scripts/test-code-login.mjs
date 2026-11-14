// Testa a entrada por código (api/auth/code.js) e a proteção dos vídeos (middleware.js).
// Banco e e-mail simulados; nada em produção é tocado.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

let state;
function reset() { state = { failsEmail: 0, failsIp: 0, validCode: '123456', authorized: true, attempts: [], retired: 0 }; }
reset();
globalThis.__codeDb = {
  from(table) {
    const q = {
      table, op: 'select', filters: {},
      select() { return this; }, eq(k, v) { this.filters[k] = v; return this; }, gte() { return this; }, like(k, v) { this.filters[k + '_like'] = v; return this; },
      is() { return this; }, gt() { return this; },
      insert(value) { this.op = 'insert'; state.attempts.push(value); return this; },
      update(value) { this.op = 'update'; this.value = value; return this; },
      then(resolve, reject) {
        let result = { error: null, data: null };
        if (table === 'access_attempts' && this.op === 'select') result.count = this.filters.reason_like ? state.failsIp : state.failsEmail;
        if (table === 'magic_tokens' && this.op === 'update') {
          if (this.filters.code !== undefined) result.data = this.filters.code === state.validCode ? [{ token_hash: 'h' }] : [];
          else state.retired++;
        }
        return Promise.resolve(result).then(resolve, reject);
      }
    };
    return q;
  }
};
registerHooks({ load(url, context, next) {
  if (url.endsWith('/lib/supabase.js')) return { format: 'module', shortCircuit: true, source: 'export function admin(){return globalThis.__codeDb;} export async function isAuthorized(){return true;}' };
  return next(url, context);
} });
process.env.SESSION_SECRET = 'code-login-test-secret-32-characters';
const { default: code } = await import('../handlers/auth/code.js');
const { default: middleware } = await import('../middleware.js');
const { mediaCookie } = await import('../lib/media.js');
const { sign } = await import('../lib/session.js');

async function run(body) {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(v) { this.data = JSON.parse(v); } };
  await code({ method: 'POST', body, headers: { 'x-forwarded-for': '192.0.2.10', 'user-agent': 'test' } }, res);
  return res;
}
let checks = 0;
const check = (ok, label) => { assert.ok(ok, label); checks++; };

let r = await run({ email: 'aluno@example.com', code: '123456' });
check(r.statusCode === 200 && /kraken_sess=/.test(r.headers['Set-Cookie']), 'correct code signs in');
r = await run({ email: 'aluno@example.com', code: '000000' });
check(r.statusCode === 400 && state.attempts.length === 1 && state.attempts[0].success === false, 'wrong code is logged as failure');
check(!state.attempts[0].reason.includes('aluno'), 'attempt log does not store the e-mail in clear text');
reset(); state.failsEmail = 4;
r = await run({ email: 'aluno@example.com', code: '000000' });
check(r.statusCode === 400 && state.retired === 1, 'fifth wrong code cancels the active code');
reset(); state.failsEmail = 5;
r = await run({ email: 'aluno@example.com', code: '123456' });
check(r.statusCode === 429, 'after 5 failures even the right code waits (no guessing)');
reset(); state.failsIp = 20;
r = await run({ email: 'outro@example.com', code: '123456' });
check(r.statusCode === 429, 'one IP cannot try many e-mails');
r = await run({ email: 'x', code: '123456' });
check(r.statusCode === 400, 'invalid e-mail rejected');

const req = cookie => new Request('https://site.test/assets/videos/isaac-01/index.m3u8', { headers: cookie ? { cookie } : {} });
check((await middleware(req()))?.status === 401, 'video blocked without login');
check((await middleware(req('kraken_media=forjado.abc')))?.status === 401, 'forged media cookie blocked');
check((await middleware(req(mediaCookie('aluno@example.com').split(';')[0]))) === undefined, 'logged member can watch');
const now = Math.floor(Date.now() / 1000);
check((await middleware(req('kraken_media=' + sign({ kind: 'media', exp: now - 1 })))) ?.status === 401, 'expired media pass blocked');
check((await middleware(req('kraken_media=' + sign({ kind: 'email', email: 'a@b.c', exp: now + 60 }))))?.status === 401, 'session token cannot be reused as media pass');
check((await middleware(new Request('https://site.test/assets/downloads/kraken-skill-celular-navegador.md')))?.status === 401, 'downloads blocked without login');

console.log(`${checks} code login and media checks passed (simulated database)`);
