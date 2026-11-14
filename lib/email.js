import { whatsappGroupUrl } from './links.js';

export function emailConfigured() {
  return !!(process.env.RESEND_API_KEY && process.env.MAIL_FROM);
}

// E-mail enviado após o pagamento confirmado — instruções para criar senha.
export async function sendWelcomeAccessEmail({ to, entryUrl, idempotencyKey, purchaseExtras = [] }) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;
  if (!apiKey || !from) {
    console.warn('[email] not_configured');
    return { sent: false, reason: 'not_configured' };
  }
  const subject = 'Pagamento aprovado — crie sua senha de acesso à Kraken AI';
  const origin = new URL(entryUrl).origin;
  const createUrl = `${origin}/?criar=1&email=${encodeURIComponent(to)}`;
  const group = whatsappGroupUrl();
  const extraTitles = { desktop: 'Kraken Desktop .exe — em breve, data a anunciar', remote: 'Instalação remota + Grupo Network — combine com o atendimento', network: 'Grupo Network — combine a entrada com o atendimento' };
  const extras = [...new Set(purchaseExtras)].filter(id => Object.hasOwn(extraTitles, id)).map(id => extraTitles[id]);
  const orderHtml = extras.length ? '<p style="color:#c2bcc8;font-size:13px;line-height:1.8;margin:22px 0 0"><strong>Adicionais do seu pedido</strong><br>' + extras.join('<br>') + '</p>' : '';
  const textBody = [
    'Oi,',
    '',
    'Pagamento aprovado! Seu acesso vitalício à Kraken AI está liberado.',
    '',
    `1. Abra ${createUrl}`,
    '2. Toque em "Criar conta" e use este mesmo e-mail da compra',
    '3. Escolha uma senha — nas próximas vezes é só entrar com e-mail e senha',
    ...(group ? ['', `Entre também no grupo do WhatsApp dos alunos: ${group}`] : []),
    '',
    `Já criou? Entre em ${origin}`,
    ...(extras.length ? ['', 'Adicionais do seu pedido:', ...extras] : []),
    '',
    'Se não foi você quem comprou, pode ignorar este e-mail.',
    `Termos de Uso: ${origin}/termos · Privacidade: ${origin}/privacidade`
  ].join('\n');
  const htmlBody = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#050405;color:#f6f6f8;font-family:system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:32px 16px">
