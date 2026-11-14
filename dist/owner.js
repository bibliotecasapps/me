// Painel dos sócios · Kraken AI
(() => {
  const $ = s => document.querySelector(s);
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) n.append(k);
    return n;
  };
  const brl = c => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((c || 0) / 100);
  const quando = iso => iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
  const dia = iso => iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '—';
  const PLANO = { 'sem-acesso': 'Sem acesso', membro: 'Membro', mentoria: 'Membro + Mentoria' };
  const iniciais = s => (s || '?').replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase() || '?';

  async function api(path, body, method = 'POST') {
    const r = await fetch(path, { method, headers: { 'Content-Type': 'application/json', 'X-Kraken-Admin': '1' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const m = { unauthorized: 'Sua sessão de administrador expirou. Entre de novo.', invalid_code: 'Código incorreto', too_many_attempts: 'Muitas tentativas. Aguarde 15 minutos.', owner_disabled: 'Acesso dos sócios ainda não configurado.' };
      throw new Error(data.message || m[data.error] || 'Não foi possível concluir. Tente de novo.');
    }
    return data;
  }
  const aluno = (action, extra) => api('/api/admin/aluno', { action, ...extra });

  let toastTimer;
  function toast(text) {
    const t = $('#toast'); if (!t) return;
    t.textContent = text; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 4200);
  }

  // ---------- Login ----------
  const login = $('#login');
  if (login) {
    login.addEventListener('submit', async ev => {
      ev.preventDefault();
      const btn = login.querySelector('button'); const input = login.elements.code; const status = $('#status');
      btn.disabled = true; status.textContent = 'Conferindo…';
      try { const d = await api('/api/auth/owner-code', { code: input.value }); input.value = ''; location.assign(d.redirect || '/admin'); }
      catch (e) { status.textContent = e.message; status.dataset.tone = 'warn'; }
      finally { btn.disabled = false; }
    });
    return;
  }

  $('#logout')?.addEventListener('click', async () => {
    try { await api('/api/auth/owner-code', null, 'DELETE'); } catch {}
    location.assign('/admin');
  });

  // ---------- Abas ----------
  const tabs = ['geral', 'alunos', 'comprovantes', 'compras', 'mentoria', 'ferramentas'];
  const loaded = new Set();
  function show(tab) {
    if (!tabs.includes(tab)) tab = 'geral';
    for (const t of tabs) $('#tab-' + t).hidden = t !== tab;
    for (const a of document.querySelectorAll('[data-tab]')) {
      if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    }
    if (!loaded.has(tab)) { loaded.add(tab); ({ geral: loadStats, alunos: loadStudents, comprovantes: loadTickets, compras: loadOrders, mentoria: loadMentoria })[tab]?.(); }
    $('#conteudo').scrollTo?.(0, 0); window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', () => show(location.hash.slice(1)));
  for (const b of document.querySelectorAll('[data-go]')) b.addEventListener('click', () => {
    location.hash = b.dataset.go;
    if (b.hasAttribute('data-new')) openNew();
  });

  // ---------- Visão geral ----------
  async function loadStats() {
    const box = $('#stats');
    try {
      const s = await aluno('resumo');
      box.replaceChildren(
        el('div', { class: 'kp-stat is-red' }, el('small', { text: 'Alunos ativos' }), el('strong', { text: s.ativos.toLocaleString('pt-BR') })),
        el('div', { class: 'kp-stat' }, el('small', { text: 'Novos nos últimos 7 dias' }), el('strong', { text: s.novos_7d.toLocaleString('pt-BR') })),
        el('div', { class: 'kp-stat' }, el('small', { text: 'Vendas em 7 dias' }), el('strong', { text: s.vendas_7d.toLocaleString('pt-BR') })),
        el('div', { class: 'kp-stat' }, el('small', { text: 'Faturado em 7 dias' }), el('strong', { text: brl(s.faturado_7d_centavos) })));
    } catch (e) { box.replaceChildren(el('p', { class: 'kx-muted', text: e.message })); }
  }

  // ---------- Alunos ----------
  let students = []; let planFilter = '';
  function renderStudents() {
    const list = $('#students');
    const rows = students.filter(s => !planFilter || s.plano === planFilter);
    $('#list-count').textContent = rows.length ? `${rows.length} aluno(s)${students.length >= 500 ? ' · mostrando os 500 mais recentes, use a busca para achar outros' : ''}` : '';
    if (!rows.length) { list.replaceChildren(el('p', { class: 'kx-empty', text: 'Nenhum aluno encontrado.' })); return; }
    list.replaceChildren(...rows.map(s => el('button', { class: 'kp-row', type: 'button', onclick: () => openStudent(s.email) },
      el('span', { class: 'kx-avatar', text: iniciais(s.nome || s.email) }),
      el('span', { class: 'kp-who' }, el('strong', { text: s.nome || s.email }), el('small', { text: s.nome ? s.email : (s.origem ? 'origem: ' + s.origem : '') })),
      el('span', { class: 'kp-date', text: 'desde ' + dia(s.desde) }),
      el('span', { class: 'kp-plan', 'data-plan': s.plano, text: PLANO[s.plano] }))));
  }
  async function loadStudents(busca = $('#q-alunos')?.value || '') {
    $('#students').replaceChildren(el('p', { class: 'kx-muted', text: 'Carregando alunos…' }));
    try { students = (await aluno('lista', { busca })).alunos; renderStudents(); }
    catch (e) { $('#students').replaceChildren(el('p', { class: 'kx-muted', text: e.message })); }
  }
  $('#list-search').addEventListener('submit', ev => { ev.preventDefault(); loadStudents(); });
  for (const chip of document.querySelectorAll('#plan-filter [data-plan]')) chip.addEventListener('click', () => {
    planFilter = chip.dataset.plan;
    for (const c of document.querySelectorAll('#plan-filter [data-plan]')) c.setAttribute('aria-pressed', String(c === chip));
    renderStudents();
  });
  for (const f of document.querySelectorAll('form[data-search]:not(#list-search)')) f.addEventListener('submit', ev => {
    ev.preventDefault();
    const v = f.querySelector('input').value.trim().toLowerCase();
    if (!v) return;
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) openStudent(v);
    else { location.hash = 'alunos'; $('#q-alunos').value = v; loadStudents(v); }
  });

  function openNew() { $('#new-student').hidden = false; $('#new-student').elements.email.focus(); }
  $('#open-new').addEventListener('click', openNew);
  $('#close-new').addEventListener('click', () => { $('#new-student').hidden = true; });
  $('#new-student').addEventListener('submit', async ev => {
    ev.preventDefault();
    const f = ev.currentTarget; const btn = f.querySelector('[type=submit]'); btn.disabled = true;
    const email = f.elements.email.value.trim().toLowerCase();
    try {
      const r = await aluno('liberar', { email, notes: f.elements.notes.value, enviar: f.elements.enviar.checked });
      if (f.elements.plano.value === 'mentoria') await aluno('mentoria', { email, ativa: true });
      toast(r.message); f.reset(); f.hidden = true; loadStudents(); loaded.delete('geral');
      openStudent(email);
    } catch (e) { toast(e.message); }
    finally { btn.disabled = false; }
  });

  // ---------- Ficha do aluno ----------
  const drawer = $('#student');
  drawer.querySelector('[data-close]').addEventListener('click', () => drawer.close());
  drawer.addEventListener('click', ev => { if (ev.target === drawer) drawer.close(); });
  let current = null;

  async function openStudent(email) {
    current = email;
    $('#st-title').textContent = 'Aluno'; $('#st-email').textContent = email;
    $('#st-body').replaceChildren(el('p', { class: 'kx-muted', text: 'Carregando…' }));
    if (!drawer.open) drawer.showModal();
    try { renderStudent((await aluno('ver', { email })).aluno); }
    catch (e) { $('#st-body').replaceChildren(el('p', { class: 'kx-muted', text: e.message })); }
  }

  async function act(button, action, extra, confirmText) {
    if (confirmText && !confirm(confirmText)) return null;
    const buttons = [...drawer.querySelectorAll('button')]; buttons.forEach(b => { b.disabled = true; });
    try {
      const r = await aluno(action, { email: current, ...extra });
      if (r.message) toast(r.message);
      if (r.aluno) { renderStudent(r.aluno); loaded.delete('geral'); const i = students.findIndex(s => s.email === r.aluno.email); if (i >= 0) { students[i] = { ...students[i], plano: r.aluno.plano, nome: r.aluno.nome_salvo ? r.aluno.nome : students[i].nome }; renderStudents(); } }
      return r;
    } catch (e) { toast(e.message); return null; }
    finally { buttons.forEach(b => { b.disabled = false; }); }
  }

  function renderStudent(a) {
    $('#st-title').textContent = a.nome; $('#st-email').textContent = a.email;
    const ativo = a.acesso?.ativo;
    const block = (title, ...kids) => el('section', { class: 'kp-block' }, el('h3', { text: title }), ...kids);
    const facts = pairs => el('dl', { class: 'kp-facts' }, ...pairs.filter(Boolean).flatMap(([k, v]) => [el('dt', { text: k }), el('dd', {}, v)]));
    const pill = (text, tone) => el('span', { class: 'kp-pill' + (tone ? ' is-' + tone : ''), text });

    // Acesso
    const acesso = block('Acesso à área de membros',
      facts([
        ['Situação', ativo ? pill('Liberado', 'ok') : a.acesso ? pill('Bloqueado', 'bad') : pill('Nunca liberado', 'warn')],
        a.acesso?.desde && ['Liberado em', quando(a.acesso.desde)],
        a.acesso?.origem && ['Origem', a.acesso.origem],
        a.acesso?.obs && ['Observação', a.acesso.obs],
        ['Download do app', a.download_liberado ? pill('Liberado', 'ok') : el('span', {}, pill('Bloqueado', 'warn'), ' ', el('a', { class: 'kx-text-link', href: '#comprovantes', onclick: () => drawer.close(), text: 'ver comprovantes' }))],
        ['Último e-mail de acesso', a.envios_acesso[0] ? `${quando(a.envios_acesso[0].em)} · ${a.envios_acesso[0].status === 'accepted' ? 'enviado' : a.envios_acesso[0].status || '—'}` : 'nenhum']
      ]),
      el('div', { class: 'kx-row' },
        ativo
          ? el('button', { class: 'kx-btn kx-btn-quiet', type: 'button', onclick: e => act(e.currentTarget, 'bloquear', {}, `Bloquear o acesso de ${a.email}? Ele não vai mais conseguir entrar.`) }, 'Bloquear acesso')
          : el('button', { class: 'kx-btn', type: 'button', onclick: e => act(e.currentTarget, 'liberar', {}, `Liberar o acesso de ${a.email} e mandar o e-mail de boas-vindas?`) }, 'Liberar acesso'),
        ativo && el('button', { class: 'kx-btn kx-btn-quiet', type: 'button', onclick: e => act(e.currentTarget, 'reenviar') }, 'Reenviar e-mail de acesso')));

    // Plano
    const OPCOES = [['membro', 'Membro', 'Área de membros e comunidade'], ['mentoria', 'Mentoria', 'Tudo do Membro + chat da Mentoria'], ['sem-acesso', 'Sem acesso', 'Bloqueia a entrada']];
    const plano = block('Plano',
      el('div', { class: 'kp-plans' }, ...OPCOES.map(([id, nome, desc]) => el('button', {
        class: 'kp-plan-opt', type: 'button', 'data-plan': id, 'aria-pressed': String(a.plano === id),
        onclick: e => a.plano !== id && act(e.currentTarget, 'plano', { plano: id }, `Mudar o plano de ${a.email} para "${PLANO[id]}"?`)
      }, el('strong', { text: nome }), el('small', { text: desc })))),
      el('p', { class: 'kx-muted kp-mt', text: a.mentoria.via ? `Mentoria: ${a.mentoria.ativa ? 'liberada' : 'bloqueada'} (${a.mentoria.via}).` : 'Mentoria: não liberada.' }));

    // Senha
    const linkBox = el('div');
    const senha = block('Senha e login',
      facts([
        ['Conta com senha', a.conta.tem_senha ? pill('Criada', 'ok') : pill('Ainda não criou', 'warn')],
        a.conta.criada_em && ['Conta criada em', quando(a.conta.criada_em)],
        ['Último login', a.conta.ultimo_login ? quando(a.conta.ultimo_login) : '—'],
        ['Último link de senha', a.resets[0] ? `${quando(a.resets[0].enviado_em || a.resets[0].expira_em)} · ${a.resets[0].usado_em ? 'usado' : 'não usado'}` : 'nenhum']
      ]),
      el('div', { class: 'kx-row' },
        el('button', { class: 'kx-btn', type: 'button', onclick: e => act(e.currentTarget, 'senha-email', {}, `Mandar para ${a.email} um link para criar nova senha?`) }, 'Enviar link de nova senha'),
        el('button', { class: 'kx-btn kx-btn-quiet', type: 'button', onclick: async e => {
          const r = await act(e.currentTarget, 'senha-link');
          if (!r?.link) return;
          const input = el('input', { value: r.link, readonly: true, 'aria-label': 'Link de nova senha' });
          linkBox.replaceChildren(el('div', { class: 'kp-copy' }, input, el('button', { class: 'kx-btn kx-btn-small', type: 'button', onclick: async () => {
            try { await navigator.clipboard.writeText(r.link); toast('Link copiado. Mande para o aluno pelo WhatsApp.'); } catch { input.select(); toast('Selecione e copie o link.'); }
          } }, 'Copiar')), el('p', { class: 'kx-muted', text: 'Vale 30 minutos e funciona uma vez. Mande só para o próprio aluno.' }));
        } }, 'Gerar link para copiar')),
      linkBox,
      !ativo && el('p', { class: 'kp-warn', text: 'O acesso deste e-mail está bloqueado. Ele cria a senha, mas só entra depois que você liberar o acesso.' }));

    // Compras
    const pagos = a.pedidos.filter(p => p.status === 'paid');
    const compras = block(`Compras (${pagos.length} paga${pagos.length === 1 ? '' : 's'})`,
      a.pedidos.length
        ? el('ul', { class: 'kp-mini' }, ...a.pedidos.map(p => el('li', {},
          el('span', { text: `${dia(p.pago_em || p.criado_em)} · ${p.origem}` }),
          el('b', { text: brl(p.valor_centavos) }),
          pill(p.status === 'paid' ? 'Paga' : p.status === 'pending' ? 'Pix gerado' : p.status === 'refunded' ? 'Reembolsada' : p.status, p.status === 'paid' ? 'ok' : p.status === 'refunded' ? 'bad' : 'warn'))))
        : el('p', { class: 'kx-muted', text: a.pagamentos.length ? 'Nenhum pedido registrado, mas há avisos de pagamento abaixo.' : 'Nenhuma compra registrada para este e-mail.' }),
      a.pagamentos.length > 0 && el('details', { class: 'kp-mt' }, el('summary', { class: 'kx-muted', text: `Avisos de pagamento recebidos (${a.pagamentos.length})` }),
        el('ul', { class: 'kp-mini kp-mt' }, ...a.pagamentos.map(p => el('li', {}, el('span', { text: `${quando(p.recebido_em)} · ${p.provedor}` }), el('b', { text: brl(p.valor_centavos) }), pill(p.status))))));

    // Nome
    const nomeInput = el('input', { value: a.nome_salvo ? a.nome : '', placeholder: a.nome, maxlength: '32', 'aria-label': 'Nome do aluno' });
    const nome = block('Nome na comunidade',
      el('form', { class: 'kp-search', onsubmit: ev => { ev.preventDefault(); act(null, 'nome', { nome: nomeInput.value }); } },
        nomeInput, el('button', { class: 'kx-btn kx-btn-quiet', type: 'submit' }, 'Salvar nome')));

    $('#st-body').replaceChildren(acesso, plano, senha, compras, nome);
  }


  // ---------- Comprovantes / suporte ----------
  const suporte = (action, extra) => api('/api/admin/suporte', { action, ...extra });
  const TK = { pendente: ['Pendente', 'is-warn'], aprovado: ['Aprovado', 'is-ok'], recusado: ['Recusado', 'is-bad'] };
  let ticketStatus = 'pendente'; let currentTicket = null; let tkTimer = null;
  const navTickets = document.querySelector('[data-tab="comprovantes"]');
  const badge = el('em', { class: 'kp-badge', hidden: true });
  navTickets?.append(badge);
  async function refreshBadge() {
    try { const { pendentes } = await suporte('pendentes'); badge.textContent = pendentes > 99 ? '99+' : String(pendentes); badge.hidden = !pendentes; } catch {}
  }
  refreshBadge(); setInterval(refreshBadge, 30000);

  async function loadTickets() {
    const box = $('#tickets');
    box.replaceChildren(el('p', { class: 'kx-muted', text: 'Carregando comprovantes…' }));
    try {
      const { chamados } = await suporte('lista', { status: ticketStatus });
      if (!chamados.length) { box.replaceChildren(el('p', { class: 'kx-empty', text: ticketStatus === 'pendente' ? 'Nenhum comprovante esperando. 🎉' : 'Nada aqui.' })); return; }
      box.replaceChildren(...chamados.map(t => {
        const [label, tone] = TK[t.status] || [t.status, ''];
        const ult = t.ultima ? `${t.ultima.author === 'aluno' ? 'Aluno' : t.ultima.author === 'admin' ? 'Você' : 'Aviso'}: ${t.ultima.body}` : '';
        return el('button', { class: 'kp-row', type: 'button', onclick: () => openTicket(t.id) },
          el('span', { class: 'kx-avatar', text: iniciais(t.nome || t.email) }),
          el('span', { class: 'kp-who' }, el('strong', { text: `${t.nome} · #${t.id}` }), el('small', { text: t.email }), ult ? el('span', { class: 'kp-row-sub', text: ult }) : null),
          el('span', { class: 'kp-date', text: quando(t.updated_at) }),
          el('span', { class: 'kp-pill ' + tone, text: label }));
      }));
    } catch (e) { box.replaceChildren(el('p', { class: 'kx-muted', text: e.message })); }
  }
  $('#reload-tickets').addEventListener('click', () => { loadTickets(); refreshBadge(); });
  for (const chip of document.querySelectorAll('#ticket-filter [data-status]')) chip.addEventListener('click', () => {
    ticketStatus = chip.dataset.status;
    for (const c of document.querySelectorAll('#ticket-filter [data-status]')) c.setAttribute('aria-pressed', String(c === chip));
    loadTickets();
  });

  const tkDrawer = $('#ticket');
  tkDrawer.querySelector('[data-close]').addEventListener('click', () => tkDrawer.close());
  tkDrawer.addEventListener('click', ev => { if (ev.target === tkDrawer) tkDrawer.close(); });
  tkDrawer.addEventListener('close', () => { clearInterval(tkTimer); currentTicket = null; if (!$('#tab-comprovantes').hidden) loadTickets(); refreshBadge(); });

  async function openTicket(id) {
    currentTicket = id;
    $('#tk-title').textContent = 'Chamado #' + id; $('#tk-sub').textContent = '';
    $('#tk-body').replaceChildren(el('p', { class: 'kx-muted', text: 'Carregando…' }));
    if (!tkDrawer.open) tkDrawer.showModal();
    try { renderTicket((await suporte('ver', { id })).chamado); } catch (e) { $('#tk-body').replaceChildren(el('p', { class: 'kx-muted', text: e.message })); }
    clearInterval(tkTimer);
    tkTimer = setInterval(async () => {
      const typing = tkDrawer.querySelector('textarea');
      if (!currentTicket || (typing && typing.value)) return;
      try { renderTicket((await suporte('ver', { id: currentTicket })).chamado); } catch {}
    }, 12000);
  }

  async function tkAct(action, extra, confirmText) {
    if (confirmText && !confirm(confirmText)) return;
    const buttons = [...tkDrawer.querySelectorAll('button')]; buttons.forEach(b => { b.disabled = true; });
    try {
      const r = await suporte(action, { id: currentTicket, ...extra });
      if (r.message) toast(r.message);
      // Aprovou ou recusou: fecha o chamado, atualiza a lista e o número vermelho.
      if (action === 'aprovar' || action === 'recusar') { tkDrawer.close(); return; }
      renderTicket(r.chamado); refreshBadge();
    }
    catch (e) { toast(e.message); }
    finally { buttons.forEach(b => { b.disabled = false; }); }
  }

  function renderTicket(t) {
    if (!t || t.id !== currentTicket) return;
    const [label, tone] = TK[t.status] || [t.status, ''];
    $('#tk-title').textContent = `${t.nome} · #${t.id}`;
    $('#tk-sub').textContent = `${t.email} · enviado em ${quando(t.created_at)}`;
    const reply = el('textarea', { maxlength: '2000', placeholder: 'Escreva para o aluno…', 'aria-label': 'Resposta para o aluno' });
    const thread = el('ol', { class: 'kp-thread' }, ...t.mensagens.map(m => el('li', { class: 'kp-msg is-' + m.author },
      el('small', { text: m.author === 'aluno' ? t.nome : m.author === 'admin' ? 'Suporte (você)' : 'Aviso automático' }),
      el('p', { text: m.body }), el('time', { text: quando(m.created_at) }))));
    $('#tk-body').replaceChildren(
      el('section', { class: 'kp-block' }, el('h3', { text: 'Comprovante' }),
        el('a', { class: 'kp-receipt', href: `/api/suporte-imagem?id=${t.id}`, target: '_blank', rel: 'noopener' }, el('img', { src: `/api/suporte-imagem?id=${t.id}`, alt: 'Comprovante enviado pelo aluno' })),
        el('p', { class: 'kx-muted kp-mt', text: 'Clique na imagem para abrir em tamanho real.' })),
      el('section', { class: 'kp-block' }, el('h3', {}, 'Liberação do download · ', el('span', { class: 'kp-pill ' + tone, text: label })),
        el('div', { class: 'kp-decide' },
          t.status !== 'aprovado' && el('button', { class: 'kx-btn kp-ok', type: 'button', onclick: () => tkAct('aprovar', { texto: reply.value }, `Liberar o download para ${t.email}?`) }, '✓ Aprovar e liberar download'),
          t.status !== 'recusado' && el('button', { class: 'kx-btn kx-btn-quiet', type: 'button', onclick: () => {
            if (!reply.value.trim()) { toast('Escreva no campo de mensagem o motivo da recusa, para o aluno saber o que fazer.'); reply.focus(); return; }
            tkAct('recusar', { texto: reply.value }, `Recusar o comprovante de ${t.email}?`);
          } }, '✕ Recusar'),
          el('button', { class: 'kx-btn kx-btn-quiet', type: 'button', onclick: () => { tkDrawer.close(); openStudent(t.email); } }, 'Ver ficha do aluno'))),
      el('section', { class: 'kp-block' }, el('h3', { text: 'Conversa com o aluno' }), thread,
        el('form', { class: 'kp-reply kp-mt', onsubmit: ev => { ev.preventDefault(); if (reply.value.trim()) tkAct('responder', { texto: reply.value }); } },
          reply, el('div', { class: 'kx-row' }, el('button', { class: 'kx-btn', type: 'submit' }, 'Enviar resposta')),
          el('p', { class: 'kx-muted', text: 'Dica: o texto escrito aqui também vai junto quando você clica em Aprovar ou Recusar.' }))));
    thread.scrollTop = thread.scrollHeight;
  }

  // ---------- Compras ----------
  let orders = []; let orderStatus = 'paid';
  function renderOrders() {
    const rows = orders.filter(o => !orderStatus || o.status === orderStatus);
    const body = $('#orders');
    if (!rows.length) { body.replaceChildren(el('tr', {}, el('td', { colspan: '5', class: 'kx-muted', text: 'Nenhuma compra aqui ainda.' }))); return; }
    body.replaceChildren(...rows.map(o => el('tr', {},
      el('td', { text: quando(o.pago_em || o.criado_em) }),
      el('td', {}, el('button', { class: 'kx-text-link', type: 'button', onclick: () => openStudent(o.email), text: o.email }), o.nome ? el('div', { class: 'kx-muted', text: o.nome }) : null),
      el('td', { text: brl(o.valor_centavos) }),
      el('td', { text: o.origem }),
      el('td', {}, el('span', { class: 'kp-pill ' + (o.status === 'paid' ? 'is-ok' : o.status === 'refunded' ? 'is-bad' : 'is-warn'), text: o.status === 'paid' ? 'Paga' : o.status === 'pending' ? 'Pix gerado' : o.status === 'refunded' ? 'Reembolsada' : o.status })))));
  }
  async function loadOrders() {
    $('#orders').replaceChildren(el('tr', {}, el('td', { colspan: '5', class: 'kx-muted', text: 'Carregando compras…' })));
    try { orders = (await aluno('compras')).compras; renderOrders(); }
    catch (e) { $('#orders').replaceChildren(el('tr', {}, el('td', { colspan: '5', class: 'kx-muted', text: e.message }))); }
  }
  $('#reload-orders').addEventListener('click', loadOrders);
  for (const chip of document.querySelectorAll('#order-filter [data-status]')) chip.addEventListener('click', () => {
    orderStatus = chip.dataset.status;
    for (const c of document.querySelectorAll('#order-filter [data-status]')) c.setAttribute('aria-pressed', String(c === chip));
    renderOrders();
  });

  // ---------- Mentoria ----------
  async function loadMentoria() {
    const body = $('#mentoria-list');
    try {
      const d = await api('/api/admin/mentoria', { action: 'list' });
      if (!d.members.length) { body.replaceChildren(el('tr', {}, el('td', { colspan: '3', class: 'kx-muted', text: 'Ninguém na mentoria ainda.' }))); return; }
      const via = { plano: 'Comprou o plano', painel: 'Liberado no painel', 'plano + painel': 'Plano e painel', revogado: 'Bloqueado no painel' };
      body.replaceChildren(...d.members.map(m => el('tr', {},
        el('td', {}, el('button', { class: 'kx-text-link', type: 'button', onclick: () => openStudent(m.email), text: m.email })),
        el('td', { text: via[m.via] || m.via }),
        el('td', {}, el('span', { class: 'kp-pill ' + (m.ativo ? 'is-ok' : 'is-bad'), text: m.ativo ? 'Liberada' : 'Bloqueada' })))));
    } catch (e) { body.replaceChildren(el('tr', {}, el('td', { colspan: '3', class: 'kx-muted', text: e.message }))); }
  }
  $('#mentoria-form').addEventListener('submit', async ev => {
    ev.preventDefault();
    const f = ev.currentTarget; const ativa = ev.submitter?.value !== '0';
    try { const r = await aluno('mentoria', { email: f.elements.email.value.trim().toLowerCase(), ativa }); toast(r.message); f.reset(); loadMentoria(); }
    catch (e) { toast(e.message); }
  });

  // ---------- Ferramentas ----------
  $('#run-recovery').addEventListener('click', async ev => {
    const b = ev.currentTarget; const out = $('#recovery-result');
    if (!confirm('Enviar agora os lembretes de Pix não pago?')) return;
    b.disabled = true; out.textContent = 'Enviando…';
    try { out.textContent = (await api('/api/admin/run-recovery')).message; } catch (e) { out.textContent = e.message; }
    finally { b.disabled = false; }
  });
  $('#audit-delivery').addEventListener('click', async ev => {
    const b = ev.currentTarget; const out = $('#delivery-audit-result'); const list = $('#delivery-pending');
    b.disabled = true; out.textContent = 'Cruzando compras, cadastros e envios…'; list.replaceChildren();
    try {
      const a = await api('/api/admin/delivery-audit');
      const pend = a.issues.filter(r => r.authorized && !r.recent_message_accepted && !r.credential_used);
      out.textContent = `Últimas 24 h: ${a.counts.paid_transactions} compras pagas · ${a.counts.accepted} e-mails aceitos · ${pend.length} aluno(s) sem registro de envio.`;
      list.replaceChildren(...pend.map(r => el('button', { class: 'kx-btn kx-btn-quiet kx-btn-small', type: 'button', onclick: () => openStudent(r.email), text: 'Abrir ' + r.email })));
    } catch (e) { out.textContent = e.message; }
    finally { b.disabled = false; }
  });

  show(location.hash.slice(1));
})();
