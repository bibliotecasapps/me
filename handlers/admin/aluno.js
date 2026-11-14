// Painel admin · gestão de alunos. Tudo por POST (o navegador só manda Origin em POST).
// { action: 'resumo' | 'lista' | 'compras' }                      → leitura geral
// { action: 'ver', email }                                         → ficha completa do aluno
// { action: 'liberar' | 'bloquear' | 'reenviar', email }           → acesso à área de membros
// { action: 'plano', email, plano: 'sem-acesso'|'membro'|'mentoria' }
// { action: 'mentoria', email, ativa: true|false }
// { action: 'senha-email' | 'senha-link', email }                  → link para criar nova senha
// { action: 'nome', email, nome }
import { adminAuthorized } from '../../lib/owner.js';
import { json, readJson, validEmail, originFromReq } from '../../lib/http.js';
import { sendAccess } from '../../lib/send-access.js';
import {
  verAluno, listarAlunos, resumo, ultimasCompras, liberarAcesso, bloquearAcesso,
  definirPlano, definirMentoria, salvarNome, linkNovaSenha, PLANOS
} from '../../lib/admin-students.js';

export default async function handler(req, res) {
  if (!adminAuthorized(req)) return json(res, 401, { error: 'unauthorized', message: 'Sua sessão de administrador expirou. Entre de novo.' });
  if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
  const body = await readJson(req);
  const action = body?.action;

  try {
    if (action === 'resumo') return json(res, 200, await resumo());
    if (action === 'lista') return json(res, 200, { alunos: await listarAlunos(body.busca) });
    if (action === 'compras') return json(res, 200, { compras: await ultimasCompras() });

    const email = validEmail(body?.email);
    if (!email) return json(res, 400, { error: 'invalid_email', message: 'Digite um e-mail válido.' });
    const pronto = async message => json(res, 200, { ok: true, message, aluno: await verAluno(email) });

    switch (action) {
      case 'ver': return json(res, 200, { aluno: await verAluno(email) });
      case 'liberar': {
        await liberarAcesso(email, { notes: typeof body.notes === 'string' ? body.notes.slice(0, 500) : null });
        if (body.enviar === false) return pronto('Acesso liberado.');
        const r = await sendAccess(email, req).catch(() => ({ email_sent: false }));
        return pronto(r.email_sent ? 'Acesso liberado e e-mail de boas-vindas enviado.' : 'Acesso liberado, mas o e-mail não saiu. Tente "Reenviar e-mail" em 1 minuto.');
      }
      case 'bloquear': await bloquearAcesso(email); return pronto('Acesso bloqueado. O aluno não entra mais na área de membros.');
      case 'reenviar': {
        const r = await sendAccess(email, req);
        return pronto(r.email_sent ? 'E-mail de acesso reenviado.' : (r.message || 'O e-mail não saiu.'));
      }
      case 'plano': {
        if (!Object.hasOwn(PLANOS, body.plano)) return json(res, 400, { error: 'invalid_plan', message: 'Escolha um plano da lista.' });
        await definirPlano(email, body.plano);
        return pronto(`Plano alterado para: ${PLANOS[body.plano]}.`);
      }
      case 'mentoria': await definirMentoria(email, body.ativa === true); return pronto(body.ativa === true ? 'Mentoria liberada.' : 'Mentoria bloqueada.');
      case 'senha-email': {
        const r = await linkNovaSenha(email, originFromReq(req), { enviar: true });
        if (r.erro) return json(res, 502, { error: 'send_failed', message: r.erro });
        return pronto('Link para criar nova senha enviado por e-mail (vale 30 minutos).');
      }
      case 'senha-link': {
        const r = await linkNovaSenha(email, originFromReq(req), { enviar: false });
        return json(res, 200, { ok: true, link: r.link, message: 'Link criado. Vale 30 minutos e funciona uma vez só.' });
      }
      case 'nome': {
        const nome = await salvarNome(email, body.nome);
        if (!nome) return json(res, 400, { error: 'invalid_name', message: 'Use um nome com 2 a 32 letras, sem e-mail.' });
        return pronto('Nome salvo.');
      }
      default: return json(res, 400, { error: 'invalid_action' });
    }
  } catch (err) {
    console.error('[admin/aluno] ' + action + ' ' + (err?.code || err?.name || 'error'));
    return json(res, 500, { error: 'server_error', message: 'Não foi possível concluir agora. Tente de novo.' });
  }
}
