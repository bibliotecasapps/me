// Servidor local da Kraken AI — usado pelo iniciar.bat (opção 1).
// Imita a Vercel: arquivos de dist/ com URLs limpas, rotas do vercel.json,
// funções de api/ e o middleware que protege vídeos e downloads.
// Sem login na Vercel. Lê as chaves do arquivo .env.local (copie de .env.example).
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT || 3000);
const DEMO = process.argv.includes('--demo') || process.env.KRAKEN_DEMO === '1';

// ---- Modo demonstração: tudo simulado, nenhuma chave real é lida ----
if (DEMO) {
  Object.assign(process.env, {
    KRAKEN_DEMO: '1',
    SESSION_SECRET: 'demo-only-secret-0123456789-abcdefghij',
    SUPABASE_URL: 'https://demo.invalid', SUPABASE_SERVICE_ROLE_KEY: 'demo',
    BRAVOPAY_API_KEY: 'demo', BRAVOPAY_WEBHOOK_SECRET: 'demo-webhook-secret', BRAVOPAY_KRAKEN_PRODUCT_IDS: 'demo-product', BRAVOPAY_CHECKOUT_PRODUCT_ID: 'demo-product',
    RESEND_API_KEY: 'demo', MAIL_FROM: 'Kraken Demo <demo@kraken.local>',
    OWNER_ACCESS_ENABLED: 'true', OWNER_ACCESS_CODE: '1234567890123456', ADMIN_TOKEN: 'demo-admin-token',
    KRAKEN_APP_ENABLED: 'true', KRAKEN_APP_PASSWORD: 'demo-senha-123', KRAKEN_APP_DOWNLOAD_URL: 'https://example.com/kraken-app-demo', KRAKEN_APP_INSTALL_COMMAND: 'npm install -g kraken-demo'
  });
}

// ---- .env.local ----
const envFile = path.join(ROOT, '.env.local');
if (!DEMO && existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    let value = m[2];
    if (/^".*"$|^'.*'$/.test(value)) value = value.slice(1, -1);
    if (value && !(m[1] in process.env)) process.env[m[1]] = value;
  }
}
process.env.KRAKEN_DEV = '1';
process.env.PUBLIC_SITE_URL ||= `http://localhost:${PORT}`;
if (!process.env.SESSION_SECRET) {
  process.env.SESSION_SECRET = 'dev-only-secret-change-me-0123456789abcdef';
  console.warn('[dev] SESSION_SECRET ausente no .env.local — usando um valor só para testes locais.');
}

