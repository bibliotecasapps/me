(() => {
  const form = document.querySelector('#buyer-form');
  const button = document.querySelector('#pay-button');
  const status = document.querySelector('#checkout-status');
  const bonusNote = document.querySelector('#bonus-note');
  const paymentDialog = document.querySelector('#payment-dialog');
  const paymentStatus = document.querySelector('#payment-status');
  const successDialog = document.querySelector('#success-dialog');
  let catalog, bonus, offset = 0, buyer, payment, pollTimer, busy = false, checking = false;
  let requestId = crypto.randomUUID(), identity = '';
  const chosenServices = new Set();
  const money = cents => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
  function serviceItems() { return catalog.extras.filter(item => chosenServices.has(item.id) && item.price > 0); }
  function orderTotal() { return catalog.base.price + serviceItems().reduce((sum, item) => sum + item.price, 0); }
  function renderOrder() {
    const items = serviceItems();
    button.querySelector('span').textContent = items.length ? 'Gerar Pix de ' + money(orderTotal()) : 'Gerar Pix de R$ 50';
    const summary = document.querySelector('#services-total');
    summary.hidden = items.length === 0;
    summary.textContent = 'Plano + ' + items.map(item => item.title).join(' + ') + ' · total ' + money(orderTotal());
    document.querySelector('#services-selected').textContent = items.length ? items.length + ' selecionado' + (items.length > 1 ? 's' : '') : 'opcional';
    renderBonus();
  }
  function renderServices() {
    const list = document.querySelector('#services-list');
    for (const item of catalog.extras.filter(item => item.price > 0 && !item.coming_soon)) {
      const label = document.createElement('label'); label.className = 'service-item';
      const input = document.createElement('input'); input.type = 'checkbox'; input.value = item.id;
      input.setAttribute('aria-label', 'Adicionar ' + item.title + ' por ' + money(item.price));
      const copy = document.createElement('span');
      const title = document.createElement('strong'); title.textContent = item.title;
      const description = document.createElement('small'); description.textContent = item.id === 'desktop' ? 'Em breve · pré-lançamento do app para download' : 'Call ao vivo + instalação via AnyDesk';
      copy.append(title, description);
      const price = document.createElement('b'); price.textContent = '+ ' + money(item.price);
      label.append(input, copy, price); list.append(label);
      input.addEventListener('change', () => { input.checked ? chosenServices.add(item.id) : chosenServices.delete(item.id); renderOrder(); });
    }
  }
  function bonusState() {
    const now = Date.now() + offset;
    if (bonus?.reserved_until && Date.parse(bonus.reserved_until) > now) return 'reserved';
    return bonus?.ends_at && Date.parse(bonus.ends_at) > now ? 'active' : 'expired';
  }
  function renderBonus() {
    if (chosenServices.has('remote')) { bonusNote.hidden = false; bonusNote.textContent = '✓ Grupo Network incluso na instalação remota'; return; }
    if (!bonus) return;
    const state = bonusState();
    bonusNote.hidden = state === 'expired';
    if (state === 'reserved') { bonusNote.textContent = '✓ Grupo Network grátis reservado para este pedido'; return; }
    const left = Math.max(0, Math.ceil((Date.parse(bonus.ends_at) - Date.now() - offset) / 1000));
    const clock = String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0');
    bonusNote.textContent = 'Bônus: Grupo Network grátis ao comprar em até ' + clock;
  }
  async function api(body) {
    const response = await fetch('/api/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await response.json();
    if (!response.ok) { const error = new Error(data.message || 'Não foi possível concluir agora. Tente novamente'); error.code = data.error; throw error; }
    return data;
  }
  function utm() {
    const params = new URL(location.href).searchParams, result = {};
    for (const key of ['source', 'medium', 'campaign', 'content', 'term']) if (params.get('utm_' + key)) result[key] = params.get('utm_' + key);
    for (const key of ['fbclid', 'gclid', 'ttclid']) if (params.get(key)) result[key] = params.get(key);
    return result;
  }
  function showPayment() {
    document.querySelector('#payment-title').textContent = 'Pague ' + money(payment.amount_cents);
    document.querySelector('#pix-code').value = payment.pix.copy_paste;
    document.querySelector('#delivery-email').textContent = buyer.email;
    document.querySelector('#copy-pix').textContent = 'Copiar código Pix ↗';
    const target = document.querySelector('#qr-code'); target.replaceChildren();
    if (typeof qrcode === 'function') {
      const qr = qrcode(0, 'M'); qr.addData(payment.pix.copy_paste); qr.make();
      target.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
    } else target.textContent = 'Use o código copia e cola abaixo';
    const expires = payment.pix.expires_at && new Date(payment.pix.expires_at);
    document.querySelector('#pix-expiry').textContent = expires && Number.isFinite(expires.getTime()) ? 'Pix válido até ' + expires.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : 'Confirme o valor no seu banco';
    document.querySelector('#payment-state').textContent = 'Aguardando pagamento';
    paymentStatus.textContent = '';
    paymentDialog.showModal(); schedulePoll();
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !catalog) return;
    buyer = { name: form.elements.name.value.trim(), email: form.elements.email.value.trim().toLowerCase() };
    if (buyer.name.length < 3) { status.textContent = 'Informe seu nome completo'; form.elements.name.focus(); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyer.email)) { status.textContent = 'Informe um e-mail válido para receber o acesso'; form.elements.email.focus(); return; }
    const terms = document.querySelector('#accept-terms');
    if (!terms.checked) {
      status.textContent = 'Para continuar, aceite os Termos de Uso e a Política de Privacidade';
      const box = terms.closest('.terms-check'); box.classList.remove('attention'); void box.offsetWidth; box.classList.add('attention');
      terms.focus(); return;
    }
    const nextIdentity = JSON.stringify({ ...buyer, services: [...chosenServices].sort() });
    if (identity !== nextIdentity) { identity = nextIdentity; requestId = crypto.randomUUID(); payment = null; }
    if (payment?.pix?.expires_at && Date.parse(payment.pix.expires_at) < Date.now()) { payment = null; requestId = crypto.randomUUID(); }
    if (payment) { showPayment(); return; }
    window.krakenTrack?.('begin_checkout', { value: orderTotal() / 100, currency: 'BRL' });
    busy = true; button.disabled = true; button.querySelector('span').textContent = 'Gerando seu Pix…'; status.textContent = '';
    document.querySelectorAll('#services-list input').forEach(input => { input.disabled = true; });
    try {
      if (!chosenServices.has('remote') && bonusState() === 'active') {
        try {
          const reserved = await api({ action: 'reserve_bonus' }); bonus = reserved.bonus; offset = Date.parse(bonus.server_time) - Date.now(); renderBonus();
        } catch (error) {
          if (error.code !== 'bonus_expired') throw error;
          bonus = null; bonusNote.hidden = true;
        }
      }
      const items = [...chosenServices];
      if (!chosenServices.has('remote') && bonusState() === 'reserved') items.push('network');
      payment = await api({ action: 'create', ...buyer, items, request_id: requestId, utm: utm(), accept_terms: true, terms_version: catalog.terms_version });
      if (payment.amount_cents !== orderTotal()) { payment = null; throw new Error('Não foi possível confirmar o valor do pedido. Tente novamente'); }
      window.krakenTrack?.('add_payment_info', { value: payment.amount_cents / 100, currency: 'BRL' });
      showPayment();
    } catch (error) { status.textContent = error.message; }
    finally { busy = false; button.disabled = false; document.querySelectorAll('#services-list input').forEach(input => { input.disabled = false; }); renderOrder(); }
  });
  document.querySelector('.dialog-close').addEventListener('click', () => paymentDialog.close());
  paymentDialog.addEventListener('close', () => clearTimeout(pollTimer));
  document.querySelector('#copy-pix').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(payment.pix.copy_paste); document.querySelector('#copy-pix').textContent = 'Código copiado ✓'; }
    catch { const input = document.querySelector('#pix-code'); input.focus(); input.select(); paymentStatus.textContent = 'Selecione e copie o código acima'; }
  });
  function schedulePoll() { clearTimeout(pollTimer); if (paymentDialog.open && payment) pollTimer = setTimeout(() => checkPayment(false), 6000); }
  async function checkPayment(manual) {
    if (checking || !payment) return;
    checking = true; const checkButton = document.querySelector('#check-payment'); checkButton.disabled = true;
    if (manual) paymentStatus.textContent = 'Conferindo pagamento…';
    try {
      const result = await api({ action: 'status', ticket: payment.ticket, verify: manual });
      if (result.status === 'PAID') {
        clearTimeout(pollTimer); paymentDialog.close();
        window.krakenTrack?.('purchase', { value: payment.amount_cents / 100, currency: 'BRL', transaction_id: payment.id });
        document.querySelector('#success-email').textContent = buyer.email;
        const group = document.querySelector('#success-whatsapp');
        if (typeof result.whatsapp === 'string' && result.whatsapp.startsWith('https://chat.whatsapp.com/')) { group.href = result.whatsapp; group.hidden = false; }
        document.querySelector('#success-name').value = buyer.name.split(' ')[0] || '';
        successDialog.showModal();
        setTimeout(() => document.querySelector('#success-password').focus(), 50); return;
      }
      if (['EXPIRED', 'FAILED', 'CANCELLED', 'REFUNDED', 'CHARGEBACK'].includes(result.status)) {
        document.querySelector('#payment-state').textContent = result.status === 'EXPIRED' ? 'Pix expirado — feche para gerar outro' : 'Pagamento não confirmado — fale com o atendimento';
        paymentStatus.textContent = ''; payment = null; requestId = crypto.randomUUID(); clearTimeout(pollTimer); return;
      }
      if (manual) paymentStatus.textContent = 'Ainda aguardamos a confirmação. Se já pagou, aguarde alguns instantes';
      if (payment.pix.expires_at && Date.parse(payment.pix.expires_at) < Date.now()) {
        document.querySelector('#payment-state').textContent = 'O prazo do Pix terminou — toque em verificar se já pagou'; clearTimeout(pollTimer);
      } else schedulePoll();
    } catch (error) { if (manual) paymentStatus.textContent = error.message; schedulePoll(); }
    finally { checking = false; checkButton.disabled = false; }
  }
  document.querySelector('#check-payment').addEventListener('click', () => checkPayment(true));

  // ---- Depois do pagamento: criar a conta (nome + senha) e entrar ----
  const successStatus = document.querySelector('#success-status');
  const post = (path, body) => fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then(async response => ({ response, data: await response.json().catch(() => ({})) }));
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  // O pagamento pode levar alguns segundos para liberar o acesso: tenta entrar por até 1 minuto.
  async function enterWhenReady(email, password) {
    for (let i = 0; i < 15; i++) {
      const { response, data } = await post('/api/auth/login', { email, password });
      if (response.ok && data.ok) { location.assign(data.redirect || '/members'); return true; }
      if (response.status !== 403) { successStatus.textContent = data.message || 'Não foi possível entrar agora. Use a Área do aluno com seu e-mail e senha'; return false; }
      successStatus.textContent = 'Conta criada. Liberando seu acesso, só um instante…';
      await wait(4000);
    }
    successStatus.textContent = 'Sua conta está criada. O acesso ainda está sendo liberado: entre em instantes pela Área do aluno com seu e-mail e senha';
    return false;
  }
  document.querySelector('#success-account-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const name = form.elements.name.value.trim();
    const password = form.elements.password.value;
    if (name.length < 2) { successStatus.textContent = 'Informe seu nome'; form.elements.name.focus(); return; }
    if (password.length < 8) { successStatus.textContent = 'A senha precisa ter pelo menos 8 caracteres'; form.elements.password.focus(); return; }
    if (password !== form.elements.confirm.value) { successStatus.textContent = 'As senhas não conferem'; form.elements.confirm.focus(); return; }
    const submit = form.querySelector('button'); submit.disabled = true;
    successStatus.textContent = 'Criando sua conta…';
    try {
      const { response, data } = await post('/api/auth/register', { name, email: buyer.email, password });
      if (response.ok && data.authorized) { successStatus.textContent = 'Conta criada. Abrindo a área de membros…'; location.assign(data.redirect || '/members'); return; }
      if (response.ok) { await enterWhenReady(buyer.email, password); return; }
      if (data.error === 'email_exists') { successStatus.innerHTML = 'Você já tem uma conta com este e-mail. <a href="/?email=' + encodeURIComponent(buyer.email) + '">Entre com sua senha</a>'; return; }
      successStatus.textContent = data.message || 'Não foi possível criar a conta agora. Tente novamente';
    } catch { successStatus.textContent = 'Falha de rede. Confira sua conexão'; }
    finally { submit.disabled = false; }
  });
  fetch('/api/checkout').then(response => { if (!response.ok) throw new Error('unavailable'); return response.json(); }).then(data => {
    catalog = data; bonus = data.bonus; if (bonus) offset = Date.parse(bonus.server_time) - Date.now();
    renderServices(); renderOrder(); setInterval(renderBonus, 1000); button.disabled = false;
  }).catch(() => { status.textContent = 'Não foi possível carregar o pagamento. Atualize a página para tentar novamente'; });
})();
