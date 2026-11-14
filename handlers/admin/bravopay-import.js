import { adminAuthorized } from '../../lib/owner.js';
import { admin } from '../../lib/supabase.js';
import { json, validEmail } from '../../lib/http.js';

const BRAVOPAY_BASE = 'https://bravopay.club/api/v1';
const MAX_PAGES = 200;
const PAGE_LIMIT = 100;
const RATE_PAUSE_MS = 1100;



function allowedProductIds() {
  return (process.env.BRAVOPAY_KRAKEN_PRODUCT_IDS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
}

async function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function fetchPaidPage(apiKey, cursor) {
  const url = new URL(BRAVOPAY_BASE + '/transactions');
  url.searchParams.set('status', 'PAID');
  url.searchParams.set('limit', String(PAGE_LIMIT));
  if (cursor) url.searchParams.set('cursor', cursor);
  const res = await fetch(url.toString(), {
    headers: { 'Authorization': `Bearer ${apiKey}`, 'Accept': 'application/json' }
  });
  if (res.status === 429) {
    const retryAfter = Number(res.headers.get('retry-after') || 2);
    await sleep(Math.max(1000, retryAfter * 1000));
    return fetchPaidPage(apiKey, cursor);
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error('bravopay_fetch_failed:' + (res.status + ':' + body.slice(0, 120)).replace(/\s+/g, ' '));
  }
  return res.json();
}

async function collectAllKrakenPayments(apiKey, kProducts) {
  const allow = new Set(kProducts);
  const summary = {
    pages: 0,
    scanned: 0,
    kraken_matches: [],
    without_valid_email: [],
    bad_email_count: 0
  };
  let cursor = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const data = await fetchPaidPage(apiKey, cursor);
    summary.pages += 1;
    const items = Array.isArray(data?.data) ? data.data : [];
    summary.scanned += items.length;
    for (const tx of items) {
      const productId = tx?.product_id;
      if (!productId || !allow.has(productId)) continue;
      const emailRaw = tx?.customer?.email || tx?.customer_email;
      const email = validEmail(emailRaw);
      if (!email) {
        summary.bad_email_count += 1;
        if (summary.without_valid_email.length < 50) {
          summary.without_valid_email.push({
            tx_id: tx?.id,
            product_id: productId,
            raw_email: emailRaw || null,
            paid_at: tx?.paid_at || null,
            external_reference: tx?.external_reference || null,
            customer_name: tx?.customer?.name || null
          });
        }
        continue;
      }
      summary.kraken_matches.push({
        email,
        tx_id: tx?.id,
        product_id: productId,
        amount_cents: tx?.amount_cents ?? null,
        paid_at: tx?.paid_at || tx?.created_at || null,
        external_reference: tx?.external_reference || null
      });
    }
    if (!data?.has_more || !data?.next_cursor) break;
    cursor = data.next_cursor;
    await sleep(RATE_PAUSE_MS);
  }
  return summary;
}

function dedupeByEmail(matches) {
  const byEmail = new Map();
  for (const m of matches) {
    const prev = byEmail.get(m.email);
    if (!prev) { byEmail.set(m.email, m); continue; }
    const a = Date.parse(m.paid_at || 0) || 0;
    const b = Date.parse(prev.paid_at || 0) || 0;
    if (a > b) byEmail.set(m.email, m);
  }
  return [...byEmail.values()];
}

async function diffWithSupabase(supabase, emails) {
  if (!emails.length) return { active: new Set(), revoked: new Set() };
  const CHUNK = 500;
  const active = new Set();
  const revoked = new Set();
  for (let i = 0; i < emails.length; i += CHUNK) {
    const slice = emails.slice(i, i + CHUNK);
    const { data, error } = await supabase
      .from('authorized_emails')
      .select('email, revoked_at')
      .in('email', slice);
    if (error) throw error;
    for (const row of data || []) {
      if (row.revoked_at) revoked.add(row.email);
      else active.add(row.email);
    }
  }
  return { active, revoked };
}

