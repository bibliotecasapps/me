// Painel admin · Comprovantes / suporte. Tudo por POST.
// { action: 'lista', status? } | { action: 'ver', id } | { action: 'responder', id, texto }
// { action: 'aprovar' | 'recusar', id, texto? } | { action: 'pendentes' }
import { adminAuthorized } from '../../lib/owner.js';
import { json, readJson } from '../../lib/http.js';
import { listarChamados, verChamado, enviarMensagem, decidir, contarPendentes, cleanText, NotReady } from '../../lib/support.js';

export default async function handler(req, res) {
  if (!adminAuthorized(req)) return json(res, 401, { error: 'unauthorized', message: 'Sua sessão de administrador expirou. Entre de novo.' });
  if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
  const body = await readJson(req);
  try {
    if (body.action === 'pendentes') return json(res, 200, { pendentes: await contarPendentes() });
    if (body.action === 'lista') return json(res, 200, { chamados: await listarChamados(body.status) });

    const id = Number(body.id);
    if (!Number.isSafeInteger(id)) return json(res, 400, { error: 'invalid_id' });
    const atual = await verChamado(id);
    if (!atual) return json(res, 404, { error: 'not_found', message: 'Chamado não encontrado.' });

    if (body.action === 'ver') return json(res, 200, { chamado: atual });
    if (body.action === 'responder') {
      const texto = cleanText(body.texto);
      if (!texto) return json(res, 400, { error: 'invalid_body', message: 'Escreva a resposta (até 2000 letras).' });
      await enviarMensagem(id, 'admin', texto);
      return json(res, 200, { ok: true, chamado: await verChamado(id) });
    }
    if (body.action === 'aprovar' || body.action === 'recusar') {
      const texto = cleanText(body.texto);
      if (texto) await enviarMensagem(id, 'admin', texto);
      await decidir(id, body.action === 'aprovar' ? 'aprovado' : 'recusado', 'admin');
      return json(res, 200, { ok: true, message: body.action === 'aprovar' ? 'Download liberado para o aluno.' : 'Comprovante recusado.', chamado: await verChamado(id) });
    }
    return json(res, 400, { error: 'invalid_action' });
  } catch (err) {
    if (err instanceof NotReady) return json(res, 503, { error: 'not_ready', message: 'Falta criar as tabelas do suporte no Supabase (arquivo supabase/suporte.sql).' });
    console.error('[admin/suporte] ' + (body?.action || '') + ' ' + (err?.code || err?.name || 'error'));
    return json(res, 500, { error: 'server_error', message: 'Não foi possível concluir agora. Tente de novo.' });
  }
}
