import { whatsappGroupUrl } from '../lib/links.js';
import { admin } from '../lib/supabase.js';
import { json, readJson, validEmail, clientIp } from '../lib/http.js';
import { sameOrigin } from '../lib/owner.js';
import { sign, verify } from '../lib/session.js';
import { TERMS_VERSION, BASE, EXTRAS, orderFromIds, checkoutProduct, checkoutKey, pollReason, attribution } from '../lib/checkout.js';
import { readBonus, bonusCookie, bonusState, reserveBonus, bonusView } from '../lib/checkout-bonus.js';

const PROVIDER = 'https://bravopay.club/api/v1';
async function limited(db, req, reason, count, seconds) {
  const ip = clientIp(req);
  if (!ip) throw new Error('ip_unavailable');
  const { count: used, error } = await db.from('access_attempts')
    .select('id', { count: 'exact', head: true }).eq('ip', ip).eq('reason', reason)
    .gte('attempted_at', new Date(Date.now() - seconds * 1000).toISOString());
  if (error) throw error;
  if (used >= count) return true;
  const { error: logError } = await db.from('access_attempts').insert({ ip, success: true, reason });
  if (logError) throw logError;
  return false;
}
export default async function handler(req, res) {
  if (req.method === 'GET') {
    try {
      const offer = readBonus(req);
      res.setHeader('Set-Cookie', bonusCookie(offer));
      return json(res, 200, { base: BASE, extras: Object.values(EXTRAS), currency: 'BRL', payment_method: 'pix', terms_version: TERMS_VERSION, bonus: bonusView(offer) });
    } catch { return json(res, 503, { error: 'checkout_unavailable' }); }
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
  if (!sameOrigin(req)) return json(res, 403, { error: 'invalid_origin' });
  const body = await readJson(req);
  try {
    if (body.action === 'reserve_bonus') {
      const offer = reserveBonus(readBonus(req));
      if (!offer) return json(res, 410, { error: 'bonus_expired', message: 'O prazo para adicionar o bônus grátis encerrou. O plano de R$ 50 continua disponível' });
      res.setHeader('Set-Cookie', bonusCookie(offer));
      return json(res, 200, { bonus: bonusView(offer) });
    }
    const db = admin();
    if (body.action === 'create') {
      const email = validEmail(body.email);
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!email || name.length < 3 || name.length > 120) return json(res, 400, { error: 'invalid_customer', message: 'Confira seu nome e e-mail antes de continuar' });
      if (body.accept_terms !== true || body.terms_version !== TERMS_VERSION) return json(res, 400, { error: 'terms_required', message: 'Para continuar, aceite os Termos de Uso e a Política de Privacidade' });
      if (typeof body.request_id !== 'string' || !/^[a-f0-9-]{36}$/i.test(body.request_id)) return json(res, 400, { error: 'invalid_request' });
      let order;
      try { order = orderFromIds(body.items || []); } catch { return json(res, 400, { error: 'invalid_items' }); }
      if (order.items.some(item => item.id === 'network') && bonusState(readBonus(req)) !== 'reserved') return json(res, 410, { error: 'bonus_expired', message: 'O bônus não está reservado ou o prazo encerrou. Remova o bônus para continuar com o plano de R$ 50' });
      if (!process.env.BRAVOPAY_API_KEY) return json(res, 503, { error: 'checkout_not_configured' });
      const product = checkoutProduct();
      if (await limited(db, req, 'checkout_create', 10, 3600)) return json(res, 429, { error: 'rate_limited', message: 'Muitas tentativas. Aguarde alguns minutos antes de gerar outro Pix' });
      const idempotencyKey = checkoutKey(body.request_id, email, name, order.total, order.items);
      const response = await fetch(PROVIDER + '/transactions', {
        method: 'POST', signal: AbortSignal.timeout(15000),
        headers: { Authorization: `Bearer ${process.env.BRAVOPAY_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({ amount_cents: order.total, method: 'pix', product_id: product,
          customer: { email, name }, description: 'Kraken AI · Vitalício' + (order.items.length ? ' + ' + order.items.map(i => i.title).join(' + ') : ''),
          external_reference: idempotencyKey, expires_in: 1800,
          metadata: { origin: 'liberty_checkout_v1', base_cents: String(BASE.price), extras: order.items.map(i => i.id).join(','), extras_cents: String(order.total - BASE.price), desktop_delivery: order.items.some(i => i.id === 'desktop') ? 'em_breve' : 'not_selected', terms_version: TERMS_VERSION, terms_accepted_at: new Date().toISOString() },
          utm: attribution(body.utm)
        })
      });
      if (!response.ok) return json(res, response.status === 429 ? 429 : 502, { error: 'payment_provider_error', message: 'Não foi possível gerar o Pix agora. Tente novamente em instantes' });
      const tx = await response.json();
      if (!tx.id || typeof tx.pix?.copy_paste !== 'string' || !tx.pix.copy_paste) return json(res, 502, { error: 'invalid_payment_response', message: 'O serviço não retornou um Pix válido. Tente novamente' });
      // Guarda a tentativa para o lembrete de Pix não pago (não bloqueia a compra se falhar).
      try {
        const { error: attemptError } = await db.from('checkout_attempts').upsert({ tx_id: tx.id, email, name, amount_cents: order.total, items: order.items.map(i => i.id).join(','), status: 'pending', created_at: new Date().toISOString() }, { onConflict: 'tx_id', ignoreDuplicates: true });
        if (attemptError) console.warn('[checkout] attempt_not_saved ' + (attemptError.code || ''));
      } catch { console.warn('[checkout] attempt_not_saved'); }
      const now = Math.floor(Date.now() / 1000);
      const ticket = sign({ kind: 'checkout', tx: tx.id, amount: order.total, iat: now, exp: now + 3600 });
      return json(res, 200, { id: tx.id, amount_cents: order.total, status: tx.status, pix: { copy_paste: tx.pix.copy_paste, expires_at: tx.pix.expires_at }, ticket });
    }
    if (body.action === 'status') {
      const ticket = verify(body.ticket);
      if (ticket?.kind !== 'checkout' || typeof ticket.tx !== 'string') return json(res, 401, { error: 'invalid_ticket' });
      // Normal polling reads webhook records, not the provider's account-wide rate limit.
      const { data: event, error } = await db.from('payment_events').select('status, raw')
        .eq('provider', 'bravopay').contains('raw', { data: { id: ticket.tx } })
        .order('received_at', { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      let status = event?.status || 'PENDING';
      if (body.verify === true && status === 'PENDING') {
        if (await limited(db, req, pollReason(ticket.tx), 1, 20)) return json(res, 429, { error: 'rate_limited', message: 'Aguarde alguns segundos para verificar novamente' });
        const response = await fetch(PROVIDER + '/transactions/' + encodeURIComponent(ticket.tx), {
          headers: { Authorization: `Bearer ${process.env.BRAVOPAY_API_KEY}` }, signal: AbortSignal.timeout(8000)
        });
        if (!response.ok) return json(res, 502, { error: 'status_unavailable', message: 'Ainda não conseguimos confirmar. A confirmação automática continua ativa' });
        const tx = await response.json();
        if (tx.id !== ticket.tx || tx.amount_cents !== ticket.amount) return json(res, 502, { error: 'payment_mismatch' });
        status = tx.status;
      }
      return json(res, 200, { status, access_delivery: status === 'PAID' ? 'email_after_webhook' : null, ...(status === 'PAID' ? { whatsapp: whatsappGroupUrl() } : {}) });
    }
    return json(res, 400, { error: 'invalid_action' });
  } catch {
    console.error('[checkout] operation_failed');
    return json(res, 503, { error: 'checkout_unavailable', message: 'Não foi possível concluir agora. Tente novamente em instantes' });
  }
}