<div style="max-width:520px;margin:0 auto;background:#0b0809;border:1px solid #241518;border-radius:16px;padding:32px 28px">
<p style="letter-spacing:.2em;font-size:11px;color:#b3909b;margin:0 0 16px">KRAKEN AI</p>
<h1 style="font-size:22px;margin:0 0 10px;color:#eceaf1">Pagamento aprovado. Bem-vindo!</h1>
<p style="color:#c2bcc8;line-height:1.55;margin:0 0 22px">Seu acesso vitalício à Kraken AI está liberado. Toque em <strong>Criar conta</strong>, coloque seu nome, use <strong>este mesmo e-mail da compra</strong> e escolha uma senha. Nas próximas vezes é só entrar com e-mail e senha.</p>
<p style="margin:0 0 22px;text-align:center"><a href="${createUrl}" style="display:inline-block;padding:14px 24px;background:#8e0710;color:#fff;border-radius:999px;text-decoration:none;font-weight:600;letter-spacing:.06em">CRIAR MINHA CONTA →</a></p>
${group ? `<div style="margin:0 0 22px;padding:18px;border:1px solid #1f5c3a;border-radius:12px;background:#0b1a12;text-align:center"><p style="color:#c9ead6;font-size:14px;line-height:1.5;margin:0 0 12px"><strong>Grupo dos alunos no WhatsApp</strong><br>Avisos, aulas novas e ajuda da comunidade.</p><a href="${group}" style="display:inline-block;padding:12px 22px;background:#25d366;color:#05250f;border-radius:999px;text-decoration:none;font-weight:700">Entrar no grupo do WhatsApp</a></div>` : ''}
<p style="color:#938996;font-size:13px;line-height:1.5;text-align:center">Já criou sua conta? <a href="${origin}" style="color:#eceaf1">Entre pela área do aluno</a></p>
${orderHtml}
<hr style="border:none;border-top:1px solid #1b1216;margin:26px 0">
<p style="color:#6b636f;font-size:12px;line-height:1.6;margin:0">Se não foi você quem comprou, pode ignorar este e-mail.</p>
<p style="color:#5a525d;font-size:11px;line-height:1.6;margin:14px 0 0"><a href="${origin}/termos" style="color:#7d7380">Termos de Uso</a> · <a href="${origin}/privacidade" style="color:#7d7380">Privacidade</a></p>
</div></body></html>`;

  let resp;
  try {
    resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json', ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
      body: JSON.stringify({ from, to, subject, text: textBody, html: htmlBody })
    });
  } catch {
    console.error('[email] network_error');
    return { sent: false, reason: 'network_error' };
  }
  if (!resp.ok) {
    console.error('[email] provider_status=' + resp.status);
    return { sent: false, reason: 'provider_error', status: resp.status };
  }
  try {
    const data = await resp.json();
    return { sent: true, id: typeof data?.id === 'string' ? data.id : null };
  } catch {
    return { sent: true, id: null };
  }
}

// E-mail de redefinição de senha — link uso único, 30 minutos.
export async function sendPasswordResetEmail({ to, link }) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;
  if (!apiKey || !from) {
    console.warn('[email] not_configured');
    return { sent: false, reason: 'not_configured' };
  }
  const origin = new URL(link).origin;
  const subject = 'Redefinir senha da Kraken AI';
  const textBody = [
    'Oi,',
    '',
    'Você pediu para redefinir sua senha da Kraken AI.',
    '',
    `Abra este link para criar uma senha nova: ${link}`,
    'O link vale 30 minutos e serve para um único uso.',
    '',
    'Se não foi você, pode ignorar — sua senha atual continua valendo.',
    `Termos de Uso: ${origin}/termos · Privacidade: ${origin}/privacidade`
  ].join('\n');
  const htmlBody = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#050405;color:#f6f6f8;font-family:system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:32px 16px">
<div style="max-width:520px;margin:0 auto;background:#0b0809;border:1px solid #241518;border-radius:16px;padding:32px 28px">
<p style="letter-spacing:.2em;font-size:11px;color:#b3909b;margin:0 0 16px">KRAKEN AI</p>
<h1 style="font-size:22px;margin:0 0 10px;color:#eceaf1">Redefinir sua senha</h1>
<p style="color:#c2bcc8;line-height:1.55;margin:0 0 22px">Você pediu para criar uma nova senha da Kraken AI. Clique no botão abaixo — o link vale 30 minutos.</p>
<p style="margin:0 0 22px;text-align:center"><a href="${link}" style="display:inline-block;padding:14px 24px;background:#8e0710;color:#fff;border-radius:999px;text-decoration:none;font-weight:600;letter-spacing:.06em">CRIAR NOVA SENHA →</a></p>
<p style="color:#938996;font-size:12px;line-height:1.6;text-align:center;margin:0">Ou copie e cole: <br><a href="${link}" style="color:#eceaf1;word-break:break-all">${link}</a></p>
<hr style="border:none;border-top:1px solid #1b1216;margin:26px 0">
<p style="color:#6b636f;font-size:12px;line-height:1.6;margin:0">Se não foi você quem pediu, pode ignorar: sua senha atual continua valendo.</p>
<p style="color:#5a525d;font-size:11px;line-height:1.6;margin:14px 0 0"><a href="${origin}/termos" style="color:#7d7380">Termos de Uso</a> · <a href="${origin}/privacidade" style="color:#7d7380">Privacidade</a></p>
</div></body></html>`;

  let resp;
  try {
    resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to, subject, text: textBody, html: htmlBody })
    });
  } catch {
    console.error('[email] network_error');
    return { sent: false, reason: 'network_error' };
  }
  if (!resp.ok) {
    console.error('[email] provider_status=' + resp.status);
    return { sent: false, reason: 'provider_error', status: resp.status };
  }
  try {
    const data = await resp.json();
    return { sent: true, id: typeof data?.id === 'string' ? data.id : null };
  } catch {
    return { sent: true, id: null };
  }
}

export async function sendMagicLinkEmail({ to, link, code, idempotencyKey, purchaseExtras = [], welcome = false }) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;
  if (!apiKey || !from) {
    console.warn('[email] not_configured');
    return { sent: false, reason: 'not_configured' };
  }
  const subject = welcome ? 'Bem-vindo à Kraken AI! Seu código de acesso' : 'Seu código de acesso Kraken AI';
  const origin = new URL(link).origin;
  const entryUrl = `${origin}/?step=code&email=${encodeURIComponent(to)}`;
  const extraTitles = { desktop: 'Kraken Desktop .exe — em breve, data a anunciar', remote: 'Instalação remota + Grupo Network — combine com o atendimento', network: 'Grupo Network — combine a entrada com o atendimento' };
  const extras = [...new Set(purchaseExtras)].filter(id => Object.hasOwn(extraTitles, id)).map(id => extraTitles[id]);
  const orderHtml = extras.length ? '<p style="color:#c2bcc8;font-size:13px;line-height:1.8;margin:22px 0 0"><strong>Adicionais do seu pedido</strong><br>' + extras.join('<br>') + '</p>' : '';
  const textBody = [
    'Oi,',
    '',
    ...(welcome ? ['Pagamento aprovado! Seu acesso vitalício à Kraken AI está liberado.', ''] : []),
    `Seu código de acesso à Kraken AI é: ${code}`,
    '',
    `Para entrar, abra ${entryUrl} , confirme seu e-mail e digite o código.`,
    'O código vale por 15 minutos e serve para um único acesso.',
    '',
    'Prefere entrar direto? Use este link no mesmo aparelho:',
    link,
    '',
    `Código expirou? Peça outro em ${origin} usando o e-mail da compra.`,
    ...(extras.length ? ['', 'Adicionais do seu pedido:', ...extras] : []),
    '',
    'Se não foi você quem pediu, ignore este e-mail. Ninguém entra sem o código.',
    `Termos de Uso: ${origin}/termos · Privacidade: ${origin}/privacidade`
  ].join('\n');
  const spaced = String(code).split('').join(' ');
  const htmlBody = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#050405;color:#f6f6f8;font-family:system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:32px 16px">
