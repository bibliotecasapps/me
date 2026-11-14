import { sign, verify } from './session.js';

// Passe de mídia: cookie curto emitido pela área de membros (após conferir o acesso no banco)
// e exigido pelo middleware para abrir vídeos e arquivos em /assets/videos e /assets/downloads.
// Um aluno revogado perde a mídia em no máximo MEDIA_TTL.
export const MEDIA_COOKIE = 'kraken_media';
export const MEDIA_TTL = 6 * 60 * 60;
export const PROTECTED_PREFIXES = ['/assets/videos/', '/assets/downloads/'];

export function mediaCookie(subject, clear = false) {
  const now = Math.floor(Date.now() / 1000);
  const token = clear ? '' : sign({ kind: 'media', subject, iat: now, exp: now + MEDIA_TTL });
  return `${MEDIA_COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/assets; Max-Age=${clear ? 0 : MEDIA_TTL}`;
}

export function hasMediaPass(cookieHeader) {
  const part = String(cookieHeader || '').split(';').map(p => p.trim()).find(p => p.startsWith(MEDIA_COOKIE + '='));
  if (!part) return false;
  try { return verify(part.slice(MEDIA_COOKIE.length + 1))?.kind === 'media'; }
  catch { return false; }
}

export function isProtectedPath(pathname) {
  return PROTECTED_PREFIXES.some(prefix => pathname.startsWith(prefix));
}
