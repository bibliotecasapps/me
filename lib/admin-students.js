// Painel admin: tudo sobre um aluno num lugar só (acesso, plano, mentoria, senha, compras, e-mails).
// Nunca devolve token, código, hash ou o corpo bruto do pagamento.
import { admin, isAuthorized } from './supabase.js';
import { findUserByEmail, RESET_TTL_MINUTES } from './account.js';
import { hashToken, randomToken } from './session.js';
import { mentoriaMinCents, defaultName, cleanName } from './community.js';
import { sendPasswordResetEmail, emailConfigured } from './email.js';
import { downloadLiberado } from './support.js';

const MISSING = ['42P01', 'PGRST205'];
const soft = ({ data, error }, fallback = null) => {
  if (error && !MISSING.includes(error.code)) throw error;
  return error ? fallback : data;
};

export const PLANOS = {
  'sem-acesso': 'Sem acesso',
  membro: 'Membro',
  mentoria: 'Membro + Mentoria'
};

function planoDe({ ativo, mentoria }) {
  if (!ativo) return 'sem-acesso';
  return mentoria ? 'mentoria' : 'membro';
}

// Mentoria: liberação manual manda; sem registro manual, vale a compra do plano de mentoria.
function mentoriaStatus(grant, comprouMentoria) {
  if (grant?.revoked_at) return { ativa: false, via: 'bloqueada no painel' };
  if (grant) return { ativa: true, via: 'liberada no painel' };
  if (comprouMentoria) return { ativa: true, via: 'comprou o plano' };
  return { ativa: false, via: null };
}

export async function verAluno(email) {
  const db = admin();
  const [acesso, grant, pedidos, pagamentos, perfil, resets, envios] = await Promise.all([
    db.from('authorized_emails').select('email, source, notes, granted_by, granted_at, revoked_at').eq('email', email).maybeSingle().then(r => soft(r)),
    db.from('mentoria_access').select('email, granted_at, revoked_at').eq('email', email).maybeSingle().then(r => soft(r)),
    db.from('checkout_attempts').select('tx_id, name, amount_cents, items, status, created_at, paid_at').eq('email', email).order('created_at', { ascending: false }).limit(20).then(r => soft(r, [])),
    db.from('payment_events').select('provider, status, amount_cents, received_at').eq('email', email).order('received_at', { ascending: false }).limit(20).then(r => soft(r, [])),
    db.from('member_profiles').select('display_name').eq('email', email).maybeSingle().then(r => soft(r)),
    db.from('password_reset_tokens').select('expires_at, used_at, sent_at, send_status').eq('email', email).order('expires_at', { ascending: false }).limit(5).then(r => soft(r, [])),
    db.from('magic_tokens').select('created_at, send_status').eq('email', email).order('created_at', { ascending: false }).limit(5).then(r => soft(r, []))
  ]);
  const [conta, liberado] = await Promise.all([findUserByEmail(db, email), downloadLiberado(email).catch(() => false)]);
  const pagos = (pedidos || []).filter(p => p.status === 'paid');
  const comprouMentoria = pagos.some(p => (p.amount_cents || 0) >= mentoriaMinCents());
  const ativo = !!acesso && !acesso.revoked_at;
  const mentoria = mentoriaStatus(grant, comprouMentoria);
  return {
    email,
    nome: perfil?.display_name || defaultName(email),
    nome_salvo: !!perfil?.display_name,
    acesso: acesso ? { ativo, origem: acesso.source || null, obs: acesso.notes || null, desde: acesso.granted_at, bloqueado_em: acesso.revoked_at } : null,
    plano: planoDe({ ativo, mentoria: mentoria.ativa }),
    download_liberado: liberado,
    mentoria,
    conta: conta ? { tem_senha: true, criada_em: conta.created_at, ultimo_login: conta.last_sign_in_at || null } : { tem_senha: false },
    pedidos: (pedidos || []).map(p => ({
      id: p.tx_id, nome: p.name || null, valor_centavos: p.amount_cents || 0, itens: p.items || '', status: p.status,
      origem: String(p.tx_id || '').startsWith('getfy:') ? 'Getfy' : 'Checkout do site', criado_em: p.created_at, pago_em: p.paid_at
    })),
    pagamentos: (pagamentos || []).map(p => ({ provedor: p.provider, status: p.status, valor_centavos: p.amount_cents || 0, recebido_em: p.received_at })),
    resets: (resets || []).map(r => ({ enviado_em: r.sent_at, usado_em: r.used_at, expira_em: r.expires_at, status: r.send_status })),
    envios_acesso: (envios || []).map(e => ({ em: e.created_at, status: e.send_status }))
  };
}

