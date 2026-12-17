import { createHash } from 'node:crypto';

export const BAG = Object.freeze({
  sku: 'hen-bea-library-bag-natural-v1', supplierProduct: 'cmxrdn1ze000008l0is1wz9u8',
  supplierSku: 'W101SNATU', service: 'Royal Mail 48', pence: 1999,
});
const BASE = 'https://developer.allthe.com/api/v1/';
const SAFE_ID = /^cs_live_[A-Za-z0-9]{12,160}$/;
const field = (value, max) => typeof value === 'string' && value.trim().length <= max &&
  !/[\x00-\x1f\x7f]/.test(value) ? value.trim() : '';
const asPence = n => Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;

export function bagAddress(info) {
  const a = info?.address;
  const name = field(info?.name, 100), line1 = field(a?.line1, 100), city = field(a?.city, 80);
  const postcode = field(a?.postal_code, 9).toUpperCase().replace(/ +/g, ' ');
  // Exclude territories and the main remote/island prefixes from the first mainland-only release.
  if (a?.country !== 'GB' || !name || !line1 || !city ||
      !/^(?:GIR|[A-Z]{1,2}\d[A-Z\d]?) ?\d[A-Z]{2}$/.test(postcode) ||
      /^(?:BF|BT|GY|HS|IM|IV|JE|KW|ZE|TR21|TR22|TR23|TR24|TR25|PA[2-8]\d|PH[1-4]\d|PO3[0-9]|KA2[78])/.test(postcode.replace(/ /g, ''))) return null;
  const line2 = field(a.line2, 100);
  if (a.line2 && !line2) return null;
  return {contact_name: name, line1, ...(line2 ? {line2} : {}), city, postcode, country_code: 'GB'};
}

export function bagEstimateRequest(address) {
  return {type: 'bulk', shipping_service: BAG.service, shipping_address: address,
    items: [{product_id: BAG.supplierProduct, variant_sku: BAG.supplierSku, quantity: 1,
      print_jobs: [{area: 'Front', method: 'DTF'}]}]};
}

// Only pass a fresh session retrieved by the server after verifying the Stripe webhook.
// Neither product choice nor price is taken from the browser.
export function paidBagRequest(session, approvedPriceId) {
  if (!/^price_[a-zA-Z0-9]+$/.test(approvedPriceId ?? '') ||
      !SAFE_ID.test(session?.id ?? '') || session.livemode !== true ||
      session.mode !== 'payment' || session.status !== 'complete' || session.payment_status !== 'paid' ||
      session.amount_total !== BAG.pence || session.currency !== 'gbp' || session.metadata?.sku !== BAG.sku) return null;
  const rows = session.line_items?.data;
  if (session.line_items?.has_more !== false || rows?.length !== 1 || rows[0].quantity !== 1 ||
      rows[0].price?.id !== approvedPriceId || rows[0].amount_total !== BAG.pence) return null;
  const address = bagAddress(session.collected_information?.shipping_details ?? session.shipping_details);
  if (!address) return null;
  const reference = 'henbea-bag-' + createHash('sha256').update(session.id).digest('hex');
  return {...bagEstimateRequest(address), external_reference: reference};
}

export function alltheBagClient({ token, fetcher = fetch, liveOrders = false, costCapPence }) {
  if (!/^pat_live_[A-Za-z0-9_-]+$/.test(token ?? '')) throw new Error('Missing allthe credential');
  const call = async (path, body) => {
    const res = await fetcher(BASE + path, {
      method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(6500),
      headers: {Authorization: 'Bearer ' + token, Accept: 'application/json',
        ...(body ? {'Content-Type': 'application/json'} : {})},
      ...(body ? {body: JSON.stringify(body)} : {}),
    });
    return {status: res.status, data: await res.json().catch(() => null)};
  };
  const id = value => /^[A-Za-z0-9_-]{6,100}$/.test(value ?? '');
  const estimate = async request => {
    const quote = await call('orders/estimate', request);
    const cost = asPence(quote.data?.total);
    return quote.status === 200 && quote.data?.estimate === true &&
      quote.data.currency === 'GBP' && quote.data.shipping_service === BAG.service &&
      cost !== null && Number.isSafeInteger(costCapPence) &&
      cost <= costCapPence && costCapPence < BAG.pence ? cost : null;
  };
  return {
    estimate,
    async handlePaid({session, priceId}) {
      const request = paidBagRequest(session, priceId);
      if (!request) return {state: 'manual-check'};
      if (!liveOrders) return {state: 'disabled'};
      if (!Number.isSafeInteger(costCapPence) || costCapPence < 1 || costCapPence >= BAG.pence)
        return {state: 'disabled'};
      const lookup = async () => {
        const r = await call('orders/' + request.external_reference);
        if (r.status === 404) return null;
        if (r.status !== 200 || !id(r.data?.id)) throw new Error('Order lookup not confirmed');
        return {state: r.data.status === 'cancelled' ? 'manual-check' : 'submitted', supplierId: r.data.id};
      };
      // A timeout after an accepted request is reconciled by the stable reference on retry.
      const previous = await lookup();
      if (previous) return previous;
      if (await estimate(request) === null) return {state: 'manual-check'};
      const placed = await call('orders', request);
      if (placed.status === 409) {
        const existing = await lookup();
        if (existing) return existing;
      }
      if (placed.status === 402) return {state: 'wallet-funding-required'};
      if (placed.status !== 201 || !id(placed.data?.id)) throw new Error('Order submission not confirmed');
      return {state: placed.data.status === 'cancelled' ? 'manual-check' : 'submitted', supplierId: placed.data.id};
    },
  };
}
