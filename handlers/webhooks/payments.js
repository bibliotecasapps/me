// Aviso de pagamento do checkout externo (Getfy em checkout.iasemtravas.com).
// URL para colar no painel da Getfy:  https://SEU-SITE/api/webhooks/payments?token=SEU_TOKEN
// O token é a variável PAYMENT_WEBHOOK_SECRET da Vercel.
//
// Pago      → libera o e-mail, guarda o pedido (para a mentoria de R$ 250+) e manda o e-mail de acesso com o WhatsApp.
// Estornado → revoga o acesso dado por este checkout (acessos manuais ficam intactos).
import { admin } from '../../lib/supabase.js';
import { sendAccess } from '../../lib/send-access.js';
import { cleanName, saveProfileName } from '../../lib/community.js';
import { webhookSecrets, verifySignature, normalizePaymentEvent } from '../../lib/payment-event.js';

export const config = { api: { bodyParser: false } };
const PROVIDER = 'getfy';

async function readRawBody(req, limit = 64 * 1024) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Buffer.from(req.body);
  if (req.body && typeof req.body === 'object') return Buffer.from(JSON.stringify(req.body));
  const chunks = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > limit) return null; chunks.push(chunk); }
  return Buffer.concat(chunks);
}
function respond(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}
const minCents = () => { const n = Number(process.env.PAYMENT_MIN_AMOUNT_CENTS); return Number.isInteger(n) && n > 0 ? n : 5000; };

export default async function handler(req, res) {
  if (req.method !== 'POST') return respond(res, 405, { error: 'method_not_allowed' });
  const secrets = webhookSecrets();
  if (!secrets.length) return respond(res, 503, { error: 'webhook_not_configured', message: 'Defina PAYMENT_WEBHOOK_SECRET na Vercel.' });

  const buffer = await readRawBody(req);
  if (!buffer) return respond(res, 413, { error: 'payload_too_large' });
  const url = new URL(req.url, 'http://local');
  if (!verifySignature(req.headers || {}, buffer, secrets, url.searchParams.get('token'))) {
    console.warn('[webhook/payments] invalid_signature');
    return respond(res, 401, { error: 'invalid_signature' });
  }
  let body;
  try { body = JSON.parse(buffer.toString('utf8')); } catch { return respond(res, 400, { error: 'invalid_json' }); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return respond(res, 400, { error: 'invalid_body' });
  if (body.test === true || body.payload?.test === true) return respond(res, 200, { ok: true, ignored: 'test_event' });

  const event = normalizePaymentEvent(body, buffer);
  if (!event.status) return respond(res, 200, { ok: true, ignored: 'status_unknown' });
  if (!event.email) return respond(res, 400, { error: 'missing_email' });

  let db;
  try { db = admin(); } catch { return respond(res, 503, { error: 'storage_not_configured' }); }

  // Registro único por evento: se a Getfy reenviar o mesmo aviso, não libera nem manda e-mail de novo.
  const amount = event.amounts.find(c => c >= minCents()) ?? event.amounts[0] ?? null;
  const record = { provider: PROVIDER, event_id: event.eventId, email: event.email, status: event.status, amount_cents: amount, raw: body };
  const insert = await db.from('payment_events').insert(record);
  let alreadyDelivered = false;
  if (insert.error) {
    if (insert.error.code !== '23505') { console.error('[webhook/payments] insert_err ' + (insert.error.code || '')); return respond(res, 500, { error: 'server_error' }); }
    const { data: existing } = await db.from('payment_events').select('raw').eq('provider', PROVIDER).eq('event_id', event.eventId).maybeSingle();
    alreadyDelivered = existing?.raw?._kraken_delivery === 'sent';
    if (alreadyDelivered || event.status !== 'paid') return respond(res, 200, { ok: true, duplicate: true });
  }

  try {
    if (event.status === 'paid') {
      if (event.amounts.length && !event.amounts.some(c => c >= minCents())) {
        console.warn('[webhook/payments] amount_below_minimum');
        return respond(res, 200, { ok: true, ignored: 'amount_below_minimum' });
      }
      const { data: current } = await db.from('authorized_emails').select('revoked_at, source').eq('email', event.email).maybeSingle();
      // Um acesso revogado à mão pela equipe não é reaberto por um aviso repetido.
      if (current?.revoked_at && current.source !== PROVIDER) return respond(res, 200, { ok: true, action: 'skipped_revoked' });
      const { error: grantError } = await db.from('authorized_emails').upsert({
        email: event.email, source: PROVIDER, external_id: event.orderId, granted_by: PROVIDER,
        granted_at: new Date().toISOString(), revoked_at: null, notes: 'checkout externo'
      }, { onConflict: 'email' });
      if (grantError) throw grantError;
      // Pedido pago: alimenta a mentoria automática (R$ 250+) e o painel de pedidos.
      const tx = `${PROVIDER}:${event.orderId || event.eventId}`;
      const { error: orderError } = await db.from('checkout_attempts').upsert({
        tx_id: tx, email: event.email, name: event.name || event.email, amount_cents: amount || 0,
        items: PROVIDER, status: 'paid', created_at: new Date().toISOString(), paid_at: new Date().toISOString()
      }, { onConflict: 'tx_id' });
      if (orderError) console.warn('[webhook/payments] order_save ' + (orderError.code || ''));
      const name = cleanName(event.name?.split(/\s+/)[0]);
      if (name) { try { await saveProfileName(event.email, name); } catch {} }

      const sent = await sendAccess(event.email, req, { purchaseEventId: `${PROVIDER}:${event.eventId}` });
      if (!sent.email_sent) return respond(res, 503, { ok: false, action: 'granted', error: 'access_email_pending' }); // a Getfy tenta de novo
      await db.from('payment_events').update({ raw: { ...body, _kraken_delivery: 'sent' } }).eq('provider', PROVIDER).eq('event_id', event.eventId);
      return respond(res, 200, { ok: true, action: 'granted', email: 'sent' });
    }
    if (event.status === 'refunded' || event.status === 'chargeback') {
      const { error } = await db.from('authorized_emails').update({ revoked_at: new Date().toISOString() }).eq('email', event.email).eq('source', PROVIDER);
      if (error) throw error;
      return respond(res, 200, { ok: true, action: 'revoked' });
    }
    return respond(res, 200, { ok: true, action: 'recorded', status: event.status });
  } catch (err) {
    console.error('[webhook/payments] ' + (err?.code || err?.name || 'error'));
    return respond(res, 500, { error: 'server_error' });
  }
}