<div style="max-width:520px;margin:0 auto;background:#0b0809;border:1px solid #241518;border-radius:16px;padding:32px 28px">
<p style="letter-spacing:.2em;font-size:11px;color:#b3909b;margin:0 0 16px">KRAKEN AI</p>
<h1 style="font-size:22px;margin:0 0 10px;color:#eceaf1">${welcome ? 'Pagamento aprovado. Bem-vindo!' : 'Seu código de acesso'}</h1>
<p style="color:#c2bcc8;line-height:1.55;margin:0 0 22px">${welcome ? 'Seu acesso vitalício à Kraken AI está liberado. Digite o código abaixo para entrar. Comece pela aba <strong>Aulas → Comece por aqui</strong>.' : 'Digite este código na página de entrada, junto com o seu e-mail. Ele vale por 15 minutos.'}</p>
<div style="text-align:center;background:#140d10;border:1px solid #3a1d26;border-radius:14px;padding:22px 10px;margin:0 0 22px">
<div style="font:700 34px/1 ui-monospace,Consolas,Menlo,monospace;letter-spacing:.32em;color:#ffffff">${spaced}</div>
</div>
<p style="margin:0 0 10px;text-align:center"><a href="${entryUrl}" style="display:inline-block;padding:14px 24px;background:#8e0710;color:#fff;border-radius:999px;text-decoration:none;font-weight:600;letter-spacing:.06em">ABRIR A PÁGINA DE ENTRADA →</a></p>
<p style="color:#938996;font-size:12px;line-height:1.6;text-align:center;margin:0">ou <a href="${link}" style="color:#eceaf1">entre direto por este link</a> (uso único, no mesmo aparelho)</p>
${orderHtml}
<hr style="border:none;border-top:1px solid #1b1216;margin:26px 0">
<p style="color:#6b636f;font-size:12px;line-height:1.6;margin:0">Código expirou? <a href="${origin}" style="color:#b9a9b4">Peça outro aqui</a> com o e-mail da compra. Se não foi você quem pediu, ignore este e-mail: ninguém entra sem o código.</p>
<p style="color:#5a525d;font-size:11px;line-height:1.6;margin:14px 0 0"><a href="${origin}/termos" style="color:#7d7380">Termos de Uso</a> · <a href="${origin}/privacidade" style="color:#7d7380">Privacidade</a></p>
</div></body></html>`;

  let resp;
  try {
    resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json', ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
      body: JSON.stringify({ from, to, subject, text: textBody, html: htmlBody })
    });
  } catch (err) {
    console.error('[email] network_error');
    return { sent: false, reason: 'network_error' };
  }
  if (!resp.ok) {
    console.error('[email] provider_status=' + resp.status);
    return { sent: false, reason: 'provider_error', status: resp.status };
  }
  try {
    const data = await resp.json();
    const id = typeof data?.id === 'string' ? data.id : null;
    return { sent: true, id };
  } catch {
    return { sent: true, id: null };
  }
}

export async function getResendEmailStatus(id) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || !id) return null;
  try {
    const resp = await fetch(`https://api.resend.com/emails/${encodeURIComponent(id)}`, {
      headers: { 'Authorization': `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(8000)
    });
    if (!resp.ok) return { error: `resend_${resp.status}` };
    const data = await resp.json();
    return {
      id: data?.id,
      last_event: data?.last_event,
      created_at: data?.created_at,
      bounced_at: data?.bounced_at || null,
      complained_at: data?.complained_at || null,
      delivered_at: data?.delivered_at || null,
      opened_at: data?.opened_at || null
    };
  } catch {
    return { error: 'network' };
  }
}

// ---------- E-mails de comunicação (lembrete de Pix e aviso de aula nova) ----------
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function layout({ title, bodyHtml, button, origin, unsubscribeUrl }) {
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#050405;color:#f6f6f8;font-family:system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:32px 16px">
<div style="max-width:520px;margin:0 auto;background:#0b0809;border:1px solid #241518;border-radius:16px;padding:32px 28px">
<p style="letter-spacing:.2em;font-size:11px;color:#b3909b;margin:0 0 16px">KRAKEN AI</p>
<h1 style="font-size:22px;margin:0 0 12px;color:#eceaf1">${esc(title)}</h1>
${bodyHtml}
${button ? `<p style="margin:24px 0 8px;text-align:center"><a href="${esc(button.url)}" style="display:inline-block;padding:14px 24px;background:#8e0710;color:#fff;border-radius:999px;text-decoration:none;font-weight:600;letter-spacing:.04em">${esc(button.label)}</a></p>` : ''}
<hr style="border:none;border-top:1px solid #1b1216;margin:26px 0">
<p style="color:#5a525d;font-size:11px;line-height:1.6;margin:0">Você recebeu este e-mail porque informou este endereço na Kraken AI. <a href="${esc(unsubscribeUrl)}" style="color:#7d7380">Não quero mais receber estes e-mails</a> · <a href="${esc(origin)}/privacidade" style="color:#7d7380">Privacidade</a></p>
</div></body></html>`;
}