export default async function handler(req, res) {
  if (!adminAuthorized(req)) return json(res, 401, { error: 'unauthorized' });
  if (req.method !== 'GET' && req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });

  const apiKey = process.env.BRAVOPAY_API_KEY;
  if (!apiKey) {
    return json(res, 503, {
      error: 'api_key_not_configured',
      message: 'Cadastre BRAVOPAY_API_KEY (Production, Sensitive) na Vercel. É diferente de BRAVOPAY_WEBHOOK_SECRET.'
    });
  }

  const kProducts = allowedProductIds();
  if (!kProducts.length) {
    return json(res, 503, {
      error: 'product_filter_not_configured',
      message: 'BRAVOPAY_KRAKEN_PRODUCT_IDS não está configurada ou está vazia.'
    });
  }

  // GET nunca executa; POST sempre executa
  const isExecute = req.method === 'POST';

  let supabase;
  try { supabase = admin(); } catch {
    return json(res, 503, { error: 'storage_not_configured' });
  }

  let summary;
  try {
    summary = await collectAllKrakenPayments(apiKey, kProducts);
  } catch (err) {
    const msg = String(err?.message || '').startsWith('bravopay_fetch_failed:')
      ? err.message
      : 'bravopay_fetch_error';
    console.error('[admin/bravopay-import] ' + msg);
    return json(res, 502, { error: msg });
  }

  const deduped = dedupeByEmail(summary.kraken_matches);
  const emails = deduped.map(m => m.email);
  const diff = await diffWithSupabase(supabase, emails);

  const newEmails = emails.filter(e => !diff.active.has(e) && !diff.revoked.has(e));
  const revokedButPaidAgain = emails.filter(e => diff.revoked.has(e));
  const alreadyActive = emails.filter(e => diff.active.has(e));

  const preview = {
    mode: isExecute ? 'execute' : 'preview',
    product_filter: kProducts,
    pagination: { pages_fetched: summary.pages, scanned_total: summary.scanned },
    counts: {
      kraken_paid_hits: summary.kraken_matches.length,
      unique_buyers: deduped.length,
      already_authorized: alreadyActive.length,
      previously_revoked_will_reactivate: revokedButPaidAgain.length,
      new_to_grant: newEmails.length,
      without_valid_email: summary.bad_email_count
    },
    without_valid_email: summary.without_valid_email,
    sample_new: deduped.filter(m => newEmails.includes(m.email)).slice(0, 10),
    sample_reactivate: deduped.filter(m => revokedButPaidAgain.includes(m.email)).slice(0, 10)
  };

  if (!isExecute) return json(res, 200, preview);

  // === Execução (POST) ===

  // 1) Inserir apenas e-mails realmente novos. ignoreDuplicates:true garante que
  //    linhas existentes NÃO são sobrescritas (origem, datas, observações preservadas).
  const toInsert = deduped
    .filter(m => newEmails.includes(m.email))
    .map(m => ({
      email: m.email,
      source: 'bravopay',
      external_id: m.tx_id,
      granted_by: 'import',
      granted_at: new Date().toISOString(),
      notes: `product_id=${m.product_id};import=retroactive;paid_at=${m.paid_at || ''}`
    }));

  let granted_new = 0;
  let preserved_existing = alreadyActive.length;
  const errors = [];
  const BATCH = 100;
  for (let i = 0; i < toInsert.length; i += BATCH) {
    const slice = toInsert.slice(i, i + BATCH);
    const { data, error } = await supabase
      .from('authorized_emails')
      .upsert(slice, { onConflict: 'email', ignoreDuplicates: true })
      .select('email');
    if (error) {
      errors.push({ batch_from: i, batch_to: i + slice.length, code: error.code || 'unknown' });
      continue;
    }
    granted_new += (data || []).length;
  }

  // 2) Reativar quem foi revogado mas voltou a pagar — só limpa revoked_at,
  //    mantém source/granted_at/notes anteriores
  let reactivated = 0;
  for (const email of revokedButPaidAgain) {
    const { error } = await supabase
      .from('authorized_emails')
      .update({ revoked_at: null })
      .eq('email', email)
      .not('revoked_at', 'is', null);
    if (error) {
      errors.push({ email, code: error.code || 'unknown' });
      continue;
    }
    reactivated += 1;
  }

  return json(res, 200, {
    ...preview,
    executed: {
      granted_new,
      reactivated,
      preserved_existing,
      skipped_without_email: summary.bad_email_count,
      errors
    }
  });
}
