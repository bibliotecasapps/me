// Página de vendas: leva os parâmetros de campanha (utm, fbclid…) para o checkout
// e registra o clique no botão de compra (só se o visitante aceitou medição/marketing).
(() => {
  const params = new URLSearchParams(location.search);
  const keep = new URLSearchParams();
  for (const [k, v] of params) if (/^utm_|^(fbclid|gclid|ttclid)$/.test(k)) keep.set(k, v.slice(0, 200));
  const query = keep.toString();
  document.querySelectorAll('a[href="/checkout"]').forEach(a => {
    if (query) a.href = '/checkout?' + query;
    if (a.dataset.track === 'cta') a.addEventListener('click', () => window.krakenTrack?.('cta_click', { place: 'vendas' }));
  });
  window.krakenTrack?.('view_content', { page: 'vendas' });
})();