function message({ to, subject, title, paragraphs, button, origin, unsubscribeUrl }) {
  const bodyHtml = paragraphs.map(p => `<p style="color:#c2bcc8;line-height:1.6;margin:0 0 12px">${esc(p)}</p>`).join('');
  const text = [...paragraphs, ...(button ? ['', `${button.label}: ${button.url}`] : []), '', `Não quer mais receber? ${unsubscribeUrl}`].join('\n');
  return {
    from: process.env.MAIL_FROM, to, subject, text,
    html: layout({ title, bodyHtml, button, origin, unsubscribeUrl }),
    headers: { 'List-Unsubscribe': `<${unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }
  };
}

async function resendPost(path, body, idempotencyKey) {
  if (!emailConfigured()) return { ok: false, reason: 'not_configured' };
  try {
    const r = await fetch('https://api.resend.com' + path, {
      method: 'POST', signal: AbortSignal.timeout(15000),
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json', ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
      body: JSON.stringify(body)
    });
    if (!r.ok) return { ok: false, reason: 'provider_error', status: r.status };
    return { ok: true, data: await r.json().catch(() => ({})) };
  } catch { return { ok: false, reason: 'network_error' }; }
}

export function recoveryEmail({ to, name, checkoutUrl, origin, unsubscribeUrl }) {
  const first = String(name || '').trim().split(/\s+/)[0];
  return message({
    to, origin, unsubscribeUrl,
    subject: 'Seu Pix da Kraken AI não foi concluído',
    title: first ? `${first}, seu acesso ficou pendente` : 'Seu acesso ficou pendente',
    paragraphs: [
      'Você gerou um Pix para a Kraken AI, mas o pagamento não foi concluído e o código expirou.',
      'Se ainda quiser entrar, é só gerar um novo Pix. O acesso é vitalício por R$ 50, com garantia de 7 dias.',
      'Se já pagou ou desistiu, pode ignorar esta mensagem. Este é o único lembrete.'
    ],
    button: { label: 'GERAR NOVO PIX →', url: checkoutUrl }
  });
}

export function lessonEmail({ to, lesson, trilha, origin, unsubscribeUrl }) {
  return message({
    to, origin, unsubscribeUrl,
    subject: `Aula nova na Kraken AI: ${lesson.titulo}`,
    title: 'Tem aula nova para você',
    paragraphs: [
      `Acabamos de publicar "${lesson.titulo}"${trilha ? ` na trilha ${trilha}` : ''}${lesson.duracao ? ` (${lesson.duracao})` : ''}.`,
      ...(lesson.descricao ? [lesson.descricao] : []),
      'Ela já está na aba Aulas da sua área de membros. Se pedir um código, use o e-mail da compra.'
    ],
    button: { label: 'ASSISTIR AGORA →', url: `${origin}/members#aulas` }
  });
}

export async function sendOne(email, idempotencyKey) {
  const r = await resendPost('/emails', email, idempotencyKey);
  return { sent: r.ok, reason: r.reason, id: r.data?.id || null };
}

// Até 100 e-mails por chamada (limite do Resend).
export async function sendBatch(emails, idempotencyKey) {
  let sent = 0, failed = 0;
  for (let i = 0; i < emails.length; i += 100) {
    const chunk = emails.slice(i, i + 100);
    const r = await resendPost('/emails/batch', chunk, idempotencyKey ? `${idempotencyKey}/${i}` : undefined);
    if (r.ok) sent += chunk.length; else failed += chunk.length;
  }
  return { sent, failed };
}
