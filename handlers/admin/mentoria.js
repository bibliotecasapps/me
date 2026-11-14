// Sócios: quem tem acesso à mentoria.
// GET ou POST { action: 'list' } → liberados pelo painel + compradores do plano de mentoria
// POST { action: 'grant' | 'revoke', email }
import { adminAuthorized } from '../../lib/owner.js';
import { admin } from '../../lib/supabase.js';
import { json, readJson, validEmail } from '../../lib/http.js';
import { mentoriaMinCents } from '../../lib/community.js';

export default async function handler(req, res) {
  if (!adminAuthorized(req)) return json(res, 401, { error: 'unauthorized' });
  const db = admin();
  try {
    const body = req.method === 'POST' ? await readJson(req) : {};
    // Leitura também por POST: o navegador só manda o cabeçalho Origin (exigido no painel) em POST.
    if (req.method === 'GET' || body.action === 'list') {
      const [{ data: grants, error: e1 }, { data: orders, error: e2 }] = await Promise.all([
        db.from('mentoria_access').select('email, granted_at, revoked_at, granted_by').order('granted_at', { ascending: false }).limit(500),
        db.from('checkout_attempts').select('email, amount_cents, paid_at').eq('status', 'paid').gte('amount_cents', mentoriaMinCents()).limit(1000)
      ]);
      if (e1) throw e1;
      if (e2) throw e2;
      const rows = new Map();
      for (const o of orders || []) rows.set(o.email, { email: o.email, via: 'plano', ativo: true });
      for (const g of grants || []) {
        const prev = rows.get(g.email);
        rows.set(g.email, { email: g.email, via: g.revoked_at ? 'revogado' : (prev ? 'plano + painel' : 'painel'), ativo: !g.revoked_at, desde: g.granted_at });
      }
      return json(res, 200, { min_cents: mentoriaMinCents(), members: [...rows.values()] });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
    const email = validEmail(body?.email);
    if (!email) return json(res, 400, { error: 'invalid_email', message: 'Digite um e-mail válido.' });
    if (body.action === 'grant') {
      const { error } = await db.from('mentoria_access').upsert({ email, granted_by: 'admin', granted_at: new Date().toISOString(), revoked_at: null }, { onConflict: 'email' });
      if (error) throw error;
      return json(res, 200, { ok: true, message: `Mentoria liberada para ${email}.` });
    }
    if (body.action === 'revoke') {
      const { error } = await db.from('mentoria_access').upsert({ email, granted_by: 'admin', granted_at: new Date().toISOString(), revoked_at: new Date().toISOString() }, { onConflict: 'email' });
      if (error) throw error;
      return json(res, 200, { ok: true, message: `Mentoria bloqueada para ${email}.` });
    }
    return json(res, 400, { error: 'invalid_action' });
  } catch (err) {
    console.error('[admin/mentoria] ' + (err?.code || err?.name || 'error'));
    return json(res, 500, { error: err?.code === '42P01' ? 'tables_missing' : 'server_error', message: err?.code === '42P01' ? 'Rode o arquivo supabase/comunidade.sql no Supabase primeiro.' : 'Erro no servidor.' });
  }
}
