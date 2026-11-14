// Conteúdo da área de membros: lido do banco (editado pelo painel /admin/conteudo).
// Se ainda não houver nada salvo, usa o padrão de lib/member-content.js.
import { admin } from './supabase.js';
import { AULAS, EXECUTORES, LINKS, INFORMACOES } from './member-content.js';

const TABLE = 'member_content';
const ROW = 'main';

export function defaultContent() {
  return JSON.parse(JSON.stringify({ aulas: AULAS, executores: EXECUTORES, links: LINKS, info: INFORMACOES }));
}

// ---------- validação ----------
class ContentError extends Error {}
const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
function str(value, field, max, { required = false } = {}) {
  const v = typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim();
  if (required && !v) throw new ContentError(`Preencha "${field}"`);
  if (v.length > max) throw new ContentError(`"${field}" passou de ${max} caracteres`);
  return v;
}
function id(value, field) {
  const v = str(value, field, 40, { required: true }).toLowerCase();
  if (!ID.test(v)) throw new ContentError(`"${field}" deve ter só letras minúsculas, números e hífen (ex.: aula-03). Recebido: ${v}`);
  return v;
}
function url(value, field) {
  const v = str(value, field, 600);
  if (!v) return '';
  if (v.startsWith('/assets/') || v.startsWith('assets/')) return v;
  try { const u = new URL(v); if (u.protocol === 'https:' && !u.username && !u.password) return u.href; } catch {}
  throw new ContentError(`"${field}" precisa começar com https:// ou /assets/. Recebido: ${v.slice(0, 80)}`);
}
function list(value, field, max) {
  if (value == null) return [];
  if (!Array.isArray(value)) throw new ContentError(`"${field}" está em formato inválido`);
  if (value.length > max) throw new ContentError(`"${field}" tem itens demais (máximo ${max})`);
  return value;
}
function unique(items, label) {
  const seen = new Set();
  for (const item of items) { if (seen.has(item.id)) throw new ContentError(`${label} com id repetido: ${item.id}`); seen.add(item.id); }
  return items;
}
const DATE = v => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : undefined);

