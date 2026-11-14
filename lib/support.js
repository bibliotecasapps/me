// Suporte: o aluno manda o comprovante, um sócio libera o download do app à mão.
// Cada chamado tem a sua conversa (aluno ↔ admin). A imagem nunca sai nas listas, só pelo endpoint próprio.
import { admin } from './supabase.js';

const MISSING = ['42P01', 'PGRST205'];
export const STATUS = ['pendente', 'aprovado', 'recusado'];
export const BODY_MAX = 2000;
const IMG_MAX_BYTES = 900_000;
const COLS = 'id, email, nome, status, created_at, updated_at, decided_at';

export class NotReady extends Error { constructor() { super('suporte_not_ready'); this.code = 'suporte_not_ready'; } }
const check = ({ data, error }) => {
  if (error) { if (MISSING.includes(error.code)) throw new NotReady(); throw error; }
  return data;
};

export function cleanText(value, max = BODY_MAX) {
  const s = String(value ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim();
  return s && s.length <= max ? s : null;
}

// data:image/jpeg;base64,... → { mime, data } só se for imagem de verdade e pequena.
export function parseImage(dataUrl) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) return null;
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length || buf.length > IMG_MAX_BYTES) return null;
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
  const isPng = buf.subarray(0, 4).toString('hex') === '89504e47';
  const isWebp = buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP';
  const ok = { 'image/jpeg': isJpeg, 'image/png': isPng, 'image/webp': isWebp }[m[1]];
  return ok ? { mime: m[1], data: m[2] } : null;
}

export async function downloadLiberado(email) {
  const { data, error } = await admin().from('support_tickets').select('id').eq('email', email).eq('status', 'aprovado').limit(1);
  if (error) { if (MISSING.includes(error.code)) return false; throw error; }
  return (data || []).length > 0;
}

async function messagesOf(ids) {
  if (!ids.length) return [];
  return check(await admin().from('support_messages').select('id, ticket_id, author, body, created_at').in('ticket_id', ids).order('id', { ascending: true }).limit(2000)) || [];
}

export async function meusChamados(email) {
  const tickets = check(await admin().from('support_tickets').select(COLS).eq('email', email).order('id', { ascending: false }).limit(10)) || [];
  const msgs = await messagesOf(tickets.map(t => t.id));
  return tickets.map(t => ({ ...t, mensagens: msgs.filter(m => m.ticket_id === t.id) }));
}

export async function abrirChamado({ email, nome, imagem }) {
  const db = admin();
  const abertos = check(await db.from('support_tickets').select('id').eq('email', email).eq('status', 'pendente').limit(1)) || [];
  if (abertos.length) return { erro: 'ja_aberto' };
  const desde = new Date(Date.now() - 864e5).toISOString();
  const hoje = check(await db.from('support_tickets').select('id').eq('email', email).gte('created_at', desde).limit(6)) || [];
  if (hoje.length >= 5) return { erro: 'limite' };
  const agora = new Date().toISOString();
  const [ticket] = check(await db.from('support_tickets').insert({
    email, nome, status: 'pendente', receipt_mime: imagem.mime, receipt_data: imagem.data, created_at: agora, updated_at: agora
  }).select(COLS)) || [];
  await enviarMensagem(ticket.id, 'sistema', 'Comprovante recebido. Um administrador vai conferir e liberar o seu download. Você pode mandar mensagens aqui.');
  return { ticket };
}

export async function enviarMensagem(ticketId, author, body) {
  const db = admin();
  const agora = new Date().toISOString();
  const [msg] = check(await db.from('support_messages').insert({ ticket_id: ticketId, author, body, created_at: agora }).select('id, ticket_id, author, body, created_at')) || [];
  check(await db.from('support_tickets').update({ updated_at: agora }).eq('id', ticketId));
  return msg;
}

export async function chamadoDoAluno(id, email) {
  const rows = check(await admin().from('support_tickets').select('id').eq('id', id).eq('email', email).limit(1)) || [];
  return rows.length > 0;
}

export async function listarChamados(status) {
  let q = admin().from('support_tickets').select(COLS).order('updated_at', { ascending: false }).limit(300);
  if (STATUS.includes(status)) q = q.eq('status', status);
  const tickets = check(await q) || [];
  const msgs = await messagesOf(tickets.map(t => t.id));
  return tickets.map(t => {
    const mine = msgs.filter(m => m.ticket_id === t.id);
    const ultima = mine[mine.length - 1] || null;
    return { ...t, total_mensagens: mine.length, ultima: ultima ? { author: ultima.author, body: ultima.body.slice(0, 140), created_at: ultima.created_at } : null };
  });
}

export async function contarPendentes() {
  const { count, error } = await admin().from('support_tickets').select('id', { count: 'exact', head: true }).eq('status', 'pendente');
  if (error) { if (MISSING.includes(error.code)) return 0; throw error; }
  return count || 0;
}

export async function verChamado(id) {
  const rows = check(await admin().from('support_tickets').select(COLS).eq('id', id).limit(1)) || [];
  if (!rows.length) return null;
  return { ...rows[0], mensagens: await messagesOf([rows[0].id]) };
}

export async function decidir(id, status, by) {
  const agora = new Date().toISOString();
  check(await admin().from('support_tickets').update({ status, decided_at: agora, decided_by: by, updated_at: agora }).eq('id', id));
  await enviarMensagem(id, 'sistema', status === 'aprovado'
    ? 'Download liberado! Volte em Downloads e clique em "Baixar para Windows".'
    : 'Comprovante não aprovado. Leia a mensagem do suporte e, se precisar, envie outro comprovante.');
}

export async function imagemDoChamado(id) {
  const rows = check(await admin().from('support_tickets').select('email, receipt_mime, receipt_data').eq('id', id).limit(1)) || [];
  return rows[0] || null;
}
