// Vercel Routing Middleware (roda antes dos arquivos estáticos e do cache).
// Bloqueia vídeos e downloads para quem não abriu a área de membros logado.
import { hasMediaPass, isProtectedPath } from './lib/media.js';

export const config = {
  matcher: ['/assets/videos/:path*', '/assets/downloads/:path*'],
  runtime: 'nodejs'
};

export default function middleware(request) {
  const { pathname } = new URL(request.url);
  if (!isProtectedPath(pathname)) return;
  if (hasMediaPass(request.headers.get('cookie'))) return; // segue para o arquivo
  return new Response('Acesso restrito a alunos. Entre na área de membros.', {
    status: 401,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}
