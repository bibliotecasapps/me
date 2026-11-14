import { isOwner } from '../lib/owner.js';
import { readSession } from '../lib/session.js';
import { isAuthorized } from '../lib/supabase.js';
import { redirect, html } from '../lib/http.js';
import { loadContent, defaultContent } from '../lib/content-store.js';
import { memberDownloads } from '../lib/app-access.js';
import { mediaCookie } from '../lib/media.js';
import { mentoriaAccess, profileName } from '../lib/community.js';
import { whatsappGroupUrl } from '../lib/links.js';
import { downloadLiberado } from '../lib/support.js';

// O conteúdo vem do painel /admin/conteudo (banco). Sem nada salvo, usa lib/member-content.js.
// Este arquivo só monta a página e confere quem pode ver.

const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Conteúdo salvo antes da reforma não tem os campos novos: completa com o padrão.
export function withNewDefaults(source) {
  const base = defaultContent();
  const out = { ...source, info: { ...source.info } };
  if (!out.executores.some(e => e.destaque)) out.executores = [...base.executores.filter(e => e.destaque), ...out.executores.filter(e => e.id !== 'desktop')];
  // Aulas: completa com as aulas novas do padrão e troca vídeo local antigo pelo link do Drive.
  out.aulas = (out.aulas || []).map(trilha => {
    const padrao = base.aulas.find(t => t.id === trilha.id);
    if (!padrao) return trilha;
    const itens = (trilha.itens || []).map(item => {
      const d = padrao.itens.find(x => x.id === item.id);
      if (!d || !/^https:/.test(d.src) || (item.src && !item.src.startsWith('assets/videos/'))) return item;
      return { ...item, src: d.src, poster: d.poster, titulo: d.titulo, descricao: d.descricao, duracao: d.duracao };
    });
    const novos = padrao.itens.filter(d => !itens.some(x => x.id === d.id));
    return { ...trilha, itens: [...itens, ...novos] };
  });
  // Instalador: sempre a versão do código (link, versão e tutorial) e sai qualquer outro "Kraken" antigo da lista.
  const padrao = base.executores.find(e => e.destaque);
  out.executores = [
    { ...(out.executores.find(e => e.destaque) || {}), ...padrao },
    ...base.executores.filter(e => e.livre),
    ...out.executores.filter(e => !e.destaque && !e.livre && e.tipo !== 'protegido' && !/kraken/i.test(`${e.id} ${e.titulo}`))
  ];
  if (!out.info.gatilhos?.length) out.info.gatilhos = base.info.gatilhos;
  if (!out.info.passos?.some(p => p.acao)) out.info.passos = base.info.passos;
  return out;
}

export function buildContent(source, { owner = false, liberado = false } = {}) {
  const { aulas: AULAS, executores: RAW_EXEC, links: LINKS, info: INFORMACOES } = withNewDefaults(source);
  // Download do app só depois que um sócio aprovar o comprovante: sem aprovação o link nem chega ao navegador.
  const EXECUTORES = RAW_EXEC.map(e => e.destaque && !owner && !liberado ? { ...e, url: '', bloqueado: true } : e);
  // Aula sem "src" é rascunho: só os sócios veem.
  const aulas = AULAS.map(trilha => ({ ...trilha, itens: trilha.itens.filter(item => item.src || owner) }))
    .filter(trilha => trilha.itens.length);
  const links = LINKS.map(grupo => ({ ...grupo, itens: memberDownloads(grupo.itens) }));
  return { aulas, executores: EXECUTORES, links, info: INFORMACOES };
}

const NAV = [
  ['inicio', 'Início', '<path d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z"/>'],
  ['aulas', 'Aulas', '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="m10.5 9.5 4 2.5-4 2.5z"/>'],
  ['downloads', 'Downloads', '<path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19.5h14"/>'],
  ['comunidade', 'Comunidade', '<path d="M5 6.5h14a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 17.5H10l-4.5 3v-3H5A1.5 1.5 0 0 1 3.5 16V8A1.5 1.5 0 0 1 5 6.5z"/>'],
  ['mentoria', 'Mentoria', '<path d="m12 3.8 2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4-3.9-3.8 5.4-.8z"/>'],
  ['ajuda', 'Ajuda', '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.6a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.3M12 16.8v.2"/>']
];
const icon = path => `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;

function chatPanel(room, apiRoom, title, lead) {
  return `<section class="kx-panel kx-chat-panel" id="tab-${room}" data-room="${room}" aria-labelledby="h-${room}" hidden>
