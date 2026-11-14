import { sign, verify } from './session.js';

const COOKIE = 'kraken_network_offer';
export function readBonus(req, now = Date.now()) {
  const raw = String(req.headers?.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(COOKIE + '='));
  let offer = null;
  try { offer = raw ? verify(raw.slice(COOKIE.length + 1)) : null; } catch { /* no usable offer */ }
  if (offer?.kind === 'network_offer' && Number.isFinite(offer.ends) && Number.isFinite(offer.reserved)) {
    // Extend the original two-minute window once; refreshing never restarts it.
    return offer.version === 2 ? offer : { ...offer, version: 2, ends: offer.ends + 180000 };
  }
  return { kind: 'network_offer', version: 2, ends: now + 300000, reserved: 0, iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + 86400 };
}
export function bonusCookie(offer) {
  return `${COOKIE}=${sign(offer)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=86400`;
}
export function bonusState(offer, now = Date.now()) {
  return offer.reserved > now ? 'reserved' : offer.ends > now ? 'active' : 'expired';
}
export function reserveBonus(offer, now = Date.now()) {
  const state = bonusState(offer, now);
  if (state === 'expired') return null;
  if (state === 'reserved') return offer;
  return { ...offer, reserved: now + 30 * 60_000 };
}
export function bonusView(offer, now = Date.now()) {
  return { state: bonusState(offer, now), ends_at: new Date(offer.ends).toISOString(), reserved_until: offer.reserved ? new Date(offer.reserved).toISOString() : null, server_time: new Date(now).toISOString() };
}
