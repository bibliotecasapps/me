import { createHmac, createHash } from 'node:crypto';
import { adminAuthorized } from '../../lib/owner.js';
import { admin } from '../../lib/supabase.js';
import { json, validEmail } from '../../lib/http.js';

export default async function handler(req, res) {
  if (!adminAuthorized(req)) return json(res, 401, { error: 'unauthorized' });
  if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
  try {
    const since = new Date(Date.now() - 24 * 3600_000).toISOString();
    const allowed = new Set((process.env.BRAVOPAY_KRAKEN_PRODUCT_IDS || '').split(',').map(s => s.trim()).filter(Boolean));
    if (!process.env.BRAVOPAY_API_KEY || !allowed.size) throw new Error('payment_config_missing');
    const paid = new Map(); let cursor, pages = 0, scanned = 0, more = false;
    for (let page = 0; page < 12; page++) {
      const url = new URL('https://bravopay.club/api/v1/transactions');
      url.searchParams.set('status', 'PAID'); url.searchParams.set('limit', '100');
      if (cursor) url.searchParams.set('cursor', cursor);
      const response = await fetch(url, { headers: { Authorization: `Bearer ${process.env.BRAVOPAY_API_KEY}` }, signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error('payment_lookup_' + response.status);
      const data = await response.json(); pages++;
      for (const tx of data.data || []) {
        scanned++;
        if (!allowed.has(tx.product_id) || Date.parse(tx.paid_at || tx.updated_at || tx.created_at) < Date.parse(since)) continue;
        paid.set(tx.id, { id: tx.id, email: validEmail(tx.customer?.email || tx.customer_email), paid_at: tx.paid_at || tx.updated_at || tx.created_at, product_id: tx.product_id, amount_cents: tx.amount_cents });
      }
      more = !!data.has_more;
      if (!more || !data.next_cursor || data.next_cursor === cursor) break;
      cursor = data.next_cursor;
      await new Promise(resolve => setTimeout(resolve, 1100));
    }
    const db = admin();
    const { data: events, error: eventError } = await db.from('payment_events').select('event_id, email, received_at, status, raw')
      .eq('provider', 'bravopay').gte('received_at', since).order('received_at', { ascending: false }).limit(1000);
    if (eventError) throw new Error('events_lookup_' + eventError.code);
    const emails = [...new Set([...paid.values()].map(tx => tx.email).filter(Boolean))];
    const auth = new Map(), tokens = [];
    for (let i = 0; i < emails.length; i += 80) {
      const batch = emails.slice(i, i + 80);
      const a = await db.from('authorized_emails').select('email, revoked_at, external_id, source').in('email', batch);
      if (a.error) throw new Error('authorization_lookup_' + a.error.code);
      for (const row of a.data || []) auth.set(row.email, row);
      const t = await db.from('magic_tokens').select('email, token_hash, created_at, send_status, sent_at, resend_id, used_at').in('email', batch).gte('created_at', since).order('created_at', { ascending: false }).limit(1000);
      if (t.error) throw new Error('tokens_lookup_' + t.error.code);
      tokens.push(...t.data || []);
    }
    const counts = { paid_transactions: paid.size, unique_buyers: emails.length, webhook_missing: 0, automatic_not_implemented_on_event: 0, pending: 0, accepted: 0, authorization_missing: 0, revoked: 0, recent_access_message: 0, credential_used: 0, invalid_email: 0 };
    const issues = [];
    for (const tx of paid.values()) {
      const event = (events || []).find(e => e.raw?.type === 'transaction.paid' && e.raw?.data?.id === tx.id);
      const grant = auth.get(tx.email);
      const recipientTokens = tokens.filter(t => t.email === tx.email && Date.parse(t.created_at) >= Date.parse(tx.paid_at) - 120000);
      const anyAccepted = recipientTokens.some(t => t.send_status === 'accepted');
      const used = recipientTokens.some(t => !!t.used_at);
      let state = !event ? 'webhook_missing' : !event.raw._kraken_delivery ? 'automatic_not_implemented_on_event' : event.raw._kraken_delivery.status === 'accepted' ? 'accepted' : 'pending';
      counts[state]++;
      if (!tx.email) counts.invalid_email++;
      if (!grant) counts.authorization_missing++;
      if (grant?.revoked_at) counts.revoked++;
      if (anyAccepted) counts.recent_access_message++;
      if (used) counts.credential_used++;
      let autoToken = null;
      if (event && process.env.SESSION_SECRET) {
        const token = createHmac('sha256', process.env.SESSION_SECRET).update('purchase-access-v1:' + event.event_id).digest('base64url');
        const hash = createHash('sha256').update(token).digest('hex');
        autoToken = tokens.find(t => t.token_hash === hash);
      }
      if (state !== 'accepted' || !grant || grant.revoked_at) issues.push({ ...tx, event_id: event?.event_id || null, state, authorized: !!grant && !grant.revoked_at, recent_message_accepted: anyAccepted, credential_used: used, auto_token_exists: !!autoToken, auto_send_status: autoToken?.send_status || null });
    }
    return json(res, 200, { window_since: since, pages_scanned: pages, provider_rows_scanned: scanned, provider_history_truncated: more, stored_events_read: events?.length || 0, counts, issues: issues.slice(0, 100) });
  } catch (error) {
    const code = /^[a-z_]+(?:_[A-Z0-9]+|_\d+)?$/.test(error.message || '') ? error.message : 'audit_failed';
    console.error('[admin/delivery-audit] ' + code);
    return json(res, 503, { error: code, message: 'A auditoria não pôde ser concluída; nenhum e-mail foi enviado' });
  }
}
