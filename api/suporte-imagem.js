// Foto do comprovante: só o dono do chamado ou os sócios.
// GET /api/suporte-imagem?id=123
import { text } from '../lib/http.js';
import { identity } from '../lib/community.js';
import { imagemDoChamado } from '../lib/support.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return text(res, 405, 'Método não permitido');
  try {
    const who = await identity(req);
    if (!who) return text(res, 401, 'Entre para ver o comprovante');
    const id = Number(new URL(req.url, 'http://local').searchParams.get('id'));
    if (!Number.isSafeInteger(id)) return text(res, 400, 'Chamado inválido');
    const img = await imagemDoChamado(id);
    if (!img || !img.receipt_data || (!who.owner && img.email !== who.email)) return text(res, 404, 'Não encontrado');
    const buf = Buffer.from(img.receipt_data, 'base64');
    res.statusCode = 200;
    res.setHeader('Content-Type', img.receipt_mime || 'image/jpeg');
    res.setHeader('Content-Length', String(buf.length));
    res.setHeader('Cache-Control', 'private, max-age=600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'");
    return res.end(buf);
  } catch {
    return text(res, 500, 'Erro ao abrir o comprovante');
  }
}
