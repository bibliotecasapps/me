// Área de membros: Início · Aulas · Downloads · Comunidade · Mentoria · Ajuda.
// O conteúdo vem do servidor (window.KRAKEN_CONTENT). O chat conversa com /api/chat.
(() => {
  const C = window.KRAKEN_CONTENT || { aulas: [], executores: [], links: [], info: {}, conta: {} };
  const ME = C.conta || {};
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === false || v == null) continue;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k === 'html') node.innerHTML = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const child of children.flat()) if (child != null && child !== false) node.append(child);
    return node;
  }
  function safeUrl(value) {
    if (!value || typeof value !== 'string') return null;
    try { const url = new URL(value, location.href); return ['https:', 'http:'].includes(url.protocol) ? url.href : null; } catch { return null; }
  }
  const isExternal = url => { try { return new URL(url).origin !== location.origin; } catch { return false; } };
  function driveFile(url) {
    try {
      const u = new URL(url);
      if (u.hostname !== 'drive.google.com') return null;
      const id = u.pathname.match(/\/file\/d\/([\w-]+)/)?.[1] || (u.pathname === '/open' ? u.searchParams.get('id') : null);
      return id ? { id, embed: `https://drive.google.com/file/d/${id}/preview`, view: `https://drive.google.com/file/d/${id}/view` } : null;
    } catch { return null; }
  }
  const isDriveFolder = url => /drive\.google\.com\/drive\/(u\/\d+\/)?folders\//.test(url || '');

  // ---------- Avisos rápidos ----------
  let toastTimer;
  function toast(message) {
    const t = $('#toast'); t.textContent = message; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }

  // ---------- Progresso (só neste aparelho) ----------
  const store = {
    get(key) { try { return new Set(JSON.parse(localStorage.getItem(key) || '[]')); } catch { return new Set(); } },
    set(key, set) { try { localStorage.setItem(key, JSON.stringify([...set])); } catch { /* sem armazenamento: vale só nesta visita */ } }
  };
  const watched = store.get('kraken_watched_v1');
  const journeyDone = store.get('kraken_journey_v2');
  const allLessons = C.aulas.flatMap(t => t.itens.map(item => ({ ...item, trilha: t })));
  let lastLesson;
  try { lastLesson = localStorage.getItem('kraken_last_lesson'); } catch { /* navegação privada */ }
  function setWatched(id, value = true) {
    value ? watched.add(id) : watched.delete(id);
    store.set('kraken_watched_v1', watched);
    renderAulas(); renderHome();
  }
  function completeStep(acao, value = true) {
    if (!acao) return;
    const had = journeyDone.has(acao);
    value ? journeyDone.add(acao) : journeyDone.delete(acao);
    store.set('kraken_journey_v2', journeyDone);
    renderHome();
    if (value && !had) toast('Passo concluído');
  }

  // ---------- Nome e avatar ----------
  function setMyName(name) {
    ME.name = name;
    $$('[data-my-name]').forEach(n => { n.textContent = name; });
    $$('[data-avatar]').forEach(n => { n.textContent = (name || '?').trim().charAt(0).toUpperCase(); });
  }
  setMyName(ME.name || 'Aluno');

  // ---------- Abas ----------
  const TABS = ['inicio', 'aulas', 'downloads', 'comunidade', 'mentoria', 'ajuda'];
  const LEGACY = { videos: 'aulas', executores: 'downloads', links: 'downloads', 'kraken-app': 'downloads', app: 'downloads', informacoes: 'ajuda', info: 'ajuda', chat: 'comunidade' };
  const TITLES = { inicio: 'Início', aulas: 'Aulas', downloads: 'Downloads', comunidade: 'Comunidade', mentoria: 'Mentoria', ajuda: 'Ajuda' };
  let currentTab = 'inicio';
  function openTab(hash, { focus = false } = {}) {
    let [tab, sub] = (hash || '').replace(/^#/, '').split('/');
    tab = LEGACY[tab] || tab;
    if (!TABS.includes(tab)) tab = 'inicio';
    currentTab = tab;
    for (const id of TABS) {
      $('#tab-' + id).hidden = id !== tab;
      const link = $('#nav-' + id);
      if (id === tab) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
    }
    document.body.dataset.tab = tab;
    if (tab === 'aulas' && sub && !document.getElementById('aulas-' + sub) && C.aulas.some(t => t.id === sub)) {
      $('#lesson-search').value = '';
      $('#lesson-status').value = 'all';
      renderAulas();
    }
    const target = sub && document.getElementById(tab + '-' + sub);
    if (target) setTimeout(() => target.scrollIntoView({ block: 'start' }), 30);
    else window.scrollTo({ top: 0 });
    if (focus) $('#conteudo').focus({ preventScroll: true });
    document.title = TITLES[tab] + ' · Kraken AI';
    $('#page-location').textContent = TITLES[tab];
    chats.forEach(c => c.setActive(c.tab === tab));
  }
  function go(hash) { if (location.hash === hash) openTab(hash); else location.hash = hash; }
  window.addEventListener('hashchange', () => openTab(location.hash, { focus: true }));

  // ---------- Player (vídeo local ou Google Drive) ----------
  const player = $('#player'), playerContent = $('#player-content'), playerStatus = $('#player-status');
  let activeHls = null, current = null, previousFocus;
  function nextOf(item) {
    const list = item.trilha.itens; const i = list.findIndex(x => x.id === item.id);
    return list[i + 1] ? { ...list[i + 1], trilha: item.trilha } : null;
  }
  function updatePlayerButtons() {
    const mark = $('#player-mark');
    mark.textContent = watched.has(current.id) ? '✓ Assistida' : 'Marcar como assistida';
    mark.setAttribute('aria-pressed', String(watched.has(current.id)));
    const next = nextOf(current); $('#player-next').hidden = !next || !safeUrl(next.src);
  }
  function openLesson(item) {
    const src = safeUrl(item.src);
    if (!src) return;
    if (isDriveFolder(src)) { window.open(src, '_blank', 'noopener'); return; }
    if (!player.open) previousFocus = document.activeElement;
    current = item;
    lastLesson = item.id;
    try { localStorage.setItem('kraken_last_lesson', lastLesson); } catch { /* navegação privada */ }
    activeHls?.destroy(); activeHls = null;
    $('#player-title').textContent = item.titulo;
    const drive = driveFile(src);
    const open = $('#player-open'); open.hidden = !drive; if (drive) open.href = drive.view;
    playerStatus.hidden = false; playerStatus.textContent = 'Carregando vídeo…';
    if (drive) {
      const frame = el('iframe', { src: drive.embed, title: item.titulo, allow: 'autoplay; fullscreen', allowfullscreen: true, loading: 'lazy' });
      frame.addEventListener('load', () => { playerStatus.hidden = true; }, { once: true });
      playerContent.replaceChildren(el('div', { class: 'kx-frame' }, frame));
    } else {
      const video = el('video', { controls: true, playsinline: true, preload: 'metadata', 'aria-label': item.titulo });
      if (safeUrl(item.poster)) video.poster = safeUrl(item.poster);
      video.addEventListener('loadeddata', () => { playerStatus.hidden = true; }, { once: true });
      video.addEventListener('error', () => { playerStatus.hidden = false; playerStatus.textContent = 'Não foi possível carregar o vídeo. Atualize a página e tente de novo.'; });
      video.addEventListener('timeupdate', () => { if (video.duration && video.currentTime / video.duration > 0.9 && !watched.has(item.id)) { setWatched(item.id); updatePlayerButtons(); } });
      playerContent.replaceChildren(video);
      if (/\.m3u8(?:[?#]|$)/i.test(src) && !video.canPlayType('application/vnd.apple.mpegurl')) {
        if (window.Hls?.isSupported()) {
          activeHls = new Hls({ maxBufferLength: 30, maxMaxBufferLength: 60, backBufferLength: 30 });
          activeHls.on(Hls.Events.MANIFEST_PARSED, () => video.play().catch(() => {}));
          activeHls.on(Hls.Events.ERROR, (_, data) => { if (data.fatal) { playerStatus.hidden = false; playerStatus.textContent = 'Não foi possível carregar o vídeo. Atualize a página (o acesso é renovado a cada 6 horas).'; } });
          activeHls.loadSource(src); activeHls.attachMedia(video);
        } else playerStatus.textContent = 'Seu navegador não suporta este vídeo. Use Chrome, Edge ou Safari atualizados.';
      } else { video.src = src; video.play().catch(() => {}); }
    }
    player.showModal(); document.body.classList.add('modal-open');
    updatePlayerButtons();
  }
  $('#close-player').addEventListener('click', () => player.close());
  $('#player-mark').addEventListener('click', () => { setWatched(current.id, !watched.has(current.id)); updatePlayerButtons(); });
  $('#player-next').addEventListener('click', () => { const next = nextOf(current); if (next) openLesson(next); });
  player.addEventListener('close', () => {
    playerContent.querySelector('video')?.pause(); activeHls?.destroy(); activeHls = null; playerContent.replaceChildren(); playerStatus.hidden = true;
    document.body.classList.remove('modal-open');
    renderHome();
    const focusTarget = previousFocus?.isConnected ? previousFocus
      : $$('.kx-lesson').find(button => button.dataset.lesson === current.id && button.getClientRects().length)
        || (currentTab === 'inicio' && $('#home-continue button')) || $('#conteudo');
    focusTarget.focus({ preventScroll: true });
  });
  player.addEventListener('click', event => {
    if (event.target !== player) return; const r = player.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) player.close();
  });

  // ---------- Aulas ----------
  function lessonCard(item) {
    const src = safeUrl(item.src);
    const done = watched.has(item.id);
    const kind = !src ? 'Em preparação' : isDriveFolder(src) ? 'Abrir pasta no Drive' : (item.duracao || (driveFile(src) ? 'Google Drive' : 'Assistir'));
    const cover = el('span', { class: 'kx-cover' },
      el('span', { class: 'kx-cover-num', 'aria-hidden': 'true', text: item.numero || '' }),
      el('span', { class: 'kx-play', 'aria-hidden': 'true' }),
      el('span', { class: 'kx-cover-time', text: kind }),
      done ? el('span', { class: 'kx-cover-flag is-done', text: '✓ Assistida' }) : (item.novo ? el('span', { class: 'kx-cover-flag', text: 'Nova' }) : null));
    if (safeUrl(item.poster)) {
      const img = el('img', { src: safeUrl(item.poster), alt: '', loading: 'lazy' });
      img.addEventListener('error', () => img.remove()); cover.prepend(img);
    }
    return el('button', {
      type: 'button', class: 'kx-lesson' + (done ? ' is-done' : ''), disabled: !src, 'data-lesson': item.id,
      'aria-label': `${item.titulo}${item.duracao ? ', ' + item.duracao : ''}${done ? ', assistida' : ''}${src ? '' : ', em preparação'}`,
      onclick: () => openLesson(item)
    }, cover, el('span', { class: 'kx-lesson-meta' },
      el('strong', { text: item.titulo }), item.descricao ? el('small', { text: item.descricao }) : null));
  }
  const lessonSearch = $('#lesson-search'), lessonStatus = $('#lesson-status');
  const searchKey = value => (value || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  lessonSearch.addEventListener('input', renderAulas);
  lessonStatus.addEventListener('change', renderAulas);
  const playable = allLessons.filter(i => safeUrl(i.src));
  function renderAulas() {
    const total = playable.length, seen = playable.filter(i => watched.has(i.id)).length;
    const query = searchKey(lessonSearch.value);
    const status = lessonStatus.value;
    const tracks = C.aulas.map(t => ({ track: t, items: t.itens.filter(i =>
      (status === 'all' || (safeUrl(i.src) && watched.has(i.id) === (status === 'done'))) &&
      searchKey([i.titulo, i.descricao, t.titulo, t.instrutor].join(' ')).includes(query)
    ) })).filter(t => t.items.length);
    const matches = tracks.reduce((sum, t) => sum + t.items.length, 0);
    $('#lesson-results').textContent = matches === 1 ? '1 aula' : `${matches} aulas`;
    $('#aulas-progress').replaceChildren(el('span', { text: `${seen} de ${total} assistidas` }),
      el('span', { class: 'kx-bar' }, el('span', { style: `width:${total ? Math.round(seen / total * 100) : 0}%` })));
    $('#aulas-chips').replaceChildren(...tracks.map(({ track: t, items }) => el('a', { class: 'kx-chip', href: `#aulas/${t.id}`, onclick: () => { if (location.hash === `#aulas/${t.id}`) document.getElementById('aulas-' + t.id)?.scrollIntoView(); } }, t.titulo, el('span', { text: String(items.length) }))));
    $('#aulas-list').replaceChildren(...tracks.map(({ track: t, items }) => {
      const available = t.itens.filter(i => safeUrl(i.src));
      const seenHere = available.filter(i => watched.has(i.id)).length;
      return el('section', { class: 'kx-track', id: 'aulas-' + t.id, 'aria-labelledby': 'trilha-' + t.id },
        el('div', { class: 'kx-track-head' },
          el('div', {}, el('p', { class: 'kx-eyebrow', text: `TRILHA ${String(C.aulas.indexOf(t) + 1).padStart(2, '0')}` }), el('h2', { id: 'trilha-' + t.id, text: t.titulo }),
            t.instrutor ? el('p', { class: 'kx-instructor' }, el('span', { 'aria-hidden': 'true', text: t.instrutor[0] }), t.instrutor) : null,
            t.descricao ? el('p', { class: 'kx-muted', text: t.descricao }) : null),
          el('span', { class: 'kx-badge', text: `${seenHere}/${available.length} assistidas` })),
        el('div', { class: 'kx-grid kx-grid-3' }, items.map(item => lessonCard({ ...item, trilha: t }))));
    }));
    if (!C.aulas.length) $('#aulas-list').append(el('p', { class: 'kx-empty', text: 'As aulas serão publicadas em breve.' }));
    else if (!matches) $('#aulas-list').append(el('div', { class: 'kx-card kx-empty' },
      el('h2', { text: 'Nenhuma aula encontrada' }), el('button', { type: 'button', class: 'kx-btn kx-btn-quiet', onclick: () => {
        lessonSearch.value = ''; lessonStatus.value = 'all'; renderAulas(); lessonSearch.focus();
      } }, 'Limpar filtros')));
  }

  // ---------- Downloads ----------
  const featured = C.executores.find(e => e.destaque);
  function downloadLink(e, label, onclick) {
    if (e?.bloqueado) return el('button', { type: 'button', class: 'kx-btn kx-btn-big', onclick: () => openSupport() }, '🔒 Liberar download');
    const url = safeUrl(e?.url);
    if (!url) return null;
    return el('a', { class: 'kx-btn kx-btn-big', href: url, ...(isExternal(url) ? { target: '_blank', rel: 'noopener noreferrer' } : { download: '' }), onclick }, label);
  }
  function renderDownloads() {
    const box = $('#downloads-featured');
    if (featured) {
      const btn = downloadLink(featured, 'Baixar para Windows', () => completeStep('download'));
      box.replaceChildren(el('article', { class: 'kx-hero-dl', id: 'downloads-' + featured.id },
        el('div', { class: 'kx-hero-dl-copy' },
          el('img', { src: '/assets/icon-512.png', alt: '', width: '72', height: '72', class: 'kx-hero-dl-icon' }),
          el('div', {}, el('h2', { text: featured.titulo }),
            el('p', { class: 'kx-tagline', text: [featured.sistema, featured.versao ? 'versão ' + featured.versao : ''].filter(Boolean).join(' • ') }),
            el('p', { class: 'kx-muted', text: featured.descricao }))),
        el('ol', { class: 'kx-install' },
          el('li', {}, el('strong', { text: 'Baixe' }), el('span', { text: 'Clique no botão e salve o instalador.' })),
          el('li', {}, el('strong', { text: 'Instale' }), el('span', { text: 'Abra o arquivo. Se o Windows avisar, clique em "Mais informações" e "Executar assim mesmo".' })),
          el('li', {}, el('strong', { text: 'Abra' }), el('span', { text: 'Procure "Kraken" no menu Iniciar.' }))),
        el('div', { class: 'kx-hero-dl-action' }, btn || el('p', { class: 'kx-note', text: ME.owner ? 'Falta o link do instalador. Cole em Editar conteúdo → Executores → Kraken AI para Windows.' : 'O link do instalador será publicado aqui em instantes.' }),
          featured.fonte && btn ? el('small', { class: 'kx-muted', text: 'Download pelo ' + featured.fonte }) : null,
          safeUrl(featured.tutorial) ? el('a', { class: 'kx-btn kx-btn-quiet', href: safeUrl(featured.tutorial), target: '_blank', rel: 'noopener noreferrer', text: '▶ Ver tutorial de instalação' }) : null)));
    } else box.replaceChildren();

    const list = C.executores.filter(e => e.tipo !== 'protegido' && !e.destaque);
    $('#executores-list').replaceChildren(...list.map(e => {
      const url = safeUrl(e.url); const soon = e.status === 'em-breve' || !url;
      return el('article', { class: 'kx-card kx-exec' + (soon ? ' is-soon' : ''), id: 'downloads-' + e.id },
        el('div', { class: 'kx-exec-top' }, el('h3', { text: e.titulo }), el('span', { class: 'kx-badge ' + (soon ? '' : 'is-ok'), text: soon ? 'Em breve' : 'Disponível' })),
        el('p', { class: 'kx-tagline', text: e.sistema }),
        el('p', { class: 'kx-muted', text: e.descricao }),
        soon ? el('span', { class: 'kx-btn kx-btn-quiet is-disabled', 'aria-disabled': 'true', text: 'Link em breve' })
          : el('a', { class: 'kx-btn kx-btn-quiet', href: url, target: '_blank', rel: 'noopener noreferrer', text: 'Baixar' + (e.fonte ? ' pelo ' + e.fonte : '') }));
    }));
    $('#executores-list').previousElementSibling.hidden = !list.length;

    $('#links-list').replaceChildren(...C.links.map(g => g.itens.length ? el('section', { class: 'kx-card kx-link-group', id: 'downloads-' + g.id },
      el('h3', { text: g.titulo }), g.descricao ? el('p', { class: 'kx-muted', text: g.descricao }) : null,
      el('div', { class: 'kx-links' }, g.itens.map(item => {
        const url = safeUrl(item.url);
        const body = el('span', { class: 'kx-link-text' }, el('strong', {}, item.titulo, item.novo ? el('span', { class: 'kx-new', text: 'Novo' }) : null), item.descricao ? el('small', { text: item.descricao }) : null);
        if (!url) return el('div', { class: 'kx-link is-soon', 'aria-disabled': 'true' }, body, el('span', { class: 'kx-badge', text: 'Em breve' }));
        const external = isExternal(url);
        return el('a', { class: 'kx-link', href: url, ...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {}), ...(item.download ? { download: '' } : {}) },
          body, el('span', { class: 'kx-link-go', text: item.download ? 'Baixar' : (item.fonte || 'Abrir') }));
      }))) : null).filter(Boolean));
  }

  // ---------- Início: trilha "Comece aqui" ----------
  let openStep = null;
  function stepDone(s) { return journeyDone.has(s.acao) || (s.acao === 'aula' && s.aulaId && watched.has(s.aulaId)); }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch {
      const area = el('textarea', { style: 'position:fixed;opacity:0' }); area.value = text; document.body.append(area); area.select();
      const ok = document.execCommand('copy'); area.remove(); return ok;
    }
  }
  function stepAction(s) {
    if (s.acao === 'download') {
      const btn = downloadLink(featured, 'Baixar Kraken AI', () => completeStep('download'));
      return el('div', { class: 'kx-step-actions' }, btn || el('a', { class: 'kx-btn', href: '#downloads', text: 'Ver downloads' }),
        el('a', { class: 'kx-text-link', href: '#downloads', text: 'Como instalar' }));
    }
    if (s.acao === 'aula') {
      const lesson = allLessons.find(l => l.id === s.aulaId) || allLessons[0];
      return el('div', { class: 'kx-step-actions' }, lesson ? el('button', { type: 'button', class: 'kx-btn', onclick: () => openLesson(lesson) }, 'Assistir agora') : el('a', { class: 'kx-btn', href: '#aulas', text: 'Ver aulas' }),
        lesson?.duracao ? el('span', { class: 'kx-muted', text: lesson.duracao }) : null);
    }
    if (s.acao === 'gatilho') {
      const prompts = C.info.gatilhos || [];
      return el('div', { class: 'kx-prompts' }, prompts.map(p => el('figure', { class: 'kx-prompt' },
        el('figcaption', {}, el('strong', { text: p.titulo }),
          el('button', { type: 'button', class: 'kx-btn kx-btn-small', onclick: async e => {
            const button = e.currentTarget;
            if (await copyText(p.texto)) { button.textContent = 'Copiado'; completeStep('gatilho'); toast('Comando copiado. Cole no Kraken AI e troque o que está entre [colchetes].'); }
            else toast('Não deu para copiar. Selecione o texto e use Ctrl+C.');
          } }, 'Copiar')),
        el('blockquote', { text: p.texto }))));
    }
    if (s.acao === 'comunidade') return el('div', { class: 'kx-step-actions' }, el('a', { class: 'kx-btn', href: '#comunidade', text: 'Ir para a comunidade' }));
    return s.aba ? el('div', { class: 'kx-step-actions' }, el('a', { class: 'kx-btn', href: '#' + s.aba, text: 'Abrir' })) : null;
  }
  function renderHome() {
    const steps = C.info.passos || [];
    const doneCount = steps.filter(stepDone).length;
    const firstOpen = steps.findIndex(s => !stepDone(s));
    const showIndex = openStep ?? firstOpen;
    $('#journey-count').textContent = doneCount === steps.length && steps.length ? 'Trilha completa' : `${doneCount} de ${steps.length}`;
    $('#journey-bar').style.width = (steps.length ? Math.round(doneCount / steps.length * 100) : 0) + '%';
    $('#hello-lead').textContent = doneCount === steps.length && steps.length
      ? 'Você completou a trilha inicial. Continue nas aulas e conte na comunidade o que está criando.'
      : 'Siga a trilha abaixo para sair do zero e criar seu primeiro projeto com a Kraken.';
    $('#journey').replaceChildren(...steps.map((s, i) => {
      const done = stepDone(s); const isOpen = i === showIndex;
      return el('li', { class: 'kx-step' + (done ? ' is-done' : '') + (isOpen ? ' is-open' : '') + (i === firstOpen ? ' is-current' : '') },
        el('button', { type: 'button', class: 'kx-step-head', 'aria-expanded': String(isOpen), onclick: () => { openStep = isOpen ? -1 : i; renderHome(); } },
          el('span', { class: 'kx-step-dot', 'aria-hidden': 'true', text: done ? '✓' : String(i + 1) }),
          el('span', { class: 'kx-step-text' }, el('strong', { text: s.titulo }), el('span', { class: 'kx-muted', text: s.descricao }))),
        isOpen ? el('div', { class: 'kx-step-body' }, stepAction(s),
          el('button', { type: 'button', class: 'kx-check', 'aria-pressed': String(done), onclick: () => { openStep = null; completeStep(s.acao || 'passo-' + i, !done); } }, done ? 'Desmarcar passo' : 'Já fiz este passo')) : null);
    }));
    const recent = playable.find(i => i.id === lastLesson);
    const resume = recent && !watched.has(recent.id);
    const next = resume ? recent : playable.find(i => !watched.has(i.id));
    const seen = playable.filter(i => watched.has(i.id)).length;
    $('#home-lesson-count').textContent = playable.length ? `${seen} de ${playable.length} assistidas` : 'Trilhas e tutoriais';
    $('#home-continue').replaceChildren(
      next ? el('button', { type: 'button', class: 'kx-btn', onclick: () => openLesson(next) }, resume ? 'Retomar aula' : seen ? 'Assistir próxima aula' : 'Assistir primeira aula')
        : el('a', { class: 'kx-btn', href: '#aulas', text: 'Explorar aulas' }),
      next ? el('span', { class: 'kx-muted', text: next.titulo }) : null);
  }

  // ---------- Chat (Comunidade e Mentoria) ----------
  const timeFmt = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const dayFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' });
  function when(iso) {
    const d = new Date(iso); const today = new Date();
    return d.toDateString() === today.toDateString() ? timeFmt.format(d) : dayFmt.format(d) + ', ' + timeFmt.format(d);
  }
  async function api(body) {
    const res = await fetch('/api/chat', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || 'Não foi possível concluir. Tente de novo.');
    return data;
  }
  class Chat {
    constructor(root) {
      this.root = root; this.room = root.dataset.chat; this.tab = root.closest('[data-room]').dataset.room; this.list = $('[data-messages]', root);
      this.status = $('[data-status]', root); this.form = $('[data-composer]', root); this.input = $('textarea', this.form);
      this.lastId = 0; this.timer = null; this.active = false; this.loaded = false;
      this.form.addEventListener('submit', e => { e.preventDefault(); this.send(); });
      this.input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); this.send(); } });
      this.input.addEventListener('input', () => { this.input.style.height = 'auto'; this.input.style.height = Math.min(this.input.scrollHeight, 160) + 'px'; });
    }
    setActive(on) {
      this.active = on; clearTimeout(this.timer);
      if (on) this.poll(true);
    }
    lock(locked) {
      const box = $('[data-locked]', this.root);
      box.hidden = !locked; this.form.hidden = locked; this.list.hidden = locked;
      if (locked) box.replaceChildren(el('div', { class: 'kx-locked-mark', 'aria-hidden': 'true' }),
        el('h2', { text: 'A mentoria é uma sala fechada' }),
        el('p', { class: 'kx-muted', text: 'Ela fica liberada para quem tem o plano de mentoria e para alunos convidados pela equipe. Se você comprou o plano e a sala não abriu, fale com o suporte usando o e-mail da compra.' }),
        el('a', { class: 'kx-btn kx-btn-gold', href: '#ajuda', text: 'Falar com o suporte' }));
    }
    async poll(first = false) {
      clearTimeout(this.timer);
      try {
        const res = await fetch(`/api/chat?room=${this.room}&after=${this.lastId}`, { credentials: 'same-origin', cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        if (data.me?.name && data.me.name !== ME.name) setMyName(data.me.name);
        if (res.status === 403 && data.error === 'mentoria_locked') { this.lock(true); return; }
        if (!res.ok) throw new Error(data.message || 'Não foi possível carregar o chat.');
        this.lock(false);
        this.add(data.messages || [], first);
        this.status.textContent = '';
      } catch (err) { this.status.textContent = err.message; }
      if (this.active && !document.hidden) this.timer = setTimeout(() => this.poll(), 4000);
    }
    add(messages, first) {
      if (!this.loaded && !messages.length) this.list.replaceChildren(el('li', { class: 'kx-chat-empty', text: this.tab === 'mentoria' ? 'Nenhuma mensagem ainda. Conte qual é o seu projeto e onde você travou.' : 'Ninguém falou ainda. Seja o primeiro a se apresentar.' }));
      if (messages.length && !this.loaded) this.list.replaceChildren();
      this.loaded = true;
      const nearBottom = this.list.scrollHeight - this.list.scrollTop - this.list.clientHeight < 120;
      for (const m of messages) {
        this.lastId = Math.max(this.lastId, m.id);
        this.list.append(el('li', { class: 'kx-msg' + (m.mine ? ' is-mine' : '') + (m.staff ? ' is-staff' : ''), 'data-id': m.id },
          el('span', { class: 'kx-msg-avatar', 'aria-hidden': 'true', text: (m.name || '?').charAt(0).toUpperCase() }),
          el('div', { class: 'kx-msg-bubble' },
            el('p', { class: 'kx-msg-meta' }, el('strong', { text: m.mine ? 'Você' : m.name }), m.staff ? el('span', { class: 'kx-staff', text: 'Equipe' }) : null,
              el('time', { datetime: m.at, text: when(m.at) }), ME.owner && m.email && !m.staff ? el('span', { class: 'kx-msg-email', text: m.email }) : null),
            el('p', { class: 'kx-msg-body', text: m.body }),
            ME.owner ? el('button', { type: 'button', class: 'kx-msg-del', onclick: () => this.remove(m.id) }, 'Apagar') : null)));
      }
      if (first || nearBottom) this.list.scrollTop = this.list.scrollHeight;
    }
    async send() {
      const text = this.input.value.trim(); if (!text) return;
      const btn = $('button[type="submit"]', this.form); btn.disabled = true;
      try {
        await api({ action: 'send', room: this.room, body: text });
        this.input.value = ''; this.input.style.height = 'auto';
        if (this.tab === 'comunidade') completeStep('comunidade');
        await this.poll();
      } catch (err) { this.status.textContent = err.message; }
      btn.disabled = false; this.input.focus();
    }
    async remove(id) {
      if (!confirm('Apagar esta mensagem para todos?')) return;
      try { await api({ action: 'delete', id }); this.list.querySelector(`[data-id="${id}"]`)?.remove(); } catch (err) { this.status.textContent = err.message; }
    }
  }
  const chats = $$('[data-chat]').map(root => new Chat(root));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) chats.forEach(c => c.active && c.poll()); });
  if (!ME.mentoria) chats.find(c => c.tab === 'mentoria')?.lock(true);

  async function renderPulse() {
    const list = $('#home-pulse');
    try {
      const res = await fetch('/api/chat?room=geral', { credentials: 'same-origin', cache: 'no-store' });
      const data = await res.json();
      const last = (data.messages || []).slice(-3).reverse();
      list.replaceChildren(...(last.length ? last.map(m => el('li', {},
        el('span', { class: 'kx-msg-avatar', 'aria-hidden': 'true', text: (m.name || '?').charAt(0).toUpperCase() }),
        el('span', {}, el('strong', { text: m.mine ? 'Você' : m.name }), el('span', { class: 'kx-muted', text: m.body.length > 90 ? m.body.slice(0, 90) + '…' : m.body }))))
        : [el('li', { class: 'kx-muted', text: 'Ainda sem conversas. Que tal se apresentar?' })]));
    } catch { list.replaceChildren(el('li', { class: 'kx-muted', text: 'O chat não carregou agora.' })); }
  }

  // ---------- Nome no chat ----------
  const nameDialog = $('#name-dialog');
  $$('[data-edit-name]').forEach(b => b.addEventListener('click', () => {
    if (ME.owner) { toast('A equipe sempre aparece como "Equipe Kraken".'); return; }
    $('#name-input').value = ME.name || ''; $('#name-status').textContent = ''; nameDialog.showModal(); $('#name-input').select();
  }));
  $('#name-cancel').addEventListener('click', () => nameDialog.close());
  $('#name-form').addEventListener('submit', async e => {
    e.preventDefault();
    try { const r = await api({ action: 'name', name: $('#name-input').value }); setMyName(r.name); nameDialog.close(); toast('Nome atualizado'); }
    catch (err) { $('#name-status').textContent = err.message; }
  });

  // ---------- Ajuda ----------
  function renderInfo() {
    $('#info-avisos').replaceChildren(...(C.info.avisos || []).map(t => el('li', { text: t })));
    $('#info-faq').replaceChildren(...(C.info.perguntas || []).map(q => el('details', {}, el('summary', { text: q.p }), el('p', { text: q.r }))));
  }

  // ---------- Sair ----------
  async function logout(event) {
    event.currentTarget.disabled = true;
    try { await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }); } catch {}
    location.href = '/';
  }
  $$('[data-logout]').forEach(b => b.addEventListener('click', logout));

  // ---------- Grupo do WhatsApp ----------
  const group = safeUrl(ME.whatsapp);
  if (group) {
    const wa = () => el('a', { class: 'kx-wa', href: group, target: '_blank', rel: 'noopener noreferrer' },
      el('span', { class: 'kx-wa-icon', 'aria-hidden': 'true', html: '<svg viewBox="0 0 24 24"><path d="M5.5 18.5 4 21l2.7-1.3A8.5 8.5 0 1 0 3.5 12c0 1.6.5 3.2 1.3 4.5z"/><path d="M9 8.5c.2 2.9 2.6 5.5 5.6 6l1.2-1.2-1.8-1-1 .7c-1-.5-1.8-1.3-2.3-2.3l.7-1-1-1.8z"/></svg>' }),
      el('span', {}, el('strong', { text: 'Grupo dos alunos no WhatsApp' }), el('small', { text: 'Avisos, aulas novas e ajuda da turma' })));
    $('#home-whatsapp').replaceChildren(wa());
    $('#tab-comunidade .kx-head').after(wa());
  }


  // ---------- Suporte: comprovante para liberar o download ----------
  const spDialog = $('#support');
  let spTimer = null; let spBusy = false;
  const spDate = iso => iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  const SP_STATUS = { pendente: ['Em análise', 'is-warn'], aprovado: ['Liberado', 'is-ok'], recusado: ['Recusado', 'is-bad'] };

  async function spApi(body) {
    const res = await fetch('/api/suporte', { method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store',
      headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || 'Não foi possível concluir. Tente de novo.');
    return data;
  }

  // Foto do comprovante → JPEG menor (até 1600 px), para caber no envio.
  async function compressImage(file) {
    if (!/^image\//.test(file.type)) throw new Error('Envie uma foto ou print do comprovante (JPG ou PNG). PDF não é aceito.');
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('Não consegui abrir essa imagem. Tente um print da tela.')); i.src = url; });
      let max = 1600, q = 0.82;
      for (let i = 0; i < 6; i++) {
        const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.naturalWidth * scale); canvas.height = Math.round(img.naturalHeight * scale);
        const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const data = canvas.toDataURL('image/jpeg', q);
        if (data.length < 950_000) return data;
        max *= 0.75; q = Math.max(0.5, q - 0.08);
      }
      throw new Error('A imagem ficou grande demais. Tente um print da tela.');
    } finally { URL.revokeObjectURL(url); }
  }

  function spForm(previous) {
    let imagem = null;
    const preview = el('div', { class: 'kx-sp-preview', hidden: true });
    const status = el('p', { class: 'kx-chat-status', role: 'status' });
    const file = el('input', { type: 'file', accept: 'image/*', id: 'sp-file', required: true });
    const nome = el('input', { id: 'sp-nome', maxlength: '60', required: true, autocomplete: 'name', placeholder: 'Seu nome completo', value: ME.owner ? '' : (ME.name || '') });
    file.addEventListener('change', async () => {
      imagem = null; preview.hidden = true; status.textContent = '';
      const f = file.files[0]; if (!f) return;
      try { status.textContent = 'Preparando a foto…'; imagem = await compressImage(f); preview.replaceChildren(el('img', { src: imagem, alt: 'Prévia do comprovante' })); preview.hidden = false; status.textContent = ''; }
      catch (e) { status.textContent = e.message; file.value = ''; }
    });
    const form = el('form', { class: 'kx-sp-form', onsubmit: async ev => {
      ev.preventDefault();
      if (!imagem) { status.textContent = 'Escolha a foto do comprovante.'; return; }
      const btn = form.querySelector('[type=submit]'); btn.disabled = true; status.textContent = 'Enviando…';
      try { spRender(await spApi({ action: 'abrir', nome: nome.value, imagem })); toast('Comprovante enviado! Aguarde a liberação.'); }
      catch (e) { status.textContent = e.message; }
      finally { btn.disabled = false; }
    } },
      previous ? el('p', { class: 'kx-sp-alert', text: 'Seu último comprovante foi recusado. Confira a mensagem do suporte abaixo e envie outro.' }) : null,
      el('ol', { class: 'kx-sp-steps' },
        el('li', { text: 'Escreva seu nome completo.' }),
        el('li', { text: 'Anexe a foto ou o print do comprovante de pagamento.' }),
        el('li', { text: 'Um administrador confere e libera o download. Você acompanha tudo por aqui.' })),
      el('label', { class: 'kx-sp-field', for: 'sp-nome' }, el('span', { text: 'Nome completo' }), nome),
      el('label', { class: 'kx-sp-field kx-sp-file', for: 'sp-file' }, el('span', { text: 'Foto do comprovante' }), file),
      preview, status,
      el('button', { class: 'kx-btn kx-btn-big', type: 'submit' }, 'Enviar comprovante'));
    return form;
  }

  function spThread(t) {
    const [label, tone] = SP_STATUS[t.status] || [t.status, ''];
    const list = el('ol', { class: 'kx-sp-msgs', 'aria-live': 'polite' }, ...t.mensagens.map(m => el('li', { class: 'kx-sp-msg is-' + m.author },
      el('span', { class: 'kx-sp-who', text: m.author === 'aluno' ? 'Você' : m.author === 'admin' ? 'Suporte Kraken' : 'Aviso' }),
      el('p', { text: m.body }), el('time', { text: spDate(m.created_at) }))));
    const box = el('textarea', { rows: '2', maxlength: '2000', placeholder: 'Escreva para o suporte…', required: true, 'aria-label': 'Mensagem para o suporte' });
    const form = el('form', { class: 'kx-composer', onsubmit: async ev => {
      ev.preventDefault();
      const texto = box.value.trim(); if (!texto) return;
      const btn = form.querySelector('button'); btn.disabled = true;
      try { spRender(await spApi({ action: 'mensagem', id: t.id, texto })); } catch (e) { toast(e.message); }
      finally { btn.disabled = false; }
    } }, box, el('button', { class: 'kx-btn', type: 'submit' }, 'Enviar'));
    return el('section', { class: 'kx-sp-ticket' },
      el('div', { class: 'kx-sp-ticket-head' }, el('strong', { text: `Chamado #${t.id}` }), el('span', { class: 'kx-sp-pill ' + tone, text: label })),
      el('a', { class: 'kx-sp-thumb', href: `/api/suporte-imagem?id=${t.id}`, target: '_blank', rel: 'noopener' }, el('img', { src: `/api/suporte-imagem?id=${t.id}`, alt: 'Seu comprovante', loading: 'lazy' })),
      list, form);
  }

  function spRender(d) {
    const body = $('#sp-body');
    if (d.owner) { body.replaceChildren(el('p', { class: 'kx-muted', text: 'Você é sócio: os comprovantes ficam no painel admin → Comprovantes.' }), el('a', { class: 'kx-btn', href: '/admin#comprovantes' }, 'Abrir Comprovantes')); return; }
    const atual = d.chamados[0];
    const parts = [];
    if (d.liberado) {
      $('#sp-sub').textContent = 'Seu download está liberado.';
      const url = safeUrl(d.download);
      if (featured && url && featured.bloqueado) { featured.url = d.download; featured.bloqueado = false; renderDownloads(); renderHome(); }
      parts.push(el('div', { class: 'kx-sp-ok' }, el('strong', { text: '✅ Download liberado!' }),
        url ? el('a', { class: 'kx-btn kx-btn-big', href: url, target: '_blank', rel: 'noopener noreferrer', onclick: () => completeStep('download') }, 'Baixar para Windows') : null));
    } else {
      $('#sp-sub').textContent = atual?.status === 'pendente' ? 'Comprovante em análise. Você recebe a resposta aqui.' : 'Envie o comprovante para liberar o app.';
    }
    if (!d.liberado && (!atual || atual.status === 'recusado')) parts.push(spForm(atual?.status === 'recusado'));
    if (atual) parts.push(spThread(atual));
    body.replaceChildren(...parts);
    const msgs = body.querySelector('.kx-sp-msgs'); if (msgs) msgs.scrollTop = msgs.scrollHeight;
  }

  async function spRefresh() {
    if (spBusy || !spDialog.open) return;
    if (document.activeElement && spDialog.contains(document.activeElement) && /TEXTAREA|INPUT/.test(document.activeElement.tagName) && document.activeElement.value) return;
    spBusy = true;
    try { spRender(await spApi()); } catch (e) { $('#sp-body').replaceChildren(el('p', { class: 'kx-muted', text: e.message })); }
    finally { spBusy = false; }
  }
  function openSupport() {
    if (!spDialog.open) { spDialog.showModal(); document.body.classList.add('modal-open'); }
    $('#sp-body').replaceChildren(el('p', { class: 'kx-muted', text: 'Carregando…' }));
    spRefresh(); clearInterval(spTimer); spTimer = setInterval(spRefresh, 12000);
  }
  function closeSupport() { clearInterval(spTimer); if (spDialog.open) spDialog.close(); }
  spDialog.addEventListener('close', () => { clearInterval(spTimer); document.body.classList.remove('modal-open'); });
  spDialog.addEventListener('click', ev => { if (ev.target === spDialog) closeSupport(); });
  $('#sp-close').addEventListener('click', closeSupport);
  $$('[data-support]').forEach(b => b.addEventListener('click', openSupport));

  renderAulas(); renderDownloads(); renderHome(); renderInfo(); renderPulse();
  openTab(location.hash);
})();
