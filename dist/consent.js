/* Kraken AI — consentimento de cookies (LGPD)
 *
 * Categorias:
 *  - essenciais: sempre ligados (login, pagamento, segurança). Não dependem de consentimento.
 *  - medicao: estatísticas de visita (ex.: Google Analytics, Vercel Analytics).
 *  - marketing: pixels de anúncio (ex.: Meta Pixel, TikTok Pixel, Google Ads).
 *
 * Hoje o site NÃO carrega nenhum script de medição ou marketing. Para adicionar um pixel
 * no futuro, carregue-o só depois do consentimento:
 *
 *   window.krakenConsent.whenGranted('marketing', () => { ...código do pixel... });
 *
 * O botão "Preferências de cookies" (data-cookie-settings) reabre o banner.
 */
(() => {
  const KEY = 'kraken_consent_v1';
  const VERSION = 1;
  const listeners = { medicao: [], marketing: [] };
  let state = read();

  function read() {
    try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && v.version === VERSION ? v : null; }
    catch { return null; }
  }
  function save(choice) {
    state = { version: VERSION, medicao: !!choice.medicao, marketing: !!choice.marketing, at: new Date().toISOString() };
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* navegação privada: vale só nesta página */ }
    for (const cat of Object.keys(listeners)) if (state[cat]) { listeners[cat].splice(0).forEach(fn => { try { fn(); } catch {} }); }
    document.dispatchEvent(new CustomEvent('kraken:consent', { detail: state }));
  }

  window.krakenConsent = {
    get: () => state,
    whenGranted(category, fn) {
      if (state?.[category]) { try { fn(); } catch {} } else if (listeners[category]) listeners[category].push(fn);
    },
    open: () => render(true)
  };

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) k === 'text' ? node.textContent = v : node.setAttribute(k, v);
    node.append(...children);
    return node;
  }

  function render(showPrefs = false) {
    document.querySelector('.cookie-banner')?.remove();
    const box = el('section', { class: 'cookie-banner', role: 'dialog', 'aria-live': 'polite', 'aria-label': 'Aviso de cookies' });
    const title = el('h2', { text: 'Cookies e privacidade' });
    const text = el('p');
    text.append('Usamos cookies essenciais para login, pagamento e segurança. Com sua permissão, também podemos usar cookies de medição e marketing. Saiba mais na ',
      el('a', { href: '/cookies', text: 'Política de Cookies' }), ' e na ', el('a', { href: '/privacidade', text: 'Política de Privacidade' }), '.');
    box.append(title, text);

    const prefs = el('div', { class: 'cookie-prefs' });
    const row = (name, label, help, checked, disabled) => {
      const input = el('input', { type: 'checkbox', name });
      input.checked = checked; input.disabled = disabled;
      const copy = el('span'); copy.append(label, el('small', { text: help }));
      return el('label', {}, [input, copy]);
    };
    prefs.append(
      row('essenciais', 'Essenciais', 'Sempre ativos: login, carrinho, pagamento e proteção contra abuso.', true, true),
      row('medicao', 'Medição', 'Estatísticas de visitas para melhorar o site.', !!state?.medicao, false),
      row('marketing', 'Marketing', 'Pixels de anúncios para medir campanhas.', !!state?.marketing, false)
    );
    prefs.hidden = !showPrefs;
    box.append(prefs);

    const actions = el('div', { class: 'cookie-actions' });
    const btnEssential = el('button', { type: 'button', text: 'Só essenciais' });
    const btnPrefs = el('button', { type: 'button', text: showPrefs ? 'Salvar escolhas' : 'Personalizar' });
    const btnAccept = el('button', { type: 'button', class: 'cookie-accept', text: 'Aceitar todos' });
    actions.append(btnEssential, btnPrefs, btnAccept);
    box.append(actions);

    const close = () => box.remove();
    btnAccept.addEventListener('click', () => { save({ medicao: true, marketing: true }); close(); });
    btnEssential.addEventListener('click', () => { save({ medicao: false, marketing: false }); close(); });
    btnPrefs.addEventListener('click', () => {
      if (prefs.hidden) { prefs.hidden = false; btnPrefs.textContent = 'Salvar escolhas'; return; }
      save({ medicao: prefs.querySelector('[name=medicao]').checked, marketing: prefs.querySelector('[name=marketing]').checked });
      close();
    });
    document.body.append(box);
  }

  function init() {
    document.addEventListener('click', event => {
      const trigger = event.target.closest?.('[data-cookie-settings]');
      if (trigger) { event.preventDefault(); render(true); }
    });
    if (!state) render(false);
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init) : init();
})();
