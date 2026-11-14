import { timingSafeEqual, createHash } from 'node:crypto';
import { json, originFromReq } from '../../lib/http.js';
import { runRecovery } from '../../lib/recovery.js';

// Chamado pela Vercel Cron (vercel.json → "crons"). Exige CRON_SECRET.
export default async function handler(req, res) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return json(res, 503, { error: 'cron_not_configured' });
  const given = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const h = v => createHash('sha256').update(v).digest();
  if (!timingSafeEqual(h(given), h(secret))) return json(res, 401, { error: 'unauthorized' });
  try { return json(res, 200, await runRecovery({ origin: originFromReq(req) })); }
  catch (err) { console.error('[cron/recovery] ' + (err?.code || err?.message)); return json(res, 503, { error: 'recovery_failed' }); }
}
