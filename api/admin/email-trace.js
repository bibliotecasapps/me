import { adminAuthorized } from '../../lib/owner.js';
import { admin } from '../../lib/supabase.js';
import { json, validEmail, readJson } from '../../lib/http.js';
import { getResendEmailStatus } from '../../lib/email.js';

// Rastreio de diagnóstico para um e-mail específico.
// Nunca retorna token, código ou raw body de pagamento — só metadata.
export default async function handler(req, res) {
  if (!adminAuthorized(req)) return json(res, 401, { error: 'unauthorized' });
  if (req.method !== 'GET' && req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });

  const url = new URL(req.url, 'https://x');
  const raw = req.method === 'POST' ? (await readJson(req))?.email : url.searchParams.get('email') || '';
  const email = validEmail(raw);
  if (!email) return json(res, 400, { error: 'invalid_email' });

  let supabase;
  try { supabase = admin(); } catch {
    return json(res, 503, { error: 'storage_not_configured' });
  }

  // 1) Autorização
  const { data: auth, error: authError } = await supabase
    .from('authorized_emails')
    .select('email, source, granted_by, granted_at, revoked_at, external_id, notes')
    .eq('email', email)
    .maybeSingle();
  if (authError) return json(res, 503, { error: 'authorization_lookup_failed', message: 'Não foi possível conferir o cadastro agora' });

  // 2) Pagamentos conhecidos deste e-mail
  const { data: payments, error: paymentsError } = await supabase
    .from('payment_events')
    .select('provider, event_id, received_at, status, amount_cents, raw')
    .eq('email', email)
    .order('received_at', { ascending: false })
    .limit(10);

  // 3) Histórico de tokens (sem token_hash ou code)
  let { data: tokens, error: tokensError } = await supabase
    .from('magic_tokens')
    .select('created_at, expires_at, used_at, sent_at, send_status, resend_id')
    .eq('email', email)
    .order('created_at', { ascending: false })
    .limit(10);
  const diagnostics = [];
  if (paymentsError) diagnostics.push('payments_history_unavailable');
  if (tokensError) {
    diagnostics.push('email_tracking_unavailable');
    const fallback = await supabase.from('magic_tokens')
      .select('created_at, expires_at, used_at').eq('email', email)
      .order('created_at', { ascending: false }).limit(10);
    if (fallback.error) return json(res, 503, { error: 'email_history_lookup_failed', message: 'Cadastro encontrado, mas não foi possível consultar os envios agora' });
    tokens = fallback.data;
  }

  // 4) Entrega Resend para cada token com resend_id
  const resendLookups = [];
  for (const t of (tokens || []).slice(0, 1)) {
    if (!t.resend_id) {
      resendLookups.push({ created_at: t.created_at, delivery: null, note: 'sem resend_id (envio anterior ao fix)' });
      continue;
    }
    const info = await getResendEmailStatus(t.resend_id);
    resendLookups.push({ created_at: t.created_at, resend_id: t.resend_id, delivery: info });
  }

  // 5) Sanitização dos pagamentos: tira o raw e devolve só o essencial do product_id
  const paymentsSummary = (payments || []).map(p => ({
    provider: p.provider,
    event_id: p.event_id,
    received_at: p.received_at,
    status: p.status,
    amount_cents: p.amount_cents,
    product_id: p.raw?.data?.product_id || p.raw?.product_id || null,
    customer_name: p.raw?.data?.customer?.name || null,
    tx_id: p.raw?.data?.id || p.raw?.id || null
  }));

  // Agora normalização defensiva: se o e-mail não aparece em auth mas há pagamento
  // de produto Kraken, isso vira flag de atenção.
  const kProducts = (process.env.BRAVOPAY_KRAKEN_PRODUCT_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
  const krakenPayments = paymentsSummary.filter(p => kProducts.includes(p.product_id || ''));
  const flags = [];
  if (!auth && krakenPayments.length) flags.push('pagamento_kraken_sem_autorizacao');
  if (auth?.revoked_at && krakenPayments.length) flags.push('autorizacao_revogada_apesar_de_pagamento');
  if (!tokens?.length) flags.push('nenhuma_solicitacao_registrada');
  const last = tokens?.[0];
  const delivery = resendLookups[0]?.delivery;
  const event = delivery?.last_event;
  let deliveryState = 'unknown';
  let deliveryMessage = 'Sem confirmação de entrega do serviço de e-mail';
  if (!last) { deliveryState = 'not_requested'; deliveryMessage = 'Nenhum pedido de acesso registrado para este e-mail'; }
  if (last?.send_status?.startsWith('failed')) { deliveryState = 'failed'; deliveryMessage = 'O último envio falhou'; }
  else if (last?.send_status === 'accepted') { deliveryState = 'accepted'; deliveryMessage = 'Envio aceito pelo serviço; entrega ainda não confirmada'; }
  const lookupError = resendLookups[0]?.delivery?.error;
  if (lookupError === 'resend_403' || lookupError === 'resend_401') {
    diagnostics.push('resend_read_permission_required');
    deliveryMessage += ' — a chave atual não permite consultar o rastreio no Resend';
  }
  if (delivery?.delivered_at || ['delivered', 'opened', 'clicked'].includes(event)) { deliveryState = 'delivered'; deliveryMessage = 'O servidor do destinatário confirmou o recebimento; confira também spam e promoções'; }
  if (['bounced', 'complained', 'suppressed', 'failed'].includes(event)) { deliveryState = 'blocked'; deliveryMessage = 'O serviço registrou uma falha ou bloqueio de entrega'; }
  if (event === 'delivery_delayed') { deliveryState = 'delayed'; deliveryMessage = 'O serviço informou atraso na entrega'; }

  return json(res, 200, {
    email,
    access_status: !auth ? 'missing' : auth.revoked_at ? 'revoked' : 'active',
    delivery_status: deliveryState,
    delivery_message: deliveryMessage,
    last_access_used_at: (tokens || []).find(t => t.used_at)?.used_at || null,
    diagnostics,
    authorization: auth || null,
    tokens_history: (tokens || []).map(t => ({
      created_at: t.created_at,
      expires_at: t.expires_at,
      used_at: t.used_at,
      sent_at: t.sent_at,
      send_status: t.send_status,
      has_resend_id: !!t.resend_id,
    })),
    resend_delivery: resendLookups,
    payments_summary: paymentsSummary,
    kraken_payments_count: krakenPayments.length,
    flags
  });
}
