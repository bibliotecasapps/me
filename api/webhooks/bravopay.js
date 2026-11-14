import crypto from 'node:crypto';
import { admin } from '../../lib/supabase.js';
import { sendAccess } from '../../lib/send-access.js';

export const config = { api: { bodyParser: false } };

const TOLERANCE_SEC = 300;
const GRANT_EVENT = 'transaction.paid';
const REVOKE_EVENTS = new Set(['transaction.refunded', 'transaction.chargeback']);

async function readRawBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

function parseSignatureHeader(value) {
  if (typeof value !== 'string' || value.length > 400) return null;
  const parts = {};
  for (const seg of value.split(',')) {
    const idx = seg.indexOf('=');
    if (idx <= 0) continue;
    const k = seg.slice(0, idx).trim();
    const v = seg.slice(idx + 1).trim();
    if (!k || !v) continue;
    parts[k] = v;
  }
  const t = Number(parts.t);
  const v1 = parts.v1;
  if (!Number.isFinite(t) || t <= 0) return null;
  if (!v1 || !/^[0-9a-f]{32,128}$/i.test(v1)) return null;
  return { t, v1 };
}

function verifySignature(rawBody, headerValue, secret) {
  const parsed = parseSignatureHeader(headerValue);
  if (!parsed) return { ok: false, reason: 'malformed_signature' };
  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - parsed.t) > TOLERANCE_SEC) return { ok: false, reason: 'timestamp_out_of_window' };
  const expected = crypto.createHmac('sha256', secret).update(`${parsed.t}.${rawBody}`).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(parsed.v1.toLowerCase(), 'utf8');
  if (a.length !== b.length) return { ok: false, reason: 'signature_mismatch' };
  try {
    if (!crypto.timingSafeEqual(a, b)) return { ok: false, reason: 'signature_mismatch' };
  } catch {
    return { ok: false, reason: 'signature_mismatch' };
  }
  return { ok: true };
}

