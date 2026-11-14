// Comunidade da área de membros: chat geral (todos os alunos) e chat da mentoria
// (só quem tem o plano de mentoria ou foi liberado pelos sócios). Os sócios veem os dois.
// Os alunos nunca recebem o e-mail de outro aluno: só o nome que cada um escolheu.
import { admin, isAuthorized } from './supabase.js';
import { isOwner } from './owner.js';
import { readSession } from './session.js';

export const ROOMS = {
  geral: { id: 'geral', titulo: 'Comunidade' },
  mentoria: { id: 'mentoria', titulo: 'Mentoria' }
};
export const MESSAGE_MAX = 1000;
export const NAME_MAX = 32;
const SEND_INTERVAL_MS = 2500;
const PAGE = 80;

// Compras com valor pago igual ou acima deste (em centavos) entram na mentoria sozinhas.
export function mentoriaMinCents() {
  const n = Number(process.env.MENTORIA_MIN_CENTS);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 25000;
}

export async function identity(req) {
  if (isOwner(req)) return { owner: true, email: null, name: 'Equipe Kraken' };
  const session = readSession(req);
  if (session?.kind !== 'email' || typeof session.email !== 'string') return null;
  const email = session.email.toLowerCase();
  if (!(await isAuthorized(email))) return null;
  return { owner: false, email };
}

export async function mentoriaAccess(email) {
  if (!email) return { allowed: false, via: null };
  const db = admin();
  const { data: grant, error } = await db.from('mentoria_access').select('email, revoked_at').eq('email', email).maybeSingle();
  if (error && !['42P01','PGRST205'].includes(error.code)) throw error;
  if (grant && grant.revoked_at) return { allowed: false, via: 'revogado' };
  if (grant) return { allowed: true, via: 'liberado' };
  const { data: orders, error: orderError } = await db.from('checkout_attempts')
    .select('amount_cents').eq('email', email).eq('status', 'paid').gte('amount_cents', mentoriaMinCents()).limit(1);
  if (orderError) throw orderError;
  return orders?.length ? { allowed: true, via: 'plano' } : { allowed: false, via: null };
}

export function defaultName(email) {
  const base = String(email || '').split('@')[0].replace(/[._-]+/g, ' ').replace(/\d+/g, '').trim();
  const word = (base.split(/\s+/)[0] || 'Aluno');
  return (word.charAt(0).toUpperCase() + word.slice(1)).slice(0, NAME_MAX) || 'Aluno';
}

export function cleanName(value) {
  const name = String(value ?? '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim();
  if (name.length < 2) return null;
  if (/@/.test(name)) return null; // não deixa expor e-mail como nome
  return name.slice(0, NAME_MAX);
}

export function cleanBody(value) {
  const text = String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/\n{4,}/g, '\n\n\n').trim();
  if (!text) return null;
  return text.slice(0, MESSAGE_MAX);
}

export async function profileName(email) {
  const { data, error } = await admin().from('member_profiles').select('display_name').eq('email', email).maybeSingle();
  if (error && !['42P01','PGRST205'].includes(error.code)) throw error;
  return data?.display_name || defaultName(email);
}

export async function saveProfileName(email, name) {
  const { error } = await admin().from('member_profiles')
    .upsert({ email, display_name: name, updated_at: new Date().toISOString() }, { onConflict: 'email' });
  if (error) throw error;
}

export async function listMessages(room, { after = 0, staffView = false } = {}) {
  let query = admin().from('chat_messages').select('id, room, email, display_name, body, staff, created_at, deleted_at')
    .eq('room', room).is('deleted_at', null);
  if (after > 0) query = query.gt('id', after);
  const { data, error } = await query.order('id', { ascending: false }).limit(PAGE);
  if (error) throw error;
  return (data || []).reverse().map(m => ({
    id: m.id, name: m.display_name, body: m.body, staff: !!m.staff, at: m.created_at,
    ...(staffView ? { email: m.email } : {}), _email: m.email
  }));
}

export async function tooFast(email) {
  const { data, error } = await admin().from('chat_messages').select('created_at')
    .eq('email', email).order('id', { ascending: false }).limit(1);
  if (error) throw error;
  const last = data?.[0]?.created_at ? Date.parse(data[0].created_at) : 0;
  return Date.now() - last < SEND_INTERVAL_MS;
}

export async function postMessage({ room, email, name, body, staff }) {
  const { data, error } = await admin().from('chat_messages')
    .insert({ room, email: email || 'equipe', display_name: name, body, staff: !!staff, created_at: new Date().toISOString() })
    .select('id').single();
  if (error) throw error;
  return data.id;
}

export async function removeMessage(id) {
  const { error } = await admin().from('chat_messages').update({ deleted_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
}
