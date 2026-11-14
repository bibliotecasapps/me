// Envia eventos do funil para Meta Pixel e Google Analytics 4,
// somente com consentimento (ver consent.js) e somente se os IDs estiverem preenchidos.
(() => {
  const cfg = window.KRAKEN_TRACKING || {};
  const metaId = /^\d{6,20}$/.test(cfg.metaPixelId || '') ? cfg.metaPixelId : '';
  const gaId = /^G-[A-Z0-9]{4,15}$/.test(cfg.ga4Id || '') ? cfg.ga4Id : '';
  const pending = [];
  let metaReady = false, gaReady = false;

  const MAP = {
    view_content: { meta: ['track', 'ViewContent'], ga: 'view_item' },
    cta_click: { meta: ['trackCustom', 'CliqueComprar'], ga: 'cta_click' },
    begin_checkout: { meta: ['track', 'InitiateCheckout'], ga: 'begin_checkout' },
    add_payment_info: { meta: ['track', 'AddPaymentInfo'], ga: 'add_payment_info' },
    purchase: { meta: ['track', 'Purchase'], ga: 'purchase' }
  };

  function sendMeta(name, data) {
    const m = MAP[name]; if (!m || !window.fbq) return;
    const params = data.value != null ? { value: data.value, currency: data.currency || 'BRL', content_name: 'Kraken AI' } : { content_name: 'Kraken AI' };
    window.fbq(m.meta[0], m.meta[1], params, data.transaction_id ? { eventID: data.transaction_id } : undefined);
  }
  function sendGa(name, data) {
    const m = MAP[name]; if (!m || !window.gtag) return;
    const params = { currency: data.currency || 'BRL', ...(data.value != null ? { value: data.value } : {}), ...(data.transaction_id ? { transaction_id: data.transaction_id } : {}), items: [{ item_id: 'kraken-vitalicio', item_name: 'Kraken AI · Vitalício' }] };
    window.gtag('event', m.ga, params);
  }

  window.krakenTrack = (name, data = {}) => {
    if (name === 'purchase' && data.transaction_id) {
      const key = 'kraken_purchase_sent_' + data.transaction_id;
      try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch {}
    }
    pending.push([name, data]);
    if (metaReady) sendMeta(name, data);
    if (gaReady) sendGa(name, data);
  };

  function loadMeta() {
    if (!metaId || metaReady) return;
    /* eslint-disable */
    !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
    /* eslint-enable */
    window.fbq('init', metaId); window.fbq('track', 'PageView');
    metaReady = true; pending.forEach(([n, d]) => sendMeta(n, d));
  }
  function loadGa() {
    if (!gaId || gaReady) return;
    const s = document.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + gaId; document.head.append(s);
    window.dataLayer = window.dataLayer || []; window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date()); window.gtag('config', gaId, { anonymize_ip: true });
    gaReady = true; pending.forEach(([n, d]) => sendGa(n, d));
  }
  function init() {
    if (!window.krakenConsent) return;
    window.krakenConsent.whenGranted('marketing', loadMeta);
    window.krakenConsent.whenGranted('medicao', loadGa);
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init) : init();
})();