function respond(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function normalizeEmail(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toLowerCase();
  if (trimmed.length < 5 || trimmed.length > 254) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return null;
  return trimmed;
}

function allowedProducts() {
  return (process.env.BRAVOPAY_KRAKEN_PRODUCT_IDS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return respond(res, 405, { error: 'method_not_allowed' });

  const secret = process.env.BRAVOPAY_WEBHOOK_SECRET;
  if (!secret) {
    console.error('[webhook/bravopay] not_configured');
    return respond(res, 503, { error: 'webhook_not_configured' });
  }

  let rawBody;
  try {
    rawBody = await readRawBody(req);
  } catch {
    return respond(res, 400, { error: 'read_error' });
  }
  if (!rawBody || rawBody.length > 1_048_576) {
    return respond(res, 400, { error: 'invalid_body' });
  }

  const sigHeader = req.headers['bravopay-signature'] || req.headers['x-bravopay-signature'];
  const verification = verifySignature(rawBody, sigHeader, secret);
  if (!verification.ok) {
    // Assinatura malformada ou inválida: 401 limpo, sem erro interno
    console.warn('[webhook/bravopay] rejected ' + verification.reason);
    return respond(res, 401, { error: 'invalid_signature' });
  }

  let evt;
  try { evt = JSON.parse(rawBody); } catch {
    return respond(res, 400, { error: 'invalid_json' });
  }

  const eventId = typeof evt?.id === 'string' ? evt.id.trim() : '';
  const type = typeof evt?.type === 'string' ? evt.type.trim() : '';
  const data = evt?.data || {};
  if (!eventId || !type) return respond(res, 400, { error: 'missing_envelope' });

  const customerEmail = normalizeEmail(data?.customer?.email);
  const productId = typeof data?.product_id === 'string' ? data.product_id.trim() : '';
  const amount = Number.isFinite(data?.amount_cents) ? data.amount_cents : null;

  let supabase;
  try {
    supabase = admin();
  } catch {
    console.error('[webhook/bravopay] supabase_not_configured');
    return respond(res, 503, { error: 'storage_not_configured' });
  }

  // Dedup atômica via UNIQUE (provider, event_id)
  const autoEmail = type === GRANT_EVENT && allowedProducts().includes(productId) && !!customerEmail;
  let eventRecord = autoEmail ? { ...evt, _kraken_delivery: { status: 'pending', version: 1 } } : evt;
  let duplicate = false;
  const insertEvt = await supabase.from('payment_events').insert({
    provider: 'bravopay',
    event_id: eventId,
    email: customerEmail,
    status: typeof data?.status === 'string' ? data.status : type,
    amount_cents: amount,
    raw: eventRecord
  });
  if (insertEvt.error) {
    const code = insertEvt.error.code;
    if (code === '23505') {
      const { data: existing, error: lookupError } = await supabase.from('payment_events')
        .select('raw').eq('provider', 'bravopay').eq('event_id', eventId).maybeSingle();
      if (lookupError || !existing) return respond(res, 503, { error: 'event_lookup_failed' });
      if (!existing.raw?._kraken_delivery || existing.raw._kraken_delivery.status === 'accepted') return respond(res, 200, { ok: true, duplicate: true });
      // Never reinterpret a repeated event ID with a different signed payload.
      const { _kraken_delivery, ...original } = existing.raw;
      if (JSON.stringify(original) !== JSON.stringify(evt)) return respond(res, 409, { error: 'event_payload_conflict' });
      eventRecord = existing.raw;
      duplicate = true;
    } else {
      console.error('[webhook/bravopay] insert_err ' + (code || 'unknown'));
      return respond(res, 500, { error: 'server_error' });
    }
  }

  // Filtra para produtos Kraken configurados
  const allow = allowedProducts();
  if (!allow.length) {
    console.warn('[webhook/bravopay] no_product_filter_configured');
    return respond(res, 200, { ok: true, ignored: 'no_product_filter' });
  }
  if (!productId || !allow.includes(productId)) {
    return respond(res, 200, { ok: true, ignored: 'not_kraken_product', product_id: productId || null });
  }
  if (!customerEmail) {
    return respond(res, 200, { ok: true, ignored: 'no_customer_email' });
  }

  try {
    if (type === GRANT_EVENT) {
      // Marca a tentativa como paga (evita lembrete). Nunca bloqueia a liberação do acesso.
      if (typeof data?.id === 'string') {
        try {
          const { error: attemptError } = await supabase.from('checkout_attempts').update({ status: 'paid', paid_at: new Date().toISOString() }).eq('tx_id', data.id);
          if (attemptError) console.warn('[webhook/bravopay] attempt_update ' + (attemptError.code || ''));
        } catch { console.warn('[webhook/bravopay] attempt_update_failed'); }
      }
      if (!eventRecord._kraken_delivery?.granted) {
      const { error: grantError } = await supabase.from('authorized_emails').upsert({
        email: customerEmail,
        source: 'bravopay',
        external_id: typeof data?.id === 'string' ? data.id : eventId,
        granted_by: 'bravopay',
        granted_at: new Date().toISOString(),
        revoked_at: null,
        notes: `product_id=${productId}`
      }, { onConflict: 'email' });
      if (grantError) throw grantError;
      eventRecord._kraken_delivery = { ...eventRecord._kraken_delivery, granted: true };
      const { error: checkpointError } = await supabase.from('payment_events').update({ raw: eventRecord }).eq('provider', 'bravopay').eq('event_id', eventId);
      if (checkpointError) throw checkpointError;
      }
      // A retry must never re-open an entitlement revoked after this payment.
      const { data: entitlement, error: accessError } = await supabase.from('authorized_emails')
        .select('revoked_at').eq('email', customerEmail).maybeSingle();
      if (accessError) throw accessError;
      if (!entitlement || entitlement.revoked_at) return respond(res, 200, { ok: true, action: 'email_skipped_access_revoked' });
      const purchaseExtras = data.metadata?.origin === 'liberty_checkout_v1' && typeof data.metadata?.extras === 'string' ? data.metadata.extras.split(',') : [];
      const result = await sendAccess(customerEmail, req, { purchaseEventId: eventId, purchaseExtras });
      if (!result.email_sent) return respond(res, 503, { ok: false, action: 'granted', error: 'access_email_pending' });
      eventRecord._kraken_delivery = { ...eventRecord._kraken_delivery, status: 'accepted', accepted_at: new Date().toISOString() };
      const { error: sentError } = await supabase.from('payment_events').update({ raw: eventRecord }).eq('provider', 'bravopay').eq('event_id', eventId);
      if (sentError) throw sentError;
      return respond(res, 200, { ok: true, action: 'granted', email_status: 'accepted', ...(duplicate ? { retried: true } : {}) });
    }
    if (REVOKE_EVENTS.has(type)) {
      // Só revoga se o grant foi via BravoPay — grants manuais ficam intactos
      const { error: revokeError } = await supabase.from('authorized_emails')
        .update({ revoked_at: new Date().toISOString() })
        .eq('email', customerEmail)
        .eq('source', 'bravopay');
      if (revokeError) throw revokeError;
      return respond(res, 200, { ok: true, action: 'revoked' });
    }
    // outros eventos (created, expired, failed, receipt_uploaded, withdrawal.*): só armazena
    return respond(res, 200, { ok: true, action: 'recorded' });
  } catch (err) {
    console.error('[webhook/bravopay] handle_err ' + (err?.code || err?.name || 'error'));
    return respond(res, 500, { error: 'server_error' });
  }
}
