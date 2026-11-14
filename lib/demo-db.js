// Banco de dados de DEMONSTRAÇÃO (em memória). Usado só pelo servidor local
// quando o iniciar.bat roda o "modo demonstração". Nunca é usado na Vercel.
// Imita a parte do cliente do Supabase que o projeto usa.

const tables = { authorized_emails: [], magic_tokens: [], access_attempts: [], payment_events: [], member_content: [], checkout_attempts: [], email_optout: [], chat_messages: [], member_profiles: [], mentoria_access: [] };
let seq = 1;

const now = () => new Date().toISOString();
const DEFAULTS = {
  access_attempts: () => ({ attempted_at: now() }),
  magic_tokens: () => ({ created_at: now(), used_at: null, send_status: null }),
  payment_events: () => ({ received_at: now() }),
  authorized_emails: () => ({ granted_at: now(), revoked_at: null }),
  chat_messages: () => ({ created_at: now(), deleted_at: null, staff: false }),
  mentoria_access: () => ({ granted_at: now(), revoked_at: null })
};
const KEYS = { authorized_emails: ['email'], magic_tokens: ['token_hash'], payment_events: ['provider', 'event_id'], member_content: ['id'], checkout_attempts: ['tx_id'], email_optout: ['email'], member_profiles: ['email'], mentoria_access: ['email'] };

