import { adminAuthorized } from '../../lib/owner.js';
import { admin } from '../../lib/supabase.js';
import { json } from '../../lib/http.js';
import { EXTRAS } from '../../lib/checkout.js';

export default async function handler(req, res) {
  if (!adminAuthorized(req)) return json(res, 401, { error: 'unauthorized' });
  if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
  try {
    const { data, error } = await admin().from('payment_events').select('email, amount_cents, received_at, raw')
      .eq('provider', 'bravopay').eq('status', 'PAID')
      .contains('raw', { data: { metadata: { origin: 'liberty_checkout_v1' } } })
      .order('received_at', { ascending: false }).limit(100);
    if (error) throw error;
    const seen = new Set();
    return json(res, 200, { orders: (data || []).filter(row => {
      const id = row.raw?.data?.id;
      if (!id || seen.has(id)) return false;
      seen.add(id); return true;
    }).map(row => ({ email: row.email, amount_cents: row.amount_cents, received_at: row.received_at,
      transaction_id: row.raw.data.id,
      extras: String(row.raw.data.metadata.extras || '').split(',').filter(id => Object.hasOwn(EXTRAS, id)).map(id => EXTRAS[id].title)
    })) });
  } catch { return json(res, 503, { error: 'orders_unavailable', message: 'Não foi possível consultar os pedidos agora' }); }
}