<div class="kx-head"><div><h1 id="h-${room}">${title}</h1><p class="kx-lead">${lead}</p></div>
<button type="button" class="kx-btn kx-btn-quiet" data-edit-name>Meu nome: <b data-my-name>…</b></button></div>
<div class="kx-chat" data-chat="${apiRoom}">
<div class="kx-chat-locked" data-locked hidden></div>
<ol class="kx-messages" data-messages aria-live="polite" aria-label="Mensagens"></ol>
<form class="kx-composer" data-composer><label class="visually-hidden" for="msg-${room}">Mensagem</label>
<textarea id="msg-${room}" rows="1" maxlength="1000" placeholder="Escreva uma mensagem…" required></textarea>
<button class="kx-btn" type="submit">Enviar</button></form>
<p class="kx-chat-status" data-status role="status"></p>
</div></section>`;
}

function renderMembersHtml({ label, owner = false, source, name, mentoria, liberado = false }) {
  const content = buildContent(source, { owner, liberado });
  const contentJson = JSON.stringify({ ...content, conta: { label, owner, name, mentoria, whatsapp: whatsappGroupUrl() } }).replace(/</g, '\\u003c');
  const nav = NAV.map(([id, text, path]) => `${id === 'inicio' || id === 'comunidade' ? `<span class="kx-nav-label">${id === 'inicio' ? 'Aprendizado' : 'Conexões e suporte'}</span>` : ''}<a class="kx-nav-item${id === 'mentoria' ? ' is-mentor' : ''}" href="#${id}" data-tab="${id}" id="nav-${id}">${icon(path)}<span>${text}</span>${id === 'mentoria' && !mentoria ? '<i class="kx-lock" aria-label="bloqueada">' + icon('<rect x="6" y="10.5" width="12" height="9" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>') + '</i>' : ''}</a>`).join('');
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#07050a"><meta name="robots" content="noindex,nofollow"><title>Área de membros · Kraken AI</title><link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-32.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Unbounded:wght@500;600;700&display=swap">
<link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/site.css"><link rel="stylesheet" href="/members.css"></head>
<body class="member-mode kx">
<a class="kx-skip" href="#conteudo">Pular para o conteúdo</a>
<div class="kx-app">
<aside class="kx-rail" aria-label="Menu da área de membros">
<a href="#inicio" class="kx-brand" aria-label="Kraken AI · Início"><img src="/assets/icon-64.png" alt="" width="34" height="34"><span>Kraken<b>AI</b></span></a>
<nav class="kx-nav" aria-label="Seções">${nav}</nav>
<div class="kx-account">
<span class="kx-avatar" aria-hidden="true" data-avatar></span>
<span class="kx-account-text"><strong data-my-name>${esc(name)}</strong><small title="${esc(label)}">${esc(label)}</small></span>
${owner ? '<a class="kx-admin-link" href="/admin">Painel admin</a><a class="kx-admin-link" href="/admin/conteudo">Editar conteúdo</a>' : ''}
<button type="button" class="kx-logout" data-logout>Sair</button>
</div>
</aside>

<main class="kx-main" id="conteudo" tabindex="-1">
<header class="kx-top"><div><strong>Área de membros</strong><span aria-hidden="true">/</span><span id="page-location">Início</span></div><a href="#ajuda" class="kx-top-profile" aria-label="Minha conta e suporte"><span class="kx-avatar" aria-hidden="true" data-avatar></span></a></header>

<section class="kx-panel" id="tab-inicio" aria-labelledby="h-inicio">
<div class="kx-hello">
<div class="kx-hero-copy"><p class="kx-eyebrow">KRAKEN AI <span> / </span> ACADEMIA</p><h1 id="h-inicio">Olá, <span data-my-name>${esc(name)}</span>.</h1><p class="kx-lead" id="hello-lead">Siga a trilha abaixo para criar seu primeiro projeto com a Kraken.</p><div class="kx-hero-actions" id="home-continue"><a href="#aulas" class="kx-btn">Explorar aulas</a></div></div>
<div class="kx-hero-art" aria-hidden="true"><img src="/assets/icon-512.png" alt="" width="512" height="512"></div>
</div>
<div class="kx-overview" aria-label="Aulas, ferramentas e comunidade">
<a href="#aulas" class="kx-shortcut">${icon(NAV[1][2])}<span><strong>Biblioteca de aulas</strong><small id="home-lesson-count">Trilhas e tutoriais</small></span><b aria-hidden="true">↗</b></a>
<a href="#downloads" class="kx-shortcut">${icon(NAV[2][2])}<span><strong>Downloads</strong><small>Instalador e materiais</small></span><b aria-hidden="true">↗</b></a>
<a href="#comunidade" class="kx-shortcut">${icon(NAV[3][2])}<span><strong>Comunidade</strong><small>Converse com outros alunos</small></span><b aria-hidden="true">↗</b></a>
</div>
<div class="kx-home">
<section class="kx-journey" aria-labelledby="journey-title"><div class="kx-journey-head"><h2 id="journey-title">Comece aqui</h2><span class="kx-journey-count" id="journey-count"></span></div>
<div class="kx-journey-bar" aria-hidden="true"><span id="journey-bar"></span></div>
<ol class="kx-steps" id="journey"></ol></section>
<aside class="kx-side">
<section class="kx-card kx-pulse" aria-labelledby="pulse-title"><div class="kx-card-head"><h2 id="pulse-title">Na comunidade agora</h2><a href="#comunidade" class="kx-text-link">Abrir chat</a></div><ol class="kx-pulse-list" id="home-pulse"><li class="kx-muted">Carregando conversas…</li></ol></section>
<div id="home-whatsapp"></div>
</aside>
</div>
</section>

<section class="kx-panel" id="tab-aulas" aria-labelledby="h-aulas" hidden>
<div class="kx-head"><div><h1 id="h-aulas">Aulas</h1><p class="kx-lead">Assista na ordem de cada trilha. As aulas assistidas ficam marcadas neste aparelho.</p></div><div class="kx-progress" id="aulas-progress"></div></div>
${owner && source.aulas.some(t => t.itens.some(i => !i.src)) ? '<p class="kx-note">Prévia dos sócios: aulas sem vídeo aparecem como rascunho e não são mostradas aos alunos.</p>' : ''}
<nav class="kx-chips" id="aulas-chips" aria-label="Trilhas"></nav>
<div class="kx-filters"><label>Buscar aulas<input type="search" id="lesson-search" placeholder="Título, tema ou instrutor"></label><label>Status<select id="lesson-status"><option value="all">Todas as aulas</option><option value="pending">Para assistir</option><option value="done">Assistidas</option></select></label><p id="lesson-results" role="status" class="kx-muted"></p></div>
<div id="aulas-list"></div>
</section>

<section class="kx-panel" id="tab-downloads" aria-labelledby="h-downloads" hidden>
<div class="kx-head"><div><h1 id="h-downloads">Downloads</h1><p class="kx-lead">O programa da Kraken, arquivos e materiais. Tudo o que você precisa instalar fica aqui.</p></div></div>
<div id="downloads-featured"></div>
<h2 class="kx-subtitle">Outras formas de rodar a Kraken</h2>
<div class="kx-grid kx-grid-3" id="executores-list"></div>
<h2 class="kx-subtitle">Arquivos e materiais</h2>
<div id="links-list"></div>
</section>

${chatPanel('comunidade', 'geral', 'Comunidade', 'Converse com os outros alunos, tire dúvidas e faça networking. Ninguém vê seu e-mail, só o seu nome.')}
${chatPanel('mentoria', 'mentoria', 'Mentoria', 'Sala fechada com a equipe Kraken. Mande seu projeto, suas dúvidas e acompanhe as orientações.')}

<section class="kx-panel" id="tab-ajuda" aria-labelledby="h-ajuda" hidden>
<div class="kx-head"><div><h1 id="h-ajuda">Ajuda</h1><p class="kx-lead">Sua conta, suporte, avisos e perguntas frequentes.</p></div></div>
<div class="kx-grid kx-grid-2">
<div class="kx-card"><h2>Sua conta</h2><dl class="kx-dl"><dt>E-mail</dt><dd>${esc(label)}</dd><dt>Nome no chat</dt><dd data-my-name>${esc(name)}</dd><dt>Mentoria</dt><dd>${mentoria ? 'Liberada' : 'Não liberada'}</dd></dl><div class="kx-row"><button type="button" class="kx-btn kx-btn-quiet" data-edit-name>Trocar nome</button><button type="button" class="kx-btn kx-btn-quiet" data-logout>Sair da conta</button></div></div>
<div class="kx-card"><h2>Suporte</h2><p class="kx-muted">Acesso, pagamento, instalação ou reembolso: escreva para</p><p class="kx-support"><a data-legal="email" href="#"></a></p><p class="kx-muted">Use o e-mail da compra para encontrarmos seu pedido mais rápido.</p><div class="kx-row"><button type="button" class="kx-btn kx-btn-quiet" data-support>Meus chamados de suporte</button></div></div>
</div>
<div class="kx-card"><h2>Perguntas frequentes</h2><div id="info-faq" class="kx-faq"></div></div>
<div class="kx-card"><h2>Avisos</h2><ul class="kx-list" id="info-avisos"></ul></div>
<p class="kx-docs"><a href="/termos" target="_blank" rel="noopener">Termos de Uso</a><a href="/privacidade" target="_blank" rel="noopener">Privacidade</a><a href="/cookies" target="_blank" rel="noopener">Cookies</a><button type="button" class="k-link-button" data-cookie-settings>Preferências de cookies</button></p>
<p class="kx-disclaimer">A Kraken AI oferece ferramentas e conteúdo educacional. O que for criado ou publicado com as ferramentas é de responsabilidade de quem usa. Não garantimos resultados financeiros. © 2026 Kraken AI</p>
</section>

</main>
</div>

<dialog id="player"><div class="player-header"><span id="player-title"></span><button id="close-player" aria-label="Fechar vídeo">✕</button></div><p id="player-status" role="status" hidden></p><div id="player-content"></div><div class="player-footer"><a id="player-open" class="kx-btn kx-btn-quiet" target="_blank" rel="noopener noreferrer" hidden>Abrir no Drive</a><button type="button" id="player-mark" class="kx-btn kx-btn-quiet">Marcar como assistida</button><button type="button" id="player-next" class="kx-btn" hidden>Próxima aula</button></div></dialog>
<dialog id="support" class="kx-sp" aria-labelledby="sp-title"><div class="kx-sp-head"><div><h2 id="sp-title">Suporte · liberar download</h2><p class="kx-muted" id="sp-sub">Envie o comprovante para liberar o app.</p></div><button type="button" class="kx-sp-x" id="sp-close" aria-label="Fechar">×</button></div><div class="kx-sp-body" id="sp-body"><p class="kx-muted">Carregando…</p></div></dialog>
<dialog id="name-dialog" class="kx-dialog"><form method="dialog" id="name-form"><h2>Seu nome na comunidade</h2><p class="kx-muted">É assim que os outros alunos vão te ver. Não use seu e-mail.</p><label for="name-input" class="visually-hidden">Nome</label><input id="name-input" maxlength="32" minlength="2" required autocomplete="nickname"><p class="kx-chat-status" id="name-status" role="status"></p><div class="kx-row"><button type="button" class="kx-btn kx-btn-quiet" value="cancel" id="name-cancel">Cancelar</button><button class="kx-btn" type="submit">Salvar nome</button></div></form></dialog>
<div class="kx-toast" id="toast" role="status" aria-live="polite" hidden></div>
<script>window.KRAKEN_CONTENT = ${contentJson};</script>
<script src="/assets/vendor/hls.min.js"></script>
<script src="/legal-info.js"></script>
<script src="/app.js"></script>

<script src="/consent.js" defer></script>
</body></html>`;
}

