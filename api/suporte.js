// Suporte do aluno (liberar o download do app com comprovante).
// GET  /api/suporte                          → { liberado, download?, chamados[] }
// POST { action: 'abrir', nome, imagem }     → abre chamado com a foto do comprovante (data:image/...)
// POST { action: 'mensagem', id, texto }     → mensagem no próprio chamado
import { json, readJson } from '../lib/http.js';
import { sameOrigin } from '../lib/owner.js';
import { identity, cleanName } from '../lib/community.js';
import { loadContent, defaultContent } from '../lib/content-store.js';
import { downloadLiberado, meusChamados, abrirChamado, enviarMensagem, chamadoDoAluno, parseImage, cleanText, NotReady } from '../lib/support.js';

async function installerUrl() {
  const base = defaultContent().executores.find(e => e.destaque);
  return base?.url || null;
}

export default async function handler(req, res) {
  let who;
  try { who = await identity(req); } catch { return json(res, 500, { error: 'server_error' }); }
  if (!who) return json(res, 401, { error: 'unauthorized', message: 'Entre na área de membros para falar com o suporte.' });

  try {
    if (req.method === 'GET') {
      if (who.owner) return json(res, 200, { liberado: true, download: await installerUrl(), chamados: [], owner: true });
      const [liberado, chamados] = await Promise.all([downloadLiberado(who.email), meusChamados(who.email)]);
      return json(res, 200, { liberado, download: liberado ? await installerUrl() : null, chamados });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
    if (!sameOrigin(req)) return json(res, 403, { error: 'forbidden' });
    if (who.owner) return json(res, 400, { error: 'owner', message: 'Os sócios respondem pelo painel admin → Comprovantes.' });
    const body = await readJson(req);

    if (body.action === 'abrir') {
      const nome = cleanName(body.nome) || cleanText(body.nome, 60);
      if (!nome) return json(res, 400, { error: 'invalid_name', message: 'Escreva seu nome completo.' });
      const imagem = parseImage(body.imagem);
      if (!imagem) return json(res, 400, { error: 'invalid_image', message: 'Envie uma foto ou print do comprovante (JPG ou PNG).' });
      const r = await abrirChamado({ email: who.email, nome, imagem });
      if (r.erro === 'ja_aberto') return json(res, 409, { error: 'already_open', message: 'Você já tem um comprovante em análise. Aguarde a resposta aqui mesmo.' });
      if (r.erro === 'limite') return json(res, 429, { error: 'too_many', message: 'Muitos envios hoje. Fale com o suporte pela mensagem do seu chamado.' });
      return json(res, 200, { ok: true, chamados: await meusChamados(who.email) });
    }

    if (body.action === 'mensagem') {
      const id = Number(body.id);
      const texto = cleanText(body.texto);
      if (!texto) return json(res, 400, { error: 'invalid_body', message: 'Escreva a mensagem (até 2000 letras).' });
      if (!Number.isSafeInteger(id) || !(await chamadoDoAluno(id, who.email))) return json(res, 404, { error: 'not_found' });
      await enviarMensagem(id, 'aluno', texto);
      return json(res, 200, { ok: true, chamados: await meusChamados(who.email) });
    }
    return json(res, 400, { error: 'invalid_action' });
  } catch (err) {
    if (err instanceof NotReady) return json(res, 503, { error: 'not_ready', message: 'O suporte ainda está sendo configurado. Tente mais tarde.' });
    console.error('[suporte] ' + (err?.code || err?.name || 'error'));
    return json(res, 500, { error: 'server_error', message: 'Não foi possível concluir agora. Tente de novo.' });
  }
}
