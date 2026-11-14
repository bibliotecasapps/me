// Lê o aviso de pagamento de checkouts externos (Getfy e parecidos), que mandam o JSON em formatos diferentes.
// Adaptado do projeto kraken (GitHub awvp9531-glitch/kraken): procura e-mail, status, valor e id
// em vários nomes de campo, dentro de "data", "payload", "customer" etc.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

export function webhookSecrets() {
  return [process.env.PAYMENT_WEBHOOK_SECRET, process.env.PAYMENT_WEBHOOK_TOKEN]
    .flatMap(v => String(v || '').split(',')).map(v => v.trim()).filter(v => v.length >= 8);
}

// Aceita token direto (cabeçalho, Bearer ou ?token=) ou assinatura HMAC-SHA256 do corpo.
export function verifySignature(headers, buffer, secrets, queryToken) {
  if (!secrets.length) return false;
  const direct = [headers['x-webhook-token'], String(headers.authorization || '').replace(/^Bearer\s+/i, ''), queryToken]
    .map(v => String(v || '').trim()).filter(Boolean);
  if (direct.some(c => secrets.some(s => safeEqual(c, s)))) return true;
  const provided = ['x-webhook-signature', 'x-getfy-signature', 'x-signature', 'x-hub-signature-256', 'x-payment-signature']
    .flatMap(name => String(headers[name] || '').split(',').map(p => p.trim()).filter(Boolean));
  for (const secret of secrets) {
    const hex = createHmac('sha256', secret).update(buffer).digest('hex');
    const b64 = createHmac('sha256', secret).update(buffer).digest('base64');
    for (const c of provided) { const clean = c.replace(/^sha256=/i, ''); if (safeEqual(clean, hex) || safeEqual(clean, b64)) return true; }
  }
  return false;
}

function findKey(source, key) {
  if (!source || typeof source !== 'object') return undefined;
  if (source[key] !== undefined) return source[key];
  const lower = key.toLowerCase();
  for (const name of Object.keys(source)) if (name.toLowerCase() === lower) return source[name];
  return undefined;
}
function candidates(body) {
  const list = [body];
  const push = v => { if (v && typeof v === 'object' && !Array.isArray(v) && !list.includes(v)) list.push(v); };
  const keys = ['payload', 'data', 'payment', 'transaction', 'order', 'purchase', 'checkout', 'charge', 'sale', 'customer', 'buyer', 'payer', 'client'];
  for (const k of keys) push(findKey(body, k));
  for (const root of ['payload', 'data']) { const r = findKey(body, root); if (r && typeof r === 'object' && !Array.isArray(r)) for (const k of keys) push(findKey(r, k)); }
  return list;
}
function first(list, keys) {
  for (const s of list) for (const k of keys) { const v = findKey(s, k); if (v !== undefined && v !== null && v !== '') return v; }
  return null;
}
export function mapStatus(value) {
  if (typeof value !== 'string') return null;
  const n = value.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[\s.-]+/g, '_');
  if (!n) return null;
  if (n.includes('chargeback')) return 'chargeback';
  if (/(refund|reembols|devoluc|devolvid|estorn)/.test(n)) return 'refunded';
  if (/(cancel|abandon)/.test(n)) return 'cancelled';
  if (/(expire|expirad|vencid)/.test(n)) return 'expired';
  if (/(fail|falh|recusad|declin|reject|negad|error)/.test(n)) return 'failed';
  if (/(paid|approved|aprovad|pago|confirmad|complet|succeed|success|authoriz|concluid)/.test(n)) return 'paid';
  if (/(pending|aguard|process|waiting|created|open)/.test(n)) return 'pending';
  return null;
}
function status(list) {
  for (const k of ['status', 'payment_status', 'paymentStatus', 'state', 'situacao', 'situação']) { const s = mapStatus(first(list, [k])); if (s) return s; }
  for (const k of ['event_type', 'eventType', 'event', 'type', 'action']) { const s = mapStatus(first(list, [k])); if (s) return s; }
  return null;
}
// Valor: "297.00" ou "297,00" vira 29700 centavos; inteiro sem vírgula usa PAYMENT_AMOUNT_UNIT (cents|reais) ou tenta os dois.
export function amountCandidates(value) {
  if (value === null || value === undefined || typeof value === 'object') return [];
  const raw = String(value).trim().replace(/\s+/g, '');
  if (!/^\d{1,9}([.,]\d{1,2})?$/.test(raw)) return [];
  const norm = raw.replace(',', '.'); const num = Number(norm);
  if (!Number.isFinite(num) || num <= 0) return [];
  if (/[.,]/.test(norm)) return [Math.round(num * 100)];
  const unit = String(process.env.PAYMENT_AMOUNT_UNIT || '').trim().toLowerCase();
  if (unit === 'cents') return [Math.round(num)];
  if (unit === 'reais') return [Math.round(num) * 100];
  return [Math.round(num), Math.round(num) * 100];
}

export function normalizePaymentEvent(body, buffer) {
  const list = candidates(body);
  const rawEmail = first(list, ['email', 'customer_email', 'buyer_email', 'payer_email', 'customerEmail', 'buyerEmail', 'payerEmail', 'mail']);
  const email = typeof rawEmail === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail.trim()) ? rawEmail.trim().toLowerCase() : null;
  const rawAmount = first(list, ['amount_cents', 'amountCents', 'total_cents', 'totalCents', 'amount', 'total', 'price_cents', 'priceCents', 'price', 'value', 'valor']);
  const explicit = first(list, ['event_id', 'eventId', 'notification_id', 'notificationId', 'idempotency_key', 'idempotencyKey']);
  const order = first(list, ['provider_order_id', 'providerOrderId', 'order_id', 'orderId', 'transaction_id', 'transactionId', 'payment_id', 'paymentId', 'charge_id', 'chargeId', 'checkout_id', 'checkoutId', 'external_id', 'externalId', 'reference', 'id']);
  const name = first(list, ['name', 'customer_name', 'buyer_name', 'payer_name', 'customerName', 'buyerName', 'nome']);
  const st = status(list);
  const orderId = order === null ? null : String(order).slice(0, 200);
  const hash = createHash('sha256').update(buffer).digest('hex');
  return {
    // O mesmo pedido pago não pode liberar/mandar e-mail duas vezes, mesmo que o checkout reenvie o aviso.
    eventId: String(explicit || (orderId && st ? `${orderId}:${st}` : hash)).slice(0, 200),
    status: st, email, orderId,
    name: typeof name === 'string' ? name.trim().slice(0, 120) : null,
    amounts: amountCandidates(rawAmount)
  };
}
