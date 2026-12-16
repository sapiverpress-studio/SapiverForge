// Read-only aggregate across the direct shop. Stripe and buyer data never leave the worker.
export const STORE = 'shop-sales-rollup-v1';
export const KEY = 'all-time';
const START = String(Date.parse('2026-12-15T00:00:00Z') / 1000);
const SESSION = /^cs_live_[a-zA-Z0-9]{12,160}$/;
const INTENT = /^pi_[a-zA-Z0-9]{8,160}$/;

export async function countShopSales(read, packs) {
  const known = new Set(packs.map(pack => pack.sku));
  const ids = new Set();
  const cursor = new Set();
  const q = new URLSearchParams({status:'complete', limit:'100','created[gte]':START});
  q.append('expand[]','data.payment_intent.latest_charge');
  for (let i=0; i<30; i++) {
    const page = await read('checkout/sessions?' + q);
    if (!Array.isArray(page?.data) || typeof page.has_more !== 'boolean') throw Error('invalid list');
    for (const s of page.data) {
      if (s?.livemode !== true || !SESSION.test(s.id ?? '') || s.status !== 'complete' ||
          s.mode !== 'payment' || s.payment_status !== 'paid' || s.currency !== 'gbp' ||
          !Number.isSafeInteger(s.amount_total) || s.amount_total <= 0 ||
          !known.has(s.metadata?.sku) || s.metadata?.release_mode === 'pilot' || s.payment_link) continue;
      const pi = s.payment_intent, charge = pi?.latest_charge;
      if (!INTENT.test(pi?.id ?? '') || !charge || typeof charge !== 'object') throw Error('missing expanded payment');
      if (pi.livemode !== true || pi.status !== 'succeeded' || pi.currency !== 'gbp' ||
          pi.amount_received !== s.amount_total || charge.payment_intent !== pi.id ||
          charge.livemode !== true || charge.paid !== true || charge.captured !== true ||
          charge.refunded !== false || charge.disputed !== false || charge.amount_refunded !== 0) continue;
      ids.add(pi.id);
    }
    if (!page.has_more) return ids.size;
    const next = page.data.at(-1)?.id;
    if (!SESSION.test(next ?? '') || cursor.has(next)) throw Error('invalid cursor');
    cursor.add(next);
    q.set('starting_after',next);
  }
  throw Error('incomplete pagination');
}

export function publicCount(value, now=Date.now()) {
  if (!Number.isSafeInteger(value?.sold) || value.sold < 0 ||
      !Number.isSafeInteger(value.checked) || value.checked > now ||
      now - value.checked >= 45*60*1000) return null;
  return {sold:value.sold};
}