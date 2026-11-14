// Editor do conteúdo da área de membros (/admin/conteudo).
(() => {
  const $ = s => document.querySelector(s);
  const editor = $('#editor'), statusEl = $('#status'), dirtyEl = $('#dirty'), saveBtn = $('#save');
  let content = null, tab = 'aulas', dirty = false;
  const openKeys = new Set(); // cartões abertos continuam abertos depois de salvar

  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid);
    return n;
  }
  const slug = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  const notify = (text, tone = '') => { statusEl.textContent = text; statusEl.dataset.tone = tone; };
  function markDirty() { dirty = true; dirtyEl.textContent = 'Alterações não salvas'; dirtyEl.dataset.tone = 'warn'; saveBtn.disabled = false; }
  window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  async function api(method, body) {
    const r = await fetch('/api/admin/content', { method, headers: { 'Content-Type': 'application/json', 'X-Kraken-Admin': '1' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.message || 'Não foi possível concluir');
    return data;
  }

  // ---------- campos ----------
  const STATUS = [['disponivel', 'Disponível'], ['em-breve', 'Em breve']];
  const TIPO = [['normal', 'Normal (link de download)'], ['protegido', 'Kraken App (senha do app)']];
  const ABAS = [['', '—'], ['inicio', 'Início'], ['aulas', 'Aulas'], ['executores', 'Executores'], ['links', 'Links'], ['informacoes', 'Informações']];
  const F = {
    id: { key: 'id', label: 'ID (sem espaço)', help: 'Gerado do título. Ex.: aula-03', small: true },
    titulo: { key: 'titulo', label: 'Título', required: true, wide: true },
    descricao: { key: 'descricao', label: 'Descrição', type: 'textarea', wide: true }
  };
  const SCHEMA = {
    aulas: {
      title: 'Trilhas e aulas', intro: 'Cada trilha agrupa aulas. Aula sem link de vídeo fica como rascunho (só os sócios veem).',
      label: 'Trilha', fields: [F.titulo, F.id, { key: 'instrutor', label: 'Instrutor (opcional)' }, F.descricao],
      child: { key: 'itens', label: 'Aula', fields: [F.titulo, F.id, { key: 'numero', label: 'Nº', small: true }, { key: 'duracao', label: 'Duração', placeholder: '12:34', small: true },
        { key: 'src', label: 'Vídeo (.m3u8, .mp4 ou https://)', placeholder: 'assets/videos/aula-03/index.m3u8', wide: true }, { key: 'poster', label: 'Capa (opcional)', placeholder: 'assets/videos/aula-03/poster.jpg', wide: true },
        { key: 'descricao', label: 'Descrição', wide: true }, { key: 'novo', label: 'Marcar como NOVA', type: 'check' }], lessonActions: true }
    },
    executores: {
      title: 'Executores', intro: 'Programas para rodar a Kraken. "Em breve" aparece sem botão de download.',
      label: 'Executor', fields: [F.titulo, F.id, { key: 'tipo', label: 'Tipo', type: 'select', options: TIPO }, { key: 'status', label: 'Status', type: 'select', options: STATUS },
        { key: 'sistema', label: 'Sistema', placeholder: 'Windows · 64 bits' }, { key: 'fonte', label: 'Onde está hospedado', placeholder: 'MediaFire', small: true },
        { key: 'url', label: 'Link de download (https://)', wide: true }, F.descricao]
    },
    links: {
      title: 'Grupos de links', intro: 'Todos os links da aba Links. O grupo "Executores" é montado sozinho a partir da aba Executores.',
      label: 'Grupo', fields: [F.titulo, F.id, { key: 'descricao', label: 'Descrição', wide: true }],
      child: { key: 'itens', label: 'Link', fields: [F.titulo, { key: 'fonte', label: 'Fonte', placeholder: 'Google Drive', small: true }, { key: 'url', label: 'Link (https:// ou /assets/downloads/…)', wide: true },
        { key: 'descricao', label: 'Descrição', wide: true }, { key: 'download', label: 'É download direto', type: 'check' }, { key: 'novo', label: 'Marcar como NOVO', type: 'check' }] }
    }
  };

  function field(obj, f, onTitle) {
    const id = 'f' + Math.random().toString(36).slice(2);
    const value = obj[f.key];
    let input;
    if (f.type === 'textarea') input = el('textarea', { id, rows: 3 }), input.value = value || '';
    else if (f.type === 'select') { input = el('select', { id }, ...(typeof f.options === 'function' ? f.options() : f.options).map(([v, t]) => el('option', { value: v, text: t }))); input.value = value || f.options[0]?.[0] || ''; }
    else if (f.type === 'check') { input = el('input', { id, type: 'checkbox' }); input.checked = !!value; }
    else { input = el('input', { id, type: 'text', placeholder: f.placeholder || '' }); input.value = value || ''; }
    input.addEventListener(f.type === 'check' || f.type === 'select' ? 'change' : 'input', () => {
      obj[f.key] = f.type === 'check' ? input.checked : input.value;
      if (f.key === 'titulo' && onTitle) onTitle(input.value);
      markDirty();
    });
    const label = el('label', { for: id, class: 'oc-field' + (f.wide ? ' wide' : '') + (f.small ? ' small' : '') + (f.type === 'check' ? ' check' : '') });
    if (f.type === 'check') label.append(input, el('span', { text: f.label }));
    else label.append(el('span', { text: f.label + (f.required ? ' *' : '') }), input, ...(f.help ? [el('small', { text: f.help })] : []));
    return label;
  }

  function card(list, index, schema, rerender, depth = 0, parentKey = tab) {
    const obj = list[index];
    const key = parentKey + '/' + index;
    if (obj._open) openKeys.add(key);
    const title = el('strong', { text: obj.titulo || obj.p || obj.texto || `${schema.label} sem título` });
    let idInput;
    const onTitle = value => {
      title.textContent = value || `${schema.label} sem título`;
      if (idInput && (!obj.id || obj._autoId)) { obj.id = slug(value); obj._autoId = true; idInput.value = obj.id; }
    };
    const move = d => { const j = index + d; if (j < 0 || j >= list.length) return; [list[index], list[j]] = [list[j], list[index]]; markDirty(); rerender(); };
    const head = el('summary', { class: 'oc-card-head' }, el('span', { class: 'oc-grip', text: String(index + 1).padStart(2, '0') }), title,
      obj.novo ? el('em', { class: 'oc-pill', text: 'novo' }) : null,
      obj.status === 'em-breve' ? el('em', { class: 'oc-pill muted', text: 'em breve' }) : null,
      schema === SCHEMA.aulas.child && !obj.src ? el('em', { class: 'oc-pill muted', text: 'rascunho' }) : null,
      el('span', { class: 'oc-actions' },
        el('button', { type: 'button', class: 'icon', title: 'Subir', 'aria-label': 'Subir', onclick: e => { e.preventDefault(); move(-1); }, text: '↑' }),
        el('button', { type: 'button', class: 'icon', title: 'Descer', 'aria-label': 'Descer', onclick: e => { e.preventDefault(); move(1); }, text: '↓' }),
        el('button', { type: 'button', class: 'icon danger', title: 'Remover', 'aria-label': 'Remover', onclick: e => {
          e.preventDefault(); if (!confirm(`Remover "${obj.titulo || obj.p || obj.texto || schema.label}"?`)) return; list.splice(index, 1); markDirty(); rerender();
        }, text: '✕' })));
    const body = el('div', { class: 'oc-fields' }, schema.fields.map(f => {
      const node = field(obj, f, onTitle);
      if (f.key === 'id') idInput = node.querySelector('input');
      return node;
    }));
    const details = el('details', { class: 'oc-card depth-' + depth, open: openKeys.has(key) || null }, head, body);
    details.addEventListener('toggle', () => details.open ? openKeys.add(key) : openKeys.delete(key));
    if (schema.lessonActions) {
      const out = el('p', { class: 'oc-note', text: obj.avisadoEm ? `Alunos avisados em ${new Date(obj.avisadoEm).toLocaleString('pt-BR')}` : '' });
      body.append(el('div', { class: 'oc-lesson-actions wide' }, el('button', { type: 'button', class: 'secondary', onclick: () => notifyLesson(obj, out), text: '✉ Avisar alunos sobre esta aula' }), out));
    }
    if (schema.child) {
      const childList = obj[schema.child.key] ||= [];
      const box = el('div', { class: 'oc-children wide' });
      const renderChildren = () => box.replaceChildren(
        el('div', { class: 'oc-children-head' }, el('h3', { text: `${schema.child.label}s (${childList.length})` })),
        ...childList.map((_, i) => card(childList, i, schema.child, renderChildren, depth + 1, key)),
        el('button', { type: 'button', class: 'secondary add', onclick: () => { childList.push({ _open: true, _autoId: true }); markDirty(); renderChildren(); }, text: `+ Adicionar ${schema.child.label.toLowerCase()}` }));
      renderChildren(); body.append(box);
    }
    delete obj._open;
    return details;
  }

  function listSection(title, intro, list, schema) {
    const wrap = el('section', { class: 'oc-section' });
    const render = () => wrap.replaceChildren(el('div', { class: 'oc-section-head' }, el('h2', { text: title }), intro ? el('p', { text: intro }) : null),
      ...list.map((_, i) => card(list, i, schema, render, 0, tab + ':' + title)),
      el('button', { type: 'button', class: 'add', onclick: () => { list.push({ _open: true, _autoId: true, ...(schema.defaults || {}) }); markDirty(); render(); }, text: `+ Adicionar ${schema.label.toLowerCase()}` }));
    render(); return wrap;
  }

  function render() {
    document.querySelectorAll('.oc-tabs [role=tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    if (!content) return;
    if (tab === 'info') {
      const lessons = () => [['', '—'], ...content.aulas.flatMap(t => (t.itens || []).map(a => [a.id, `${t.titulo} · ${a.titulo}`]))];
      editor.replaceChildren(
        listSection('Primeiros passos', 'Checklist da aba Início. Se ligar a uma aula, o passo se marca sozinho quando o aluno assiste.', content.info.passos,
          { label: 'Passo', fields: [F.titulo, { key: 'aba', label: 'Botão "Ir" leva para', type: 'select', options: ABAS }, { key: 'aulaId', label: 'Concluir ao assistir a aula', type: 'select', options: lessons, wide: true }, F.descricao] }),
        listSection('Avisos importantes', '', content.info.avisos, { label: 'Aviso', fields: [{ key: 'texto', label: 'Texto do aviso', type: 'textarea', wide: true, required: true }] }),
        listSection('Perguntas frequentes', '', content.info.perguntas, { label: 'Pergunta', fields: [{ key: 'p', label: 'Pergunta', wide: true, required: true }, { key: 'r', label: 'Resposta', type: 'textarea', wide: true, required: true }] }));
      return;
    }
    const s = SCHEMA[tab];
    editor.replaceChildren(listSection(s.title, s.intro, content[tab], s));
  }

  // ---------- carregar, salvar, avisar ----------
  const toEditor = c => ({ ...c, info: { ...c.info, avisos: (c.info.avisos || []).map(t => ({ texto: t })) } });
  const clean = v => JSON.parse(JSON.stringify(v, (k, val) => (k.startsWith('_') ? undefined : val)));
  const fromEditor = c => clean({ ...c, info: { ...c.info, avisos: c.info.avisos.map(a => a.texto || '') } });
  function showSource(d) {
    $('#source').textContent = d.source === 'painel'
      ? `Conteúdo salvo pelo painel${d.updated_at ? ' em ' + new Date(d.updated_at).toLocaleString('pt-BR') : ''}.`
      : 'Usando o conteúdo padrão (lib/member-content.js). Ao salvar, o painel passa a valer.';
  }
  async function load() {
    try { const d = await api('POST', { action: 'load' }); content = toEditor(d.content); showSource(d); render(); }
    catch (e) { notify(e.message, 'warn'); $('#source').textContent = ''; }
  }
  saveBtn.addEventListener('click', async () => {
    saveBtn.disabled = true; notify('Salvando…');
    try {
      const d = await api('PUT', { content: fromEditor(content) });
      content = toEditor(d.content); dirty = false; dirtyEl.textContent = 'Tudo salvo'; dirtyEl.dataset.tone = 'ok';
      showSource(d); render(); notify(d.message, 'ok');
    } catch (e) { notify(e.message, 'warn'); saveBtn.disabled = false; }
  });
  $('#reset').addEventListener('click', async () => {
    if (!confirm('Voltar todo o conteúdo para o padrão do arquivo? As edições feitas no painel serão apagadas.')) return;
    try { const d = await api('POST', { action: 'reset' }); content = toEditor(d.content); dirty = false; dirtyEl.textContent = 'Tudo salvo'; saveBtn.disabled = true; showSource(d); render(); notify(d.message, 'ok'); }
    catch (e) { notify(e.message, 'warn'); }
  });
  async function notifyLesson(lesson, out) {
    if (dirty) { out.textContent = 'Salve as alterações antes de avisar os alunos.'; return; }
    if (!lesson.src) { out.textContent = 'Coloque o link do vídeo e salve antes de avisar.'; return; }
    try {
      const preview = await (await fetch('/api/admin/notify-lesson', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Kraken-Admin': '1' }, body: JSON.stringify({ lessonId: lesson.id, action: 'preview' }) })).json();
      if (preview.error) throw new Error(preview.message || 'Não foi possível preparar o aviso');
      const again = lesson.avisadoEm ? `\n\nAtenção: os alunos já foram avisados sobre esta aula em ${new Date(lesson.avisadoEm).toLocaleString('pt-BR')}.` : '';
      if (!confirm(`Enviar e-mail sobre "${lesson.titulo}" para ${preview.recipients} aluno(s) ativo(s)?${again}`)) return;
      out.textContent = 'Enviando…';
      const r = await fetch('/api/admin/notify-lesson', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Kraken-Admin': '1' }, body: JSON.stringify({ lessonId: lesson.id, confirm: true }) });
      const d = await r.json();
      out.textContent = d.message || (r.ok ? 'Enviado' : 'Falhou');
      if (r.ok) lesson.avisadoEm = new Date().toISOString();
    } catch (e) { out.textContent = e.message; }
  }

  document.querySelectorAll('.oc-tabs [role=tab]').forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; render(); }));
  load();
})();
