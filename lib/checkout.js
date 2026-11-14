import { createHash, createHmac } from 'node:crypto';

// Versão dos Termos/Privacidade aceitos no checkout. Mude a data quando alterar os textos legais.
export const TERMS_VERSION = '2026-10-30';

export const BASE = { id: 'base', title: 'Kraken AI · Vitalício', price: 5000, reference_price: 15000 };
export const EXTRAS = {
  desktop: { id: 'desktop', title: 'Kraken Desktop .exe', price: 25000, reference_price: 50000, badge: 'EM BREVE', description: 'Pré-lançamento do app para download · a data será anunciada', coming_soon: true },
  remote: { id: 'remote', title: 'Instalação remota + call', price: 8000, reference_price: 29000, badge: 'CALL AO VIVO + ANYDESK', description: 'Call ao vivo para instalar e configurar o Kraken com você via AnyDesk' },
  network: { id: 'network', title: 'Grupo Network', price: 0, reference_price: 10000, badge: 'BÔNUS GRATUITO', description: 'Adicione a comunidade Network ao seu plano sem pagar nada a mais' }
};
export function orderFromIds(ids) {
  if (!Array.isArray(ids) || ids.length > 3 || ids.some(id => typeof id !== 'string' || !Object.hasOwn(EXTRAS, id) || EXTRAS[id].coming_soon)) throw new Error('invalid_items');
  const unique = [...new Set(ids)];
  // Remote already includes Network. Never charge it twice.
  const items = unique.filter(id => !(id === 'network' && unique.includes('remote'))).sort().map(id => EXTRAS[id]);
  return { items, total: BASE.price + items.reduce((sum, item) => sum + item.price, 0) };
}
export function checkoutProduct() {
  const allow = (process.env.BRAVOPAY_KRAKEN_PRODUCT_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
  const product = process.env.BRAVOPAY_CHECKOUT_PRODUCT_ID || allow[0];
  if (!product || !allow.includes(product)) throw new Error('checkout_not_configured');
  return product;
}
export function checkoutKey(requestId, email, name, total, items) {
  if (!process.env.SESSION_SECRET) throw new Error('checkout_not_configured');
  return 'liberty/' + createHmac('sha256', process.env.SESSION_SECRET)
    .update(JSON.stringify({ requestId, email, name, total, items: items.map(i => i.id) })).digest('hex');
}
export function pollReason(transactionId) { return 'checkout_poll_' + createHash('sha256').update(transactionId).digest('hex').slice(0, 32); }
export function attribution(input) {
  const result = {};
  for (const field of ['source', 'medium', 'campaign', 'content', 'term', 'fbclid', 'gclid', 'ttclid']) {
    if (typeof input?.[field] === 'string') result[field] = input[field].slice(0, 200);
  }
  return result;
}
