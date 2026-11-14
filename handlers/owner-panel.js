import { html } from '../lib/http.js';
import { isOwner } from '../lib/owner.js';

// Painel dos sócios com o mesmo visual da área de membros.
const icon = path => `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
const NAV = [
  ['geral', 'Visão geral', '<path d="M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z"/>'],
  ['alunos', 'Alunos', '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.9.7 3.1 2.4 3.5 5.2"/>'],
  ['comprovantes', 'Comprovantes', '<path d="M6 3.5h12v17l-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4-2 1.4z"/><path d="M9 8h6M9 11.5h6M9 15h3.5"/>'],
  ['compras', 'Compras', '<path d="M4 5h2l2 11h10l2-8H7.2"/><circle cx="10" cy="20" r="1.3"/><circle cx="17" cy="20" r="1.3"/>'],
  ['mentoria', 'Mentoria', '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"/>'],
  ['ferramentas', 'Ferramentas', '<path d="M14.5 6.5a4 4 0 0 0-5.3 5.3L4 17l3 3 5.2-5.2a4 4 0 0 0 5.3-5.3l-2.6 2.6-2.4-.6-.6-2.4z"/>']
];

const HEAD = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#07050a"><meta name="robots" content="noindex,nofollow"><title>Administração · Kraken AI</title><link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-32.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Unbounded:wght@500;600;700&display=swap">
<link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/site.css"><link rel="stylesheet" href="/members.css"><link rel="stylesheet" href="/owner.css"></head>`;

function loginPage() {
  return `${HEAD}<body class="kx kx-admin"><main class="kp-login">
<div class="kp-login-card"><a class="kx-brand" href="/"><img src="/assets/icon-64.png" alt="" width="34" height="34"><span>Kraken<b>AI</b></span></a>
<h1>Painel dos sócios</h1><p class="kx-muted">Digite o código de 16 dígitos para entrar.</p>
<form id="login"><label class="kp-field"><span>Código dos sócios</span><input name="code" type="password" inputmode="numeric" autocomplete="current-password" maxlength="24" required placeholder="0000 0000 0000 0000"></label>
<button class="kx-btn kx-btn-big" type="submit">Entrar</button></form>
<p id="status" class="kp-status" role="status" aria-live="polite"></p>
<a class="kx-text-link" href="/">← Voltar ao site</a></div>
</main><script src="/owner.js" defer></script></body></html>`;
}