const mailbox = [];
if (DEMO) {
  const { demoDb, seedCommunityDemo } = await import(pathToFileURL(path.join(ROOT, 'lib', 'demo-db.js')).href);
  seedCommunityDemo();
  globalThis.__krakenDemoDb = demoDb;
  const { createHmac } = await import('node:crypto');
  const realFetch = globalThis.fetch;
  const txs = new Map();
  const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  // Simula o webhook da BravoPay chamando a função real, com assinatura válida.
  async function fireWebhook(tx) {
    const event = { id: 'evt_' + tx.id, type: 'transaction.paid', data: { ...tx, status: 'PAID', paid_at: new Date().toISOString() } };
    const raw = JSON.stringify(event); const t = Math.floor(Date.now() / 1000);
    const sig = createHmac('sha256', process.env.BRAVOPAY_WEBHOOK_SECRET).update(`${t}.${raw}`).digest('hex');
    await realFetch(`http://localhost:${PORT}/api/webhooks/bravopay`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'bravopay-signature': `t=${t},v1=${sig}` }, body: raw });
  }
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input?.url || input);
    if (url.startsWith('https://bravopay.club/')) {
      if ((init.method || 'GET') === 'POST' && url.endsWith('/transactions')) {
        const body = JSON.parse(init.body);
        const tx = { id: 'demo_tx_' + Date.now().toString(36), status: 'PENDING', amount_cents: body.amount_cents, product_id: body.product_id, customer: body.customer, metadata: body.metadata, pix: { copy_paste: '00020126580014BR.GOV.BCB.PIX-DEMONSTRACAO-NAO-PAGUE-' + body.amount_cents, expires_at: new Date(Date.now() + 1800000).toISOString() } };
        txs.set(tx.id, tx);
        console.log(`\n  [demo] Pix simulado de R$ ${(body.amount_cents / 100).toFixed(2)} para ${body.customer.email}. ${/^pendente/i.test(body.customer.email) ? 'Vai ficar PENDENTE (e-mail começa com "pendente").' : 'Será "pago" em 8 segundos.'}`);
        // E-mail começando com "pendente" simula quem NÃO paga (para testar o lembrete).
        if (!/^pendente/i.test(body.customer.email)) setTimeout(() => { tx.status = 'PAID'; fireWebhook(tx).catch(e => console.error('[demo] webhook', e.message)); }, 8000);
        return reply(tx);
      }
      const id = decodeURIComponent(url.split('/transactions/')[1] || '');
      if (txs.has(id)) return reply(txs.get(id));
      return reply({ data: [], has_more: false });
    }
    if (url.startsWith('https://api.resend.com/emails')) {
      if ((init.method || 'GET') === 'POST') {
        const parsed = JSON.parse(init.body);
        const list = Array.isArray(parsed) ? parsed : [parsed];
        for (const body of list) {
          const code = /código de acesso/i.test(body.subject || '') ? ((String(body.text).match(/\b(\d{6})\b/) || [])[1] || '') : '';
          const link = (String(body.text).match(/https?:\/\/\S*\/api\/email\/unsubscribe\S*/) || [])[0] || '';
          mailbox.unshift({ to: body.to, subject: body.subject, code, link, at: new Date() });
          console.log(`\n  [demo] E-mail para ${body.to}: "${body.subject}"${code ? '  →  CÓDIGO ' + code : ''}`);
        }
        return reply(Array.isArray(parsed) ? { data: list.map((_, i) => ({ id: 'demo_batch_' + i })) } : { id: 'demo_mail_' + mailbox.length });
      }
      return reply({ id: 'demo', last_event: 'delivered', delivered_at: new Date().toISOString() });
    }
    return realFetch(input, init);
  };
}

const DEMO_BANNER = '<div style="position:fixed;left:50%;transform:translateX(-50%);top:8px;z-index:99;background:#ffcf5a;color:#241400;font:600 12px system-ui,sans-serif;padding:7px 14px;border-radius:999px;box-shadow:0 6px 24px #0008">MODO DEMONSTRAÇÃO · nada é cobrado · <a href="/demo" target="_blank" style="color:#241400">ver e-mails e códigos ↗</a></div>';

