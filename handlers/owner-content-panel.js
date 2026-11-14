import { html, redirect } from '../lib/http.js';
import { isOwner } from '../lib/owner.js';

// Página /admin/conteudo — editor visual do conteúdo da área de membros (só sócios).
export default function handler(req, res) {
  if (req.method !== 'GET') return html(res, 405, 'Método não permitido');
  if (!isOwner(req)) return redirect(res, '/admin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https: data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  return html(res, 200, `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Conteúdo da área de membros · Kraken AI</title><link rel="stylesheet" href="/owner.css"><link rel="stylesheet" href="/owner-content.css"></head><body class="oc">
<header class="oc-top"><div><span class="oc-brand">KRAKEN AI / ADMIN</span><h1>Conteúdo da área de membros</h1></div><nav><a href="/admin">← Painel</a><a href="/members" target="_blank" rel="noopener">Ver como aluno ↗</a></nav></header>
<p class="oc-source" id="source">Carregando…</p>
<nav class="oc-tabs" role="tablist" aria-label="Seções">
<button role="tab" data-tab="aulas" aria-selected="true">Aulas</button><button role="tab" data-tab="executores" aria-selected="false">Executores</button><button role="tab" data-tab="links" aria-selected="false">Links</button><button role="tab" data-tab="info" aria-selected="false">Informações</button>
</nav>
<main id="editor" class="oc-editor"></main>
<div class="oc-bar" id="bar"><span id="dirty">Nenhuma alteração</span><p id="status" role="status" aria-live="polite"></p><button type="button" id="reset" class="secondary">Restaurar padrão</button><button type="button" id="save" disabled>Salvar alterações</button></div>
<script src="/owner-content.js" defer></script></body></html>`);
}
