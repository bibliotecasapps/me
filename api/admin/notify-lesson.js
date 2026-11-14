import { adminAuthorized } from '../../lib/owner.js';
import { admin } from '../../lib/supabase.js';
import { json, readJson, originFromReq } from '../../lib/http.js';
import { loadContent, saveContent } from '../../lib/content-store.js';
import { lessonEmail, sendBatch, emailConfigured } from '../../lib/email.js';
import { unsubscribeUrl, optedOut } from '../../lib/unsubscribe.js';

async function recipients(db) {
  const all = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('authorized_emails').select('email').is('revoked_at', null).order('email', { ascending: true }).limit(1000);
    if (error) throw error;
    all.push(...(data || []).map(r => r.email));
    break; // limite de 1000 alunos por aviso (ver docs)
  }
  const blocked = await optedOut(db, all);
  return all.filter(e => !blocked.has(e));
}

// POST { lessonId, action: 'preview' } → quantos alunos receberiam.  POST { lessonId, confirm: true } → envia.
export default async function handler(req, res) {
  if (!adminAuthorized(req)) return json(res, 401, { error: 'unauthorized', message: 'Sua sessão de administrador expirou' });
  if (!emailConfigured()) return json(res, 503, { error: 'email_not_configured', message: 'O envio de e-mail não está configurado' });
  try {
    const url = new URL(req.url, 'https://x');
    const body = req.method === 'POST' ? await readJson(req) : {};
    const lessonId = String(body.lessonId || url.searchParams.get('lessonId') || '');
    const { content } = await loadContent();
    const trilha = content.aulas.find(t => t.itens.some(i => i.id === lessonId));
    const lesson = trilha?.itens.find(i => i.id === lessonId);
    if (!lesson) return json(res, 404, { error: 'lesson_not_found', message: 'Aula não encontrada. Salve o conteúdo antes de avisar' });
    if (!lesson.src) return json(res, 400, { error: 'lesson_draft', message: 'Aula sem vídeo (rascunho). Coloque o link e salve antes de avisar' });
    const db = admin();
    const list = await recipients(db);
    if (req.method === 'GET' || body.action === 'preview') return json(res, 200, { recipients: list.length, already_notified_at: lesson.avisadoEm || null });
    if (req.method !== 'POST' || body.confirm !== true) return json(res, 400, { error: 'confirm_required' });
    const origin = originFromReq(req);
    const emails = list.map(to => lessonEmail({ to, lesson, trilha: trilha.titulo, origin, unsubscribeUrl: unsubscribeUrl(origin, to) }));
    const result = await sendBatch(emails, `lesson/${lesson.id}/${Date.now()}`);
    lesson.avisadoEm = new Date().toISOString();
    await saveContent(content, 'aviso-de-aula');
    return json(res, result.failed ? 207 : 200, { ...result, message: result.failed ? `Enviado para ${result.sent} aluno(s); ${result.failed} falharam (limite do Resend?). Tente de novo mais tarde.` : `Aviso enviado para ${result.sent} aluno(s).` });
  } catch (err) {
    console.error('[admin/notify-lesson] ' + (err?.code || err?.message));
    return json(res, 503, { error: 'notify_failed', message: 'Não foi possível enviar agora' });
  }
}