export async function listarAlunos(busca = '') {
  const db = admin();
  let q = db.from('authorized_emails').select('email, granted_at, source, revoked_at').order('granted_at', { ascending: false }).limit(500);
  const termo = String(busca || '').trim().toLowerCase().replace(/[%,()]/g, '').slice(0, 80);
  if (termo) q = q.ilike('email', `%${termo}%`);
  const [{ data: rows, error }, grants, pedidos, perfis] = await Promise.all([
    q,
    db.from('mentoria_access').select('email, revoked_at').limit(5000).then(r => soft(r, [])),
    db.from('checkout_attempts').select('email').eq('status', 'paid').gte('amount_cents', mentoriaMinCents()).limit(5000).then(r => soft(r, [])),
    db.from('member_profiles').select('email, display_name').limit(5000).then(r => soft(r, []))
  ]);
  if (error) throw error;
  const grant = new Map((grants || []).map(g => [g.email, g]));
  const compradores = new Set((pedidos || []).map(p => p.email));
  const nomes = new Map((perfis || []).map(p => [p.email, p.display_name]));
  return (rows || []).map(r => {
    const ativo = !r.revoked_at;
    const mentoria = mentoriaStatus(grant.get(r.email), compradores.has(r.email)).ativa;
    return { email: r.email, nome: nomes.get(r.email) || null, desde: r.granted_at, origem: r.source || null, plano: planoDe({ ativo, mentoria }) };
  });
}

export async function resumo() {
  const db = admin();
  const desde = new Date(Date.now() - 7 * 864e5).toISOString();
  const conta = async q => { const { count, error } = await q; if (error && !MISSING.includes(error.code)) throw error; return count || 0; };
  const [ativos, bloqueados, novos, vendas7] = await Promise.all([
    conta(db.from('authorized_emails').select('email', { count: 'exact', head: true }).is('revoked_at', null)),
    conta(db.from('authorized_emails').select('email', { count: 'exact', head: true }).not('revoked_at', 'is', null)),
    conta(db.from('authorized_emails').select('email', { count: 'exact', head: true }).gte('granted_at', desde)),
    db.from('checkout_attempts').select('amount_cents').eq('status', 'paid').gte('paid_at', desde).limit(5000).then(r => soft(r, []))
  ]);
  return { ativos, bloqueados, novos_7d: novos, vendas_7d: vendas7.length, faturado_7d_centavos: vendas7.reduce((s, v) => s + (v.amount_cents || 0), 0) };
}

export async function ultimasCompras() {
  const { data, error } = await admin().from('checkout_attempts')
    .select('tx_id, email, name, amount_cents, items, status, created_at, paid_at')
    .order('created_at', { ascending: false }).limit(200);
  if (error) throw error;
  return (data || []).map(p => ({
    id: p.tx_id, email: p.email, nome: p.name || null, valor_centavos: p.amount_cents || 0, itens: p.items || '', status: p.status,
    origem: String(p.tx_id || '').startsWith('getfy:') ? 'Getfy' : 'Checkout do site', criado_em: p.created_at, pago_em: p.paid_at
  }));
}

export async function liberarAcesso(email, { notes = null } = {}) {
  const { error } = await admin().from('authorized_emails').upsert({
    email, source: 'manual', notes, granted_by: 'admin', granted_at: new Date().toISOString(), revoked_at: null
  }, { onConflict: 'email' });
  if (error) throw error;
}

export async function bloquearAcesso(email) {
  const { error } = await admin().from('authorized_emails').update({ revoked_at: new Date().toISOString() }).eq('email', email);
  if (error) throw error;
}

export async function definirMentoria(email, ativa) {
  const agora = new Date().toISOString();
  const { error } = await admin().from('mentoria_access').upsert(
    { email, granted_by: 'admin', granted_at: agora, revoked_at: ativa ? null : agora }, { onConflict: 'email' });
  if (error) throw error;
}

export async function definirPlano(email, plano) {
  if (!Object.hasOwn(PLANOS, plano)) throw Object.assign(new Error('plano inválido'), { code: 'invalid_plan' });
  if (plano === 'sem-acesso') { await bloquearAcesso(email); return; }
  if (!(await isAuthorized(email))) await liberarAcesso(email, { notes: 'plano alterado no painel' });
  await definirMentoria(email, plano === 'mentoria');
}

export async function salvarNome(email, nome) {
  const name = cleanName(nome);
  if (!name) return null;
  const { error } = await admin().from('member_profiles')
    .upsert({ email, display_name: name, updated_at: new Date().toISOString() }, { onConflict: 'email' });
  if (error) throw error;
  return name;
}

// Cria um link de nova senha (vale 30 min). Com enviar=true manda por e-mail; senão só devolve o link para copiar.
export async function linkNovaSenha(email, origin, { enviar }) {
  const db = admin();
  const token = randomToken();
  const tokenHash = hashToken(token);
  const { error } = await db.from('password_reset_tokens').insert({
    token_hash: tokenHash, email, expires_at: new Date(Date.now() + RESET_TTL_MINUTES * 60_000).toISOString(),
    ip: null, user_agent: 'painel-admin'
  });
  if (error) throw error;
  const link = `${origin}/?reset=${encodeURIComponent(token)}`;
  if (!enviar) return { link };
  if (!emailConfigured()) return { erro: 'O envio de e-mail não está configurado. Use "Copiar link" e mande pelo WhatsApp.' };
  const r = await sendPasswordResetEmail({ to: email, link });
  if (!r.sent) {
    await db.from('password_reset_tokens').delete().eq('token_hash', tokenHash);
    return { erro: 'O e-mail não saiu. Confira a chave do Resend ou use "Copiar link".' };
  }
  await db.from('password_reset_tokens').update({ resend_id: r.id || null, send_status: 'accepted', sent_at: new Date().toISOString() }).eq('token_hash', tokenHash);
  return { enviado: true };
}