function contains(obj, pattern) {
  if (pattern === null || typeof pattern !== 'object') return obj === pattern;
  if (!obj || typeof obj !== 'object') return false;
  return Object.entries(pattern).every(([k, v]) => contains(obj[k], v));
}
const likeToRegex = p => new RegExp('^' + p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*') + '$');

function query(table) {
  const rows = tables[table] ||= [];
  const state = { op: 'select', filters: [], payload: null, opts: {}, head: false, count: false, single: false, maybe: false, order: null, limit: null, returning: false };
  const api = {
    select(_cols, opts = {}) { if (state.op !== 'select') state.returning = true; state.count = opts.count === 'exact'; state.head = !!opts.head; return api; },
    insert(v) { state.op = 'insert'; state.payload = v; return api; },
    upsert(v, opts = {}) { state.op = 'upsert'; state.payload = v; state.opts = opts; return api; },
    update(v) { state.op = 'update'; state.payload = v; return api; },
    delete() { state.op = 'delete'; return api; },
    eq(k, v) { state.filters.push(r => r[k] === v); return api; },
    is(k, v) { state.filters.push(r => (r[k] ?? null) === v); return api; },
    gt(k, v) { state.filters.push(r => r[k] != null && r[k] > v); return api; },
    gte(k, v) { state.filters.push(r => r[k] != null && r[k] >= v); return api; },
    lte(k, v) { state.filters.push(r => r[k] != null && r[k] <= v); return api; },
    like(k, v) { const re = likeToRegex(v); state.filters.push(r => re.test(String(r[k] ?? ''))); return api; },
    ilike(k, v) { const re = new RegExp(likeToRegex(v).source, 'i'); state.filters.push(r => re.test(String(r[k] ?? ''))); return api; },
    in(k, list) { state.filters.push(r => list.includes(r[k])); return api; },
    not(k, op, v) { if (op === 'is') state.filters.push(r => (r[k] ?? null) !== v); return api; },
    contains(k, v) { state.filters.push(r => contains(r[k], v)); return api; },
    order(k, { ascending = true } = {}) { state.order = { k, ascending }; return api; },
    limit(n) { state.limit = n; return api; },
    single() { state.single = true; return api; },
    maybeSingle() { state.maybe = true; return api; },
    then(resolve, reject) { return Promise.resolve().then(run).then(resolve, reject); }
  };
  const match = r => state.filters.every(f => f(r));
  function finish(list) {
    let data = list.map(r => ({ ...r }));
    if (state.order) data.sort((a, b) => (a[state.order.k] > b[state.order.k] ? 1 : -1) * (state.order.ascending ? 1 : -1));
    if (state.limit != null) data = data.slice(0, state.limit);
    if (state.single || state.maybe) {
      if (state.single && data.length !== 1) return { data: null, error: { code: 'PGRST116' } };
      return { data: data[0] || null, error: null };
    }
    return { data: state.head ? null : data, error: null, count: state.count ? list.length : null };
  }
  function run() {
    if (state.op === 'select') return finish(rows.filter(match));
    if (state.op === 'insert' || state.op === 'upsert') {
      const items = (Array.isArray(state.payload) ? state.payload : [state.payload]).map(v => ({ id: seq++, ...DEFAULTS[table]?.(), ...v }));
      const keys = KEYS[table] || [];
      const out = [];
      for (const item of items) {
        const existing = keys.length ? rows.find(r => keys.every(k => r[k] === item[k])) : null;
        if (existing && state.op === 'insert') return { data: null, error: { code: '23505' } };
        if (existing) { if (!state.opts.ignoreDuplicates) { Object.assign(existing, { ...item, id: existing.id }); out.push(existing); } }
        else { rows.push(item); out.push(item); }
      }
      return state.returning ? finish(out) : { data: null, error: null };
    }
    if (state.op === 'update') {
      const hit = rows.filter(match); hit.forEach(r => Object.assign(r, state.payload));
      return state.returning ? finish(hit) : { data: null, error: null };
    }
    if (state.op === 'delete') { for (const r of rows.filter(match)) rows.splice(rows.indexOf(r), 1); return { data: null, error: null }; }
    return { data: null, error: null };
  }
  return api;
}

// Contas com senha (só no modo demonstração; senhas ficam em memória e somem ao fechar).
const users = new Map([['aluno@demo.com', 'demo12345'], ['mentoria@demo.com', 'demo12345']]);
const auth = {
  admin: {
    async createUser({ email, password }) {
      if (users.has(email)) return { data: null, error: { code: 'email_exists', message: 'already been registered' } };
      users.set(email, password); return { data: { user: { email } }, error: null };
    },
    async updateUserById() { return { data: null, error: null }; },
    async listUsers({ page = 1, perPage = 50 } = {}) {
      const all = [...users.keys()].map((email, i) => ({ id: 'demo-' + i, email, created_at: now(), last_sign_in_at: null }));
      return { data: { users: all.slice((page - 1) * perPage, page * perPage) }, error: null };
    }
  },
  async signInWithPassword({ email, password }) {
    return users.get(email) === password ? { data: { user: { email } }, error: null } : { data: null, error: { status: 400, message: 'Invalid login credentials' } };
  }
};

export const demoDb = { from: query, auth, _tables: tables };

// Aluno de demonstração já liberado (para entrar sem comprar)
tables.authorized_emails.push({ id: seq++, email: 'aluno@demo.com', source: 'demo', granted_by: 'demo', granted_at: now(), revoked_at: null });


// Aluno com mentoria (comprou o plano de R$ 250+) e mensagens de exemplo.
// Chamado só pelo servidor local (iniciar.bat → modo demonstração).
export function seedCommunityDemo() {
  if (tables.chat_messages.length) return;  tables.authorized_emails.push({ id: seq++, email: 'mentoria@demo.com', source: 'demo', granted_by: 'demo', granted_at: now(), revoked_at: null });
  tables.checkout_attempts.push({ id: seq++, tx_id: 'demo_tx_mentoria', email: 'mentoria@demo.com', name: 'Mentoria Demo', amount_cents: 30000, items: 'desktop', status: 'paid', created_at: now(), paid_at: now() });
  tables.member_profiles.push({ id: seq++, email: 'mentoria@demo.com', display_name: 'Carla', updated_at: now() });
  const ago = min => new Date(Date.now() - min * 60000).toISOString();
  for (const [room, email, name, body, staff, min] of [
    ['geral', 'equipe', 'Equipe Kraken', 'Bem-vindos à comunidade! Aqui vocês tiram dúvidas e trocam ideias entre alunos. Apresente-se: seu nome, de onde é e o que quer criar com a Kraken.', true, 180],
    ['geral', 'joao@demo.com', 'João', 'Fala, pessoal! Sou de BH, quero montar um site pra minha loja de roupas.', false, 120],
    ['geral', 'mentoria@demo.com', 'Carla', 'Oi João! Comecei pela aula "Kraken na prática", ajuda muito no primeiro site.', false, 95],
    ['mentoria', 'equipe', 'Equipe Kraken', 'Sala da mentoria aberta. Mande aqui o link do seu projeto e a sua maior trava desta semana.', true, 60],
    ['mentoria', 'mentoria@demo.com', 'Carla', 'Meu checkout está pronto, mas não sei como ligar o domínio. Alguém pode ver comigo?', false, 30]
  ]) tables.chat_messages.push({ id: seq++, room, email, display_name: name, body, staff, created_at: ago(min), deleted_at: null });
}
