import { admin } from '../../lib/supabase.js';
import { html, readJson } from '../../lib/http.js';
import { readUnsubscribeToken } from '../../lib/unsubscribe.js';

const page = (title, body) => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} · Kraken AI</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#050405;color:#eceaf1;font:15px/1.6 system-ui,sans-serif;padding:24px}main{max-width:420px;text-align:center;background:#0b0809;border:1px solid #2b1a20;border-radius:16px;padding:32px 26px}button{margin-top:14px;padding:13px 22px;border-radius:999px;border:0;background:#8e0710;color:#fff;font:600 14px system-ui;cursor:pointer}a{color:#f1c3d2}</style></head><body><main><h1 style="font-size:21px">${title}</h1>${body}</main></body></html>`;

// GET mostra a confirmação (evita descadastro por pré-visualização de links).
// POST confirma — inclusive o "cancelar inscrição" de um clique do Gmail/Outlook.
export default async function handler(req, res) {
  const url = new URL(req.url, 'https://x');
  const token = url.searchParams.get('t') || '';
  const email = readUnsubscribeToken(token);
  if (!email) return html(res, 400, page('Link inválido', '<p>Este link de descadastro expirou ou está incompleto.</p>'));
  if (req.method === 'GET') {
    return html(res, 200, page('Parar de receber e-mails?', `<p>Não enviaremos mais lembretes nem avisos de aulas novas para <strong>${email.replace(/</g, '&lt;')}</strong>. E-mails com código de acesso continuam chegando quando você pedir.</p><form method="POST" action="/api/email/unsubscribe?t=${encodeURIComponent(token)}"><button type="submit">Confirmar descadastro</button></form>`));
  }
  if (req.method !== 'POST') return html(res, 405, page('Método não permitido', ''));
  await readJson(req).catch(() => ({}));
  try {
    const { error } = await admin().from('email_optout').upsert({ email, created_at: new Date().toISOString() }, { onConflict: 'email', ignoreDuplicates: true });
    if (error) throw error;
    return html(res, 200, page('Pronto', `<p>Você não vai mais receber lembretes nem avisos de aulas. <a href="/">Voltar</a></p>`));
  } catch {
    return html(res, 503, page('Tente de novo', '<p>Não foi possível concluir agora. Tente novamente em instantes.</p>'));
  }
}
