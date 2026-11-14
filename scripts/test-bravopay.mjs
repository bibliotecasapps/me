// Test harness for the BravoPay webhook endpoint.
// Usage:
//   node scripts/test-bravopay.mjs <BASE_URL> <SHARED_SECRET>
// Example:
//   node scripts/test-bravopay.mjs https://kraken-membros.vercel.app whsec_test_abc123xyz_will_be_replaced

import crypto from 'node:crypto';

const [,, BASE, SECRET] = process.argv;
if (!BASE || !SECRET) {
  console.error('usage: node scripts/test-bravopay.mjs <BASE_URL> <SHARED_SECRET>');
  process.exit(1);
}

const URL_ENDPOINT = BASE.replace(/\/$/, '') + '/api/webhooks/bravopay';

function hmac(ts, body, secret) {
  return crypto.createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex');
}

async function send({ name, body, header, overrideHeaderValue }) {
  const raw = typeof body === 'string' ? body : JSON.stringify(body);
  let sig;
  if (overrideHeaderValue !== undefined) {
    sig = overrideHeaderValue;
  } else if (header) {
    sig = header;
  } else {
    const t = Math.floor(Date.now() / 1000);
    sig = `t=${t},v1=${hmac(t, raw, SECRET)}`;
  }
  const res = await fetch(URL_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'BravoPay-Signature': sig
    },
    body: raw
  });
  const text = await res.text();
  console.log(`[${name}] HTTP ${res.status} ${text}`);
  return { status: res.status, text };
}

function evt(id, type, data) {
  return { id, type, created: Math.floor(Date.now() / 1000), data };
}

const txId = 'tx_test_' + Date.now();
const sampleEmail = 'teste.cliente@example.com';
const KRAKEN_PROD = 'prd_kraken_test_01';

(async () => {
  console.log('\n=== BravoPay webhook test suite ===');
  console.log('endpoint:', URL_ENDPOINT, '\n');

  // 1. Missing signature header
  await send({
    name: '1-no-signature',
    body: evt('evt_t1', 'transaction.paid', { id: txId, product_id: KRAKEN_PROD, customer: { email: sampleEmail }, amount_cents: 1990 }),
    overrideHeaderValue: ''
  });

  // 2. Malformed signature header
  await send({
    name: '2-malformed-sig',
    body: evt('evt_t2', 'transaction.paid', { id: txId, product_id: KRAKEN_PROD, customer: { email: sampleEmail }, amount_cents: 1990 }),
    overrideHeaderValue: 'this_is_not_a_valid_header'
  });

  // 3. Valid HMAC but outside timestamp window (10 min ago)
  const oldTs = Math.floor(Date.now() / 1000) - 10 * 60;
  const oldBody = JSON.stringify(evt('evt_t3', 'transaction.paid', { id: txId, product_id: KRAKEN_PROD, customer: { email: sampleEmail }, amount_cents: 1990 }));
  await send({
    name: '3-old-timestamp',
    body: oldBody,
    overrideHeaderValue: `t=${oldTs},v1=${hmac(oldTs, oldBody, SECRET)}`
  });

  // 4. Wrong secret (signature mismatch)
  const wrongTs = Math.floor(Date.now() / 1000);
  const wrongBody = JSON.stringify(evt('evt_t4', 'transaction.paid', { id: txId, product_id: KRAKEN_PROD, customer: { email: sampleEmail }, amount_cents: 1990 }));
  await send({
    name: '4-wrong-secret',
    body: wrongBody,
    overrideHeaderValue: `t=${wrongTs},v1=${hmac(wrongTs, wrongBody, 'whsec_wrong_secret')}`
  });

  // 5. Valid signature, not a Kraken product (should be ignored but recorded)
  await send({
    name: '5-non-kraken-product',
    body: evt('evt_t5_' + Date.now(), 'transaction.paid', { id: 'tx_other_' + Date.now(), product_id: 'prd_other_product', customer: { email: sampleEmail }, amount_cents: 4990 })
  });

  // 6. Valid signature, Kraken product, grant
  const grantId = 'evt_grant_' + Date.now();
  await send({
    name: '6-grant-kraken',
    body: evt(grantId, 'transaction.paid', { id: txId, product_id: KRAKEN_PROD, customer: { email: sampleEmail }, amount_cents: 1990, status: 'PAID' })
  });

  // 7. Replay the same grant (should be duplicate)
  await send({
    name: '7-dedup-replay',
    body: evt(grantId, 'transaction.paid', { id: txId, product_id: KRAKEN_PROD, customer: { email: sampleEmail }, amount_cents: 1990, status: 'PAID' })
  });

  // 8. Chargeback for same email (should revoke)
  const cbId = 'evt_cb_' + Date.now();
  await send({
    name: '8-chargeback',
    body: evt(cbId, 'transaction.chargeback', { id: txId, product_id: KRAKEN_PROD, customer: { email: sampleEmail }, amount_cents: 1990, status: 'CHARGEBACK' })
  });

  // 9. Refund for an unrelated email (no grant exists; should be 200 action=revoked but no-op)
  const refId = 'evt_ref_' + Date.now();
  await send({
    name: '9-refund-unknown',
    body: evt(refId, 'transaction.refunded', { id: 'tx_unknown', product_id: KRAKEN_PROD, customer: { email: 'nobody@example.com' }, amount_cents: 1990, status: 'REFUNDED' })
  });

  // 10. GET (method not allowed)
  const getRes = await fetch(URL_ENDPOINT, { method: 'GET' });
  console.log('[10-get-not-allowed] HTTP', getRes.status, await getRes.text());

  console.log('\n=== done ===');
})().catch(e => { console.error(e); process.exit(1); });