export function validateContent(input) {
  if (!input || typeof input !== 'object') throw new ContentError('Conteúdo inválido');
  const allLessonIds = new Set();
  const aulas = unique(list(input.aulas, 'Trilhas de aulas', 30).map((t, i) => ({
    id: id(t.id, `Trilha ${i + 1} · id`),
    titulo: str(t.titulo, `Trilha ${i + 1} · título`, 120, { required: true }),
    instrutor: str(t.instrutor, `Trilha ${i + 1} · instrutor`, 120),
    descricao: str(t.descricao, `Trilha ${i + 1} · descrição`, 400),
    itens: unique(list(t.itens, `Aulas da trilha ${i + 1}`, 200).map((a, j) => {
      const lesson = {
        id: id(a.id, `Trilha ${i + 1}, aula ${j + 1} · id`),
        numero: str(a.numero, 'número', 6),
        titulo: str(a.titulo, `Trilha ${i + 1}, aula ${j + 1} · título`, 160, { required: true }),
        descricao: str(a.descricao, 'descrição da aula', 300),
        src: url(a.src, `Aula "${a.titulo || j + 1}" · vídeo`),
        poster: url(a.poster, `Aula "${a.titulo || j + 1}" · capa`),
        duracao: str(a.duracao, 'duração', 12),
        novo: a.novo === true,
        ...(DATE(a.avisadoEm) ? { avisadoEm: DATE(a.avisadoEm) } : {})
      };
      if (allLessonIds.has(lesson.id)) throw new ContentError(`Aula com id repetido em outra trilha: ${lesson.id}`);
      allLessonIds.add(lesson.id);
      return lesson;
    }), `Aula na trilha ${i + 1}`)
  })), 'Trilha');

  const executores = unique(list(input.executores, 'Executores', 50).map((e, i) => {
    const tipo = e.tipo === 'protegido' ? 'protegido' : 'normal';
    return {
      id: id(e.id, `Executor ${i + 1} · id`), tipo,
      titulo: str(e.titulo, `Executor ${i + 1} · título`, 120, { required: true }),
      subtitulo: str(e.subtitulo, 'subtítulo', 120),
      sistema: str(e.sistema, 'sistema', 80),
      status: e.status === 'em-breve' ? 'em-breve' : 'disponivel',
      descricao: str(e.descricao, 'descrição do executor', 400),
      url: tipo === 'protegido' ? '' : url(e.url, `Executor "${e.titulo || i + 1}" · link`),
      fonte: str(e.fonte, 'fonte', 40),
      versao: str(e.versao, 'versão', 20),
      destaque: e.destaque === true
    };
  }), 'Executor');
  if (executores.filter(e => e.tipo === 'protegido').length > 1) throw new ContentError('Só pode haver um executor do tipo "protegido" (Kraken App)');
  if (executores.filter(e => e.destaque).length > 1) throw new ContentError('Só um executor pode ficar em destaque');

  const links = unique(list(input.links, 'Grupos de links', 30).map((g, i) => ({
    id: id(g.id, `Grupo ${i + 1} · id`),
    titulo: str(g.titulo, `Grupo ${i + 1} · título`, 120, { required: true }),
    descricao: str(g.descricao, 'descrição do grupo', 300),
    itens: list(g.itens, `Links do grupo ${i + 1}`, 200).map((l, j) => ({
      titulo: str(l.titulo, `Grupo ${i + 1}, link ${j + 1} · título`, 160, { required: true }),
      descricao: str(l.descricao, 'descrição do link', 300),
      url: url(l.url, `Link "${l.titulo || j + 1}"`),
      fonte: str(l.fonte, 'fonte', 40),
      download: l.download === true,
      novo: l.novo === true
    }))
  })), 'Grupo de links');
  if (links.some(g => g.id === 'executores')) throw new ContentError('O id "executores" é reservado (esse grupo é montado sozinho)');

  const info = input.info || {};
  const abas = ['inicio', 'aulas', 'downloads', 'comunidade', 'mentoria', 'ajuda'];
  const OLD = { executores: 'downloads', links: 'downloads', informacoes: 'ajuda' };
  const ACOES = ['download', 'aula', 'gatilho', 'comunidade'];
  const out = {
    aulas, executores, links,
    info: {
      passos: list(info.passos, 'Primeiros passos', 12).map((p, i) => ({
        titulo: str(p.titulo, `Passo ${i + 1} · título`, 120, { required: true }),
        descricao: str(p.descricao, 'descrição do passo', 300),
        aba: abas.includes(OLD[p.aba] || p.aba) ? (OLD[p.aba] || p.aba) : '',
        aulaId: allLessonIds.has(p.aulaId) ? p.aulaId : '',
        acao: ACOES.includes(p.acao) ? p.acao : ''
      })),
      gatilhos: list(info.gatilhos, 'Comandos prontos', 20).map((g, i) => ({
        titulo: str(g.titulo, `Comando ${i + 1} · título`, 80, { required: true }),
        texto: str(g.texto, `Comando ${i + 1} · texto`, 2000, { required: true })
      })),
      avisos: list(info.avisos, 'Avisos', 20).map((a, i) => str(typeof a === 'object' ? a.texto : a, `Aviso ${i + 1}`, 300, { required: true })),
      perguntas: list(info.perguntas, 'Perguntas frequentes', 40).map((q, i) => ({
        p: str(q.p, `Pergunta ${i + 1}`, 200, { required: true }), r: str(q.r, `Resposta ${i + 1}`, 1200, { required: true })
      }))
    }
  };
  if (JSON.stringify(out).length > 400_000) throw new ContentError('Conteúdo grande demais');
  return out;
}
export { ContentError };

// ---------- leitura e gravação ----------
export async function loadContent() {
  try {
    const { data, error } = await admin().from(TABLE).select('data, updated_at, updated_by').eq('id', ROW).maybeSingle();
    if (error) throw error;
    if (data?.data) return { content: validateContent(data.data), source: 'painel', updated_at: data.updated_at, updated_by: data.updated_by };
  } catch (err) {
    // Tabela ainda não criada ou conteúdo inválido: segue com o padrão, sem derrubar a área de membros.
    console.warn('[content] usando conteúdo padrão: ' + (err?.code || err?.message || 'erro'));
  }
  return { content: defaultContent(), source: 'padrao', updated_at: null, updated_by: null };
}

export async function saveContent(input, by = 'admin') {
  const content = validateContent(input);
  const { error } = await admin().from(TABLE).upsert({ id: ROW, data: content, updated_at: new Date().toISOString(), updated_by: String(by).slice(0, 120) }, { onConflict: 'id' });
  if (error) throw error;
  return content;
}

export async function resetContent() {
  const { error } = await admin().from(TABLE).delete().eq('id', ROW);
  if (error) throw error;
}
