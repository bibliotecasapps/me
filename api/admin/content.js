import { adminAuthorized } from '../../lib/owner.js';
import { json, readJson } from '../../lib/http.js';
import { loadContent, saveContent, resetContent, defaultContent, ContentError } from '../../lib/content-store.js';

// Painel /admin/conteudo: lê e grava aulas, executores, links e informações.
export default async function handler(req, res) {
  if (!adminAuthorized(req)) return json(res, 401, { error: 'unauthorized', message: 'Sua sessão de administrador expirou' });
  try {
    // Leitura também por POST: o navegador só manda o cabeçalho Origin (exigido no painel) em POST/PUT.
    const body = req.method === 'GET' ? {} : await readJson(req);
    if (req.method === 'GET' || (req.method === 'POST' && body?.action === 'load')) {
      const loaded = await loadContent();
      return json(res, 200, { ...loaded, defaults: defaultContent() });
    }
    if (req.method === 'PUT') {
      const content = await saveContent(body?.content, 'painel');
      return json(res, 200, { ok: true, content, source: 'painel', updated_at: new Date().toISOString(), message: 'Conteúdo salvo. A área de membros já mostra a nova versão' });
    }
    if (req.method === 'POST' && body?.action === 'reset') {
      await resetContent();
      return json(res, 200, { ok: true, content: defaultContent(), source: 'padrao', message: 'Conteúdo voltou ao padrão do arquivo lib/member-content.js' });
    }
    return json(res, 405, { error: 'method_not_allowed' });
  } catch (err) {
    if (err instanceof ContentError) return json(res, 400, { error: 'invalid_content', message: err.message });
    console.error('[admin/content] ' + (err?.code || err?.name || 'error'));
    const missingTable = err?.code === '42P01' || err?.code === 'PGRST205';
    return json(res, 503, { error: missingTable ? 'table_missing' : 'save_failed', message: missingTable ? 'A tabela member_content ainda não existe. Rode o SQL de docs/supabase/001_member_content.sql no Supabase' : 'Não foi possível salvar agora. Tente de novo' });
  }
}
