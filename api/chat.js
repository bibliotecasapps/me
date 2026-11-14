// Chat da área de membros.
// GET  /api/chat?room=geral|mentoria&after=ID   → mensagens novas + quem sou eu
// POST /api/chat { action: 'send', room, body } | { action: 'name', name } | { action: 'delete', id } (só sócios)
import { json, readJson } from '../lib/http.js';
import { sameOrigin } from '../lib/owner.js';
import {
  ROOMS, identity, mentoriaAccess, profileName, saveProfileName, listMessages,
  postMessage, removeMessage, tooFast, cleanBody, cleanName
} from '../lib/community.js';

async function me(who) {
  if (who.owner) return { name: who.name, owner: true, mentoria: true };
  const [name, access] = await Promise.all([profileName(who.email), mentoriaAccess(who.email)]);
  return { name, owner: false, mentoria: access.allowed };
}

export default async function handler(req, res) {
  let who;
  try { who = await identity(req); } catch (err) {
    console.error('[chat] identity ' + (err?.code || 'error'));
    return json(res, 500, { error: 'server_error' });
  }
  if (!who) return json(res, 401, { error: 'unauthorized', message: 'Entre na área de membros para usar o chat.' });

  try {
    if (req.method === 'GET') {
      const url = new URL(req.url, 'http://local');
      const room = url.searchParams.get('room');
      const after = Math.max(0, Number(url.searchParams.get('after')) || 0);
      const profile = await me(who);
      if (!ROOMS[room]) return json(res, 200, { me: profile, messages: [] });
      if (room === 'mentoria' && !profile.mentoria) return json(res, 403, { me: profile, error: 'mentoria_locked' });
      const messages = (await listMessages(room, { after, staffView: who.owner }))
        .map(({ _email, ...m }) => ({ ...m, mine: !who.owner && _email === who.email }));
      return json(res, 200, { me: profile, messages });
    }

    if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
    if (!sameOrigin(req)) return json(res, 403, { error: 'forbidden' });
    const body = await readJson(req);

    if (body.action === 'name') {
      if (who.owner) return json(res, 400, { error: 'owner_name_fixed', message: 'A equipe sempre aparece como "Equipe Kraken".' });
      const name = cleanName(body.name);
      if (!name) return json(res, 400, { error: 'invalid_name', message: 'Use um nome com 2 a 32 letras, sem e-mail.' });
      await saveProfileName(who.email, name);
      return json(res, 200, { ok: true, name });
    }

    if (body.action === 'delete') {
      if (!who.owner) return json(res, 403, { error: 'forbidden' });
      const id = Number(body.id);
      if (!Number.isInteger(id) || id < 1) return json(res, 400, { error: 'invalid_id' });
      await removeMessage(id);
      return json(res, 200, { ok: true });
    }

    if (body.action === 'send') {
      const room = ROOMS[body.room] ? body.room : null;
      const text = cleanBody(body.body);
      if (!room) return json(res, 400, { error: 'invalid_room' });
      if (!text) return json(res, 400, { error: 'empty', message: 'Escreva uma mensagem antes de enviar.' });
      const profile = await me(who);
      if (room === 'mentoria' && !profile.mentoria) return json(res, 403, { error: 'mentoria_locked', message: 'A mentoria ainda não foi liberada para você.' });
      if (!who.owner && await tooFast(who.email)) return json(res, 429, { error: 'too_fast', message: 'Espere alguns segundos para mandar outra mensagem.' });
      const id = await postMessage({ room, email: who.email, name: profile.name, body: text, staff: who.owner });
      return json(res, 200, { ok: true, id });
    }

    return json(res, 400, { error: 'invalid_action' });
  } catch (err) {
    console.error('[chat] ' + (err?.code || err?.name || 'error'));
    const missing = ['42P01','PGRST205'].includes(err?.code);
    return json(res, 500, { error: missing ? 'chat_not_ready' : 'server_error', message: missing ? 'O chat ainda está sendo configurado.' : 'Não foi possível carregar o chat agora. Tente de novo.' });
  }
}
