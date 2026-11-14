import { json } from '../lib/http.js';

const pages = new Map([
  ['/members', '/api/members'],
  ['/admin', '/api/owner-panel'],
  ['/admin/conteudo', '/api/owner-content-panel']
]);

const routes = new Map([
  ['/api/admin/aluno', () => import('./admin/aluno.js')],
  ['/api/admin/bravopay-import', () => import('./admin/bravopay-import.js')],
  ['/api/admin/checkout-orders', () => import('./admin/checkout-orders.js')],
  ['/api/admin/content', () => import('./admin/content.js')],
  ['/api/admin/delivery-audit', () => import('./admin/delivery-audit.js')],
  ['/api/admin/email-trace', () => import('./admin/email-trace.js')],
  ['/api/admin/grant', () => import('./admin/grant.js')],
  ['/api/admin/list', () => import('./admin/list.js')],
  ['/api/admin/mentoria', () => import('./admin/mentoria.js')],
  ['/api/admin/notify-lesson', () => import('./admin/notify-lesson.js')],
  ['/api/admin/revoke', () => import('./admin/revoke.js')],
  ['/api/admin/run-recovery', () => import('./admin/run-recovery.js')],
  ['/api/admin/send-access', () => import('./admin/send-access.js')],
  ['/api/admin/suporte', () => import('./admin/suporte.js')],
  ['/api/app-access', () => import('./app-access.js')],
  ['/api/auth/login', () => import('./auth/login.js')],
  ['/api/auth/owner-code', () => import('./auth/owner-code.js')],
  ['/api/auth/password-reset-confirm', () => import('./auth/password-reset-confirm.js')],
  ['/api/auth/password-reset-request', () => import('./auth/password-reset-request.js')],
  ['/api/auth/register', () => import('./auth/register.js')],
  ['/api/chat', () => import('./chat.js')],
  ['/api/checkout', () => import('./checkout.js')],
  ['/api/config', () => import('./config.js')],
  ['/api/cron/recovery', () => import('./cron/recovery.js')],
  ['/api/email/unsubscribe', () => import('./email/unsubscribe.js')],
  ['/api/logout', () => import('./logout.js')],
  ['/api/me', () => import('./me.js')],
  ['/api/members', () => import('./members.js')],
  ['/api/owner-content-panel', () => import('./owner-content-panel.js')],
  ['/api/owner-panel', () => import('./owner-panel.js')],
  ['/api/suporte-imagem', () => import('./suporte-imagem.js')],
  ['/api/suporte', () => import('./suporte.js')],
  ['/api/webhooks/bravopay', () => import('./webhooks/bravopay.js')],
  ['/api/webhooks/payments', () => import('./webhooks/payments.js')],
]);

export async function dispatch(req, res) {
  const pathname = new URL(req.url, 'http://localhost').pathname.replace(/\/$/, '');
  const load = routes.get(pages.get(pathname) || pathname);
  if (!load) return json(res, 404, { error: 'not_found' });
  const { default: handler } = await load();
  return handler(req, res);
}