const PAGE_HEADERS = { 'X-Robots-Tag': 'noindex, nofollow' };

export default async function handler(req, res) {
  if (isOwner(req)) {
    const { content: source } = await loadContent();
    return html(res, 200, renderMembersHtml({ label: 'Administrador', owner: true, source, name: 'Equipe Kraken', mentoria: true }), { ...PAGE_HEADERS, 'Set-Cookie': mediaCookie('owner') });
  }
  const session = readSession(req);
  if (session?.kind !== 'email' || typeof session.email !== 'string') return redirect(res, '/?e=session');
  try {
    const authorized = await isAuthorized(session.email);
    if (!authorized) return redirect(res, '/?e=not_authorized', { 'Set-Cookie': mediaCookie('', true) });
    // Passe de mídia de 6h: libera vídeos e downloads protegidos pelo middleware.
    const [{ content: source }, name, access, liberado] = await Promise.all([
      loadContent(),
      profileName(session.email).catch(() => session.email.split('@')[0]),
      mentoriaAccess(session.email).catch(() => ({ allowed: false })),
      downloadLiberado(session.email).catch(() => false)
    ]);
    return html(res, 200, renderMembersHtml({ label: session.email, source, name, mentoria: access.allowed, liberado }), { ...PAGE_HEADERS, 'Set-Cookie': mediaCookie(session.email) });
  } catch (err) {
    console.error('[api/members] ' + (err?.code || err?.name || 'error'));
    return redirect(res, '/?e=error');
  }
}
