import { sign, verify } from './session.js';

// Descadastro de e-mails de comunicação (lembrete de Pix e aviso de aula).
// E-mails de acesso (código) e de compra continuam sendo enviados: fazem parte do serviço.
export function unsubscribeUrl(origin, email) {
  const now = Math.floor(Date.now() / 1000);
  const token = sign({ kind: 'unsub', email: String(email).toLowerCase(), iat: now, exp: now + 365 * 86400 });
  return `${origin}/api/email/unsubscribe?t=${encodeURIComponent(token)}`;
}
export function readUnsubscribeToken(token) {
  try { const p = verify(token); return p?.kind === 'unsub' && typeof p.email === 'string' ? p.email : null; } catch { return null; }
}
export async function optedOut(db, emails) {
  if (!emails.length) return new Set();
  const out = new Set();
  for (let i = 0; i < emails.length; i += 500) {
    const { data, error } = await db.from('email_optout').select('email').in('email', emails.slice(i, i + 500));
    if (error) throw error;
    (data || []).forEach(r => out.add(r.email));
  }
  return out;
}