function demoPage() {
  const e = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const rows = mailbox.map(m => `<tr><td>${m.at.toLocaleTimeString('pt-BR')}</td><td>${e(m.to)}</td><td>${e(m.subject)}${m.link ? ` · <a href="${e(m.link)}" target="_blank">descadastro</a>` : ''}</td><td style="font:700 22px ui-monospace,monospace;letter-spacing:.2em">${m.code}</td></tr>`).join('') || '<tr><td colspan="4">Nenhum e-mail ainda. Compre no checkout ou peça um código na Área do aluno.</td></tr>';
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="4"><title>Demonstração · Kraken</title><style>body{background:#0b0809;color:#eee;font:15px/1.6 system-ui,sans-serif;max-width:760px;margin:40px auto;padding:0 16px}h1{font-size:24px}code{background:#ffffff14;padding:2px 6px;border-radius:5px}table{width:100%;border-collapse:collapse;margin:16px 0}td,th{text-align:left;padding:10px;border-bottom:1px solid #333}a{color:#ffc4d1}.box{border:1px solid #333;border-radius:12px;padding:16px 18px;margin:16px 0;background:#120c10}</style></head><body>
<h1>Modo demonstração</h1><p>Tudo aqui é simulado: nenhum Pix é cobrado, nenhum e-mail sai de verdade e nada é salvo depois que você fechar o servidor.</p>
<h2>Caixa de e-mails (atualiza sozinha)</h2><table><tr><th>Hora</th><th>Para</th><th>Assunto</th><th>Código</th></tr>${rows}</table>
<div class="box"><b>Como testar</b><ol>
<li><a href="/checkout" target="_blank">Checkout</a>: preencha qualquer nome/e-mail, aceite os termos e gere o Pix. Em 8 segundos ele vira "pago" e o código aparece aqui.</li>
<li><a href="/" target="_blank">Área do aluno</a>: use <code>aluno@demo.com</code> (já liberado) ou o e-mail da compra, peça o código e copie daqui.</li>
<li>Senha das contas de teste <code>aluno@demo.com</code> e <code>mentoria@demo.com</code>: <code>demo12345</code>. Quem compra no checkout cria a própria senha na tela de pagamento aprovado.</li>
<li><b>Entrar direto:</b> <a href="/demo/entrar" target="_blank">como aluno comum</a> (sem mentoria) ou <a href="/demo/entrar?como=mentoria" target="_blank">como aluno da mentoria</a>.</li>
<li>Senha do Kraken App (aba Downloads): <code>demo-senha-123</code></li>
<li><a href="/admin" target="_blank">Painel admin</a>: código dos sócios <code>1234567890123456</code>. Em <a href="/admin/conteudo" target="_blank">/admin/conteudo</a> edite aulas, links e executores e use "Avisar alunos".</li>
<li>Lembrete de Pix: compre com um e-mail que comece com <code>pendente</code> (ex.: <code>pendente@teste.com</code>). Esse Pix nunca é pago. Depois clique no botão abaixo: a simulação adianta o relógio em 2 horas.</li>
</ol><form method="POST" action="/demo/lembretes"><button style="padding:10px 16px;border-radius:8px;border:0;background:#8e0710;color:#fff;font:inherit;cursor:pointer">Rodar lembretes de Pix agora</button></form><ol style="display:none">
</ol></div></body></html>`;
}

const vercel = JSON.parse(readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
const { default: middleware, config: mwConfig } = await import(pathToFileURL(path.join(ROOT, 'middleware.js')).href);
const mwPrefixes = (mwConfig?.matcher || []).map(m => m.replace('/:path*', '/'));

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.md': 'text/markdown; charset=utf-8', '.m3u8': 'application/vnd.apple.mpegurl', '.ts': 'video/mp2t', '.m4s': 'video/iso.segment', '.mp4': 'video/mp4' };

async function fileFor(pathname) {
  const clean = path.normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, '');
  const base = path.join(PUBLIC, clean);
  if (!base.startsWith(PUBLIC)) return null;
  for (const candidate of [base, base + '.html', path.join(base, 'index.html')]) {
    try { if ((await stat(candidate)).isFile()) return candidate; } catch {}
  }
  return null;
}

async function runApi(apiPath, req, res) {
  const file = path.join(ROOT, apiPath + '.js');
  if (!file.startsWith(path.join(ROOT, 'api')) || !existsSync(file)) { res.statusCode = 404; return res.end('API não encontrada'); }
  try {
    const mod = await import(pathToFileURL(file).href);
    await mod.default(req, res);
  } catch (err) {
    console.error('[dev] erro em', apiPath, '-', err?.message);
    if (!res.headersSent) { res.statusCode = 500; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); }
    res.end('Erro na função. Confira o terminal e as variáveis do .env.local.');
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  let pathname = url.pathname;
  req.headers['x-forwarded-for'] ||= req.socket.remoteAddress || '127.0.0.1';
  req.headers['x-forwarded-proto'] ||= 'http';

  for (const r of vercel.redirects || []) {
    if (r.source === pathname) { res.statusCode = 302; res.setHeader('Location', r.destination + url.search); return res.end(); }
  }
  if (pathname.endsWith('.html')) { res.statusCode = 308; res.setHeader('Location', pathname.slice(0, -5).replace(/\/index$/, '/') + url.search); return res.end(); }

  if (mwPrefixes.some(prefix => pathname.startsWith(prefix))) {
    const blocked = await middleware(new Request(url, { headers: { cookie: req.headers.cookie || '' } }));
    if (blocked) { res.statusCode = blocked.status; blocked.headers.forEach((v, k) => res.setHeader(k, v)); return res.end(await blocked.text()); }
  }

  if (DEMO && pathname === '/demo/lembretes' && req.method === 'POST') {
    const { runRecovery } = await import(pathToFileURL(path.join(ROOT, 'lib', 'recovery.js')).href);
    const r = await runRecovery({ origin: `http://localhost:${PORT}`, now: Date.now() + 2 * 3600_000 });
    console.log('\n  [demo] Lembretes:', JSON.stringify(r));
    res.statusCode = 303; res.setHeader('Location', '/demo'); return res.end();
  }
  // Atalho do modo demonstração: entra direto como um aluno de teste (só no PC, nunca na Vercel).
  if (DEMO && pathname === '/demo/entrar') {
    const { issueSession, cookieHeader } = await import(pathToFileURL(path.join(ROOT, 'lib', 'session.js')).href);
    const email = url.searchParams.get('como') === 'mentoria' ? 'mentoria@demo.com' : 'aluno@demo.com';
    res.statusCode = 302; res.setHeader('Set-Cookie', cookieHeader(issueSession(email))); res.setHeader('Location', '/members'); return res.end();
  }
  if (DEMO && pathname === '/demo') { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); return res.end(demoPage()); }

  const rewrite = (vercel.rewrites || []).find(r => r.source === pathname);
  if (rewrite) pathname = rewrite.destination;
  if (pathname.startsWith('/api/')) return runApi(pathname.replace(/\/$/, ''), req, res);

  let file = await fileFor(pathname);
  // Demonstração: usa vídeos de exemplo quando a pasta real de vídeos não existe
  if (!file && DEMO && pathname.startsWith('/assets/videos/')) {
    const demoFile = path.join(ROOT, 'scripts', 'demo', 'videos', path.normalize(pathname.slice('/assets/videos/'.length)));
    if (demoFile.startsWith(path.join(ROOT, 'scripts', 'demo')) && existsSync(demoFile)) file = demoFile;
  }
  if (!file) {
    const notFound = await fileFor('/404');
    res.statusCode = 404; res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end(notFound ? await readFile(notFound) : 'Página não encontrada');
  }
  res.setHeader('Content-Type', TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream');
  res.setHeader('Cache-Control', 'no-store');
  let data = await readFile(file);
  if (DEMO && file.endsWith('.html')) data = data.toString('utf8').replace('</body>', DEMO_BANNER + '</body>');
  res.end(data);
});

server.listen(PORT, () => {
  const missing = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'RESEND_API_KEY', 'MAIL_FROM', 'BRAVOPAY_API_KEY'].filter(k => !process.env[k]);
  console.log('');
  if (DEMO) console.log('  >>> MODO DEMONSTRAÇÃO: Pix, e-mail e banco são simulados. Códigos em http://localhost:' + PORT + '/demo');
  console.log('  Kraken AI rodando em  http://localhost:' + PORT);
  console.log('  Checkout:             http://localhost:' + PORT + '/checkout');
  console.log('  Termos / Privacidade: http://localhost:' + PORT + '/termos');
  console.log('');
  if (!DEMO && missing.length) console.log('  Aviso: sem ' + missing.join(', ') + ' no .env.local.\n  As páginas abrem, mas login, Pix e e-mail só funcionam com as chaves.\n');
  console.log('  Para parar: feche esta janela ou aperte Ctrl+C.');
});