function adminPage() {
  const nav = NAV.map(([id, text, path]) => `<a class="kx-nav-item${id === 'mentoria' ? ' is-mentor' : ''}" href="#${id}" data-tab="${id}">${icon(path)}<span>${text}</span></a>`).join('');
  return `${HEAD}<body class="kx kx-admin">
<a class="kx-skip" href="#conteudo">Pular para o conteúdo</a>
<div class="kx-app">
<aside class="kx-rail" aria-label="Menu do painel">
<a href="#geral" class="kx-brand"><img src="/assets/icon-64.png" alt="" width="34" height="34"><span>Kraken<b>AI</b></span><em class="kp-tag">admin</em></a>
<nav class="kx-nav">${nav}</nav>
<div class="kx-account"><span class="kx-avatar" aria-hidden="true">EK</span><span class="kx-account-text"><strong>Equipe Kraken</strong><small>Painel dos sócios</small></span>
<a class="kx-admin-link" href="/members">Abrir área do aluno ↗</a><a class="kx-admin-link" href="/admin/conteudo">Editar conteúdo ↗</a>
<button type="button" class="kx-logout" id="logout">Sair do admin</button></div>
</aside>
<main class="kx-main kp-main" id="conteudo" tabindex="-1">

<section class="kx-panel" id="tab-geral" aria-labelledby="h-geral">
<div class="kx-head"><div><h1 id="h-geral">Visão geral</h1><p class="kx-lead">Como está a Kraken hoje. Busque um aluno para ver e mudar tudo dele num lugar só.</p></div></div>
<div class="kp-stats" id="stats"><div class="kp-stat"><small>Alunos ativos</small><strong>…</strong></div></div>
<form class="kp-search kp-search-big" data-search><label class="visually-hidden" for="q-geral">Buscar aluno</label><input id="q-geral" type="search" placeholder="Buscar aluno pelo e-mail…" autocomplete="off"><button class="kx-btn" type="submit">Abrir</button></form>
<div class="kx-grid kx-grid-3 kp-shortcuts">
<button class="kx-card kp-shortcut" data-go="alunos" data-new>${icon('<path d="M12 5v14M5 12h14"/>')}<strong>Liberar aluno novo</strong><span class="kx-muted">Libera o acesso e manda o e-mail de boas-vindas.</span></button>
<button class="kx-card kp-shortcut" data-go="compras">${icon('<path d="M4 5h2l2 11h10l2-8H7.2"/>')}<strong>Ver compras</strong><span class="kx-muted">Pedidos da Getfy e do site, com valor e status.</span></button>
<a class="kx-card kp-shortcut" href="/admin/conteudo">${icon('<path d="M4 20h4L19 9l-4-4L4 16z"/>')}<strong>Editar conteúdo</strong><span class="kx-muted">Aulas, downloads, links e comandos prontos.</span></a>
</div>
</section>

<section class="kx-panel" id="tab-alunos" aria-labelledby="h-alunos" hidden>
<div class="kx-head"><div><h1 id="h-alunos">Alunos</h1><p class="kx-lead">Clique em um aluno para liberar ou bloquear, mudar o plano, mandar nova senha e ver as compras.</p></div>
<button class="kx-btn" type="button" id="open-new">+ Liberar aluno</button></div>
<form class="kx-card kp-new" id="new-student" hidden><h2>Liberar aluno novo</h2>
<div class="kp-form-row"><label class="kp-field"><span>E-mail do aluno</span><input name="email" type="email" required autocomplete="off" placeholder="aluno@email.com"></label>
<label class="kp-field"><span>Plano</span><select name="plano"><option value="membro">Membro</option><option value="mentoria">Membro + Mentoria</option></select></label></div>
<label class="kp-field"><span>Observação (opcional)</span><input name="notes" maxlength="500" placeholder="Ex.: comprou pelo Pix direto"></label>
<label class="kp-check"><input type="checkbox" name="enviar" checked> Mandar e-mail de boas-vindas</label>
<div class="kx-row"><button class="kx-btn" type="submit">Liberar acesso</button><button class="kx-btn kx-btn-quiet" type="button" id="close-new">Cancelar</button></div></form>
<form class="kp-search" data-search id="list-search"><label class="visually-hidden" for="q-alunos">Buscar aluno</label><input id="q-alunos" type="search" placeholder="Buscar pelo e-mail…" autocomplete="off"><button class="kx-btn kx-btn-quiet" type="submit">Buscar</button></form>
<div class="kp-filters kx-chips" id="plan-filter"><button class="kx-chip" aria-pressed="true" data-plan="">Todos</button><button class="kx-chip" aria-pressed="false" data-plan="membro">Membro</button><button class="kx-chip" aria-pressed="false" data-plan="mentoria">Mentoria</button><button class="kx-chip" aria-pressed="false" data-plan="sem-acesso">Bloqueados</button></div>
<p class="kx-muted" id="list-count"></p>
<div class="kp-list" id="students"></div>
</section>

<section class="kx-panel" id="tab-comprovantes" aria-labelledby="h-comprovantes" hidden>
<div class="kx-head"><div><h1 id="h-comprovantes">Comprovantes</h1><p class="kx-lead">Alunos que pediram para liberar o download do app. Confira a foto do comprovante, aprove ou recuse e converse com o aluno no próprio chamado.</p></div>
<button class="kx-btn kx-btn-quiet" type="button" id="reload-tickets">Atualizar</button></div>
<div class="kx-chips" id="ticket-filter"><button class="kx-chip" aria-pressed="true" data-status="pendente">Pendentes</button><button class="kx-chip" aria-pressed="false" data-status="aprovado">Aprovados</button><button class="kx-chip" aria-pressed="false" data-status="recusado">Recusados</button><button class="kx-chip" aria-pressed="false" data-status="">Todos</button></div>
<div class="kp-list" id="tickets"></div>
</section>

<section class="kx-panel" id="tab-compras" aria-labelledby="h-compras" hidden>
<div class="kx-head"><div><h1 id="h-compras">Compras</h1><p class="kx-lead">As 200 compras mais recentes da Getfy e do checkout do site. Clique no e-mail para abrir o aluno.</p></div>
<button class="kx-btn kx-btn-quiet" type="button" id="reload-orders">Atualizar</button></div>
<div class="kx-chips" id="order-filter"><button class="kx-chip" aria-pressed="true" data-status="paid">Pagas</button><button class="kx-chip" aria-pressed="false" data-status="pending">Pix gerado</button><button class="kx-chip" aria-pressed="false" data-status="">Todas</button></div>
<div class="kp-table"><table><thead><tr><th>Data</th><th>Aluno</th><th>Valor</th><th>Origem</th><th>Status</th></tr></thead><tbody id="orders"></tbody></table></div>
</section>

<section class="kx-panel" id="tab-mentoria" aria-labelledby="h-mentoria" hidden>
<div class="kx-head"><div><h1 id="h-mentoria">Mentoria</h1><p class="kx-lead">Quem compra o plano de mentoria entra sozinho. Aqui você libera outros alunos ou bloqueia alguém.</p></div>
<a class="kx-btn kx-btn-gold" href="/members#mentoria">Abrir chat da Mentoria</a></div>
<form class="kp-search" id="mentoria-form"><label class="visually-hidden" for="m-email">E-mail</label><input id="m-email" name="email" type="email" required placeholder="E-mail do aluno" autocomplete="off"><button class="kx-btn kx-btn-gold" name="ativa" value="1">Liberar mentoria</button><button class="kx-btn kx-btn-quiet" name="ativa" value="0">Bloquear</button></form>
<div class="kp-table"><table><thead><tr><th>Aluno</th><th>Como entrou</th><th>Status</th></tr></thead><tbody id="mentoria-list"></tbody></table></div>
</section>

<section class="kx-panel" id="tab-ferramentas" aria-labelledby="h-ferramentas" hidden>
<div class="kx-head"><div><h1 id="h-ferramentas">Ferramentas</h1><p class="kx-lead">Tarefas que rodam sozinhas, mas que você pode disparar na hora.</p></div></div>
<div class="kx-grid kx-grid-2">
<article class="kx-card"><h2>Lembrete de Pix não pago</h2><p class="kx-muted">Manda um e-mail único para quem gerou o Pix entre 1 e 48 horas atrás e não pagou. Roda sozinho uma vez por dia.</p><div class="kx-row"><button class="kx-btn kx-btn-quiet" type="button" id="run-recovery">Enviar lembretes agora</button></div><p class="kp-status" id="recovery-result" role="status"></p></article>
<article class="kx-card"><h2>Conferir envios das últimas 24 h</h2><p class="kx-muted">Cruza as compras pagas com os e-mails de acesso e mostra quem pode ter ficado sem receber.</p><div class="kx-row"><button class="kx-btn kx-btn-quiet" type="button" id="audit-delivery">Conferir agora</button></div><p class="kp-status" id="delivery-audit-result" role="status"></p><div class="kx-row" id="delivery-pending"></div></article>
<article class="kx-card"><h2>Conteúdo da área de membros</h2><p class="kx-muted">Aulas, downloads, links, comandos prontos e aviso de aula nova para os alunos.</p><div class="kx-row"><a class="kx-btn kx-btn-quiet" href="/admin/conteudo">Editar conteúdo →</a></div></article>
<article class="kx-card"><h2>Comunidade</h2><p class="kx-muted">Responda e apague mensagens direto no chat. Você aparece como "Equipe Kraken".</p><div class="kx-row"><a class="kx-btn kx-btn-quiet" href="/members#comunidade">Abrir Comunidade →</a></div></article>
</div>
</section>
</main>
</div>

<dialog class="kx-dialog kp-drawer" id="student" aria-labelledby="st-title">
<div class="kp-drawer-head"><div><h2 id="st-title">Aluno</h2><p class="kx-muted" id="st-email"></p></div><button class="kp-x" type="button" data-close aria-label="Fechar">×</button></div>
<div id="st-body" class="kp-drawer-body"><p class="kx-muted">Carregando…</p></div>
</dialog>
<dialog class="kx-dialog kp-drawer" id="ticket" aria-labelledby="tk-title">
<div class="kp-drawer-head"><div><h2 id="tk-title">Chamado</h2><p class="kx-muted" id="tk-sub"></p></div><button class="kp-x" type="button" data-close aria-label="Fechar">×</button></div>
<div id="tk-body" class="kp-drawer-body"><p class="kx-muted">Carregando…</p></div>
</dialog>
<div class="kx-toast" id="toast" role="status" aria-live="polite" hidden></div>
<script src="/owner.js" defer></script></body></html>`;
}

export default function handler(req, res) {
  if (req.method !== 'GET') return html(res, 405, 'Método não permitido');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  return html(res, 200, isOwner(req) ? adminPage() : loginPage());
}
