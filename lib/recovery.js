import { admin } from './supabase.js';
import { recoveryEmail, sendOne, emailConfigured } from './email.js';
import { unsubscribeUrl, optedOut } from './unsubscribe.js';

// Lembrete único para quem gerou o Pix e não pagou.
// Janela: Pix criado entre 1 hora e 48 horas atrás. No máximo 1 lembrete por e-mail a cada 7 dias.
export async function runRecovery({ origin, now = Date.now(), limit = 50 } = {}) {
  if (!emailConfigured()) return { ok: false, error: 'email_not_configured' };
  const db = admin();
  const from = new Date(now - 48 * 3600_000).toISOString();
  const to = new Date(now - 60 * 60_000).toISOString();
  const { data: rows, error } = await db.from('checkout_attempts').select('tx_id, email, name, amount_cents, created_at')
    .eq('status', 'pending').is('reminder_sent_at', null).gte('created_at', from).lte('created_at', to)
    .order('created_at', { ascending: true }).limit(limit);
  if (error) throw error;
  const summary = { checked: rows.length, sent: 0, skipped_student: 0, skipped_optout: 0, skipped_recent: 0, skipped_paid_later: 0, failed: 0 };
  if (!rows.length) return { ok: true, ...summary };
  const emails = [...new Set(rows.map(r => r.email))];
  const blocked = await optedOut(db, emails);
  const handled = new Set();
  for (const row of rows) {
    const mark = async status => { await db.from('checkout_attempts').update({ status, reminder_sent_at: status === 'reminded' ? new Date(now).toISOString() : null }).eq('tx_id', row.tx_id); };
    if (handled.has(row.email)) { await mark('skipped'); summary.skipped_recent++; continue; }
    handled.add(row.email);
    const { data: student } = await db.from('authorized_emails').select('email').eq('email', row.email).is('revoked_at', null).maybeSingle();
    if (student) { await mark('skipped'); summary.skipped_student++; continue; }
    const { data: paid } = await db.from('checkout_attempts').select('tx_id').eq('email', row.email).eq('status', 'paid').limit(1);
    if (paid?.length) { await mark('skipped'); summary.skipped_paid_later++; continue; }
    if (blocked.has(row.email)) { await mark('skipped'); summary.skipped_optout++; continue; }
    const { data: recent } = await db.from('checkout_attempts').select('tx_id').eq('email', row.email)
      .gte('reminder_sent_at', new Date(now - 7 * 86400_000).toISOString()).limit(1);
    if (recent?.length) { await mark('skipped'); summary.skipped_recent++; continue; }
    const result = await sendOne(recoveryEmail({
      to: row.email, name: row.name, origin,
      checkoutUrl: `${origin}/checkout?utm_source=email&utm_medium=lembrete&utm_campaign=pix_pendente`,
      unsubscribeUrl: unsubscribeUrl(origin, row.email)
    }), 'recovery/' + row.tx_id);
    if (result.sent) { await mark('reminded'); summary.sent++; } else summary.failed++;
  }
  return { ok: true, ...summary };
}
