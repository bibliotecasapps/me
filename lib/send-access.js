import { admin } from './supabase.js';
import { originFromReq, clientIp } from './http.js';
import { emailConfigured, sendWelcomeAccessEmail } from './email.js';
import { createHash } from 'node:crypto';

// Envio de instruções pós-pagamento (ou reenvio manual via painel).
// Não gera código nem link mágico: o aluno cria senha e entra com e-mail+senha.
export async function sendAccess(email, req, { purchaseEventId, purchaseExtras = [] } = {}) {
  if (!emailConfigured()) {
    return { status: 503, email_sent: false, error: 'email_not_configured', message: 'Acesso liberado, mas o envio de e-mail não está configurado' };
  }
  const db = admin();
  const nowIso = new Date().toISOString();

  // Cooldown de 1 min para reenvios manuais. Webhook usa idempotencyKey e passa direto.
  if (!purchaseEventId) {
    const since = new Date(Date.now() - 60_000).toISOString();
    const { data: recent, error: recentErr } = await db.from('magic_tokens')
      .select('created_at').eq('email', email).eq('send_status', 'accepted').gte('created_at', since).limit(1);
    if (recentErr) throw recentErr;
    if (recent?.length) {
      return { status: 429, email_sent: false, error: 'resend_cooldown', message: 'Um e-mail já foi enviado há menos de 1 minuto. Aguarde para reenviar' };
    }
  }

  const entryUrl = originFromReq(req);
  const idempotencyKey = purchaseEventId
    ? 'purchase-access/' + createHash('sha256').update(purchaseEventId).digest('hex')
    : undefined;

  const result = await sendWelcomeAccessEmail({ to: email, entryUrl, idempotencyKey, purchaseExtras });
  if (!result.sent) {
    return { status: 502, email_sent: false, error: 'send_failed', message: 'O acesso está liberado, mas o envio falhou. Tente Reenviar e-mail em instantes' };
  }

  // Log de envio em magic_tokens (histórico/cooldown). Token é marcado como já usado.
  try {
    const tokenHash = createHash('sha256').update('welcome:' + (purchaseEventId || `${email}:${Date.now()}`)).digest('hex');
    await db.from('magic_tokens').insert({
      token_hash: tokenHash,
      email,
      code: '000000',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      used_at: nowIso,
      ip: clientIp(req),
      user_agent: String(req.headers['user-agent'] || '').slice(0, 300),
      resend_id: result.id || null,
      send_status: 'accepted',
      sent_at: nowIso
    });
  } catch (err) {
    if (err?.code !== '23505') console.error('[send-access] log_err ' + (err?.code || 'err'));
  }

  return {
    status: 200,
    email_sent: true,
    delivery_status: 'accepted',
    message: 'E-mail de acesso enviado. O serviço aceitou o envio; peça ao aluno para conferir caixa de entrada e spam'
  };
}
