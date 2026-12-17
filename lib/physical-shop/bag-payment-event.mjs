import { checkSignature } from '../phonics-live/fulfillment.mjs';
import { BAG } from './allthe-library-bag.mjs';

// Digital checkout retains its existing handler. This function is exercised offline
// and must not be installed on the live route until the order alert is verified.
export async function bagPaymentEvent({raw, signature, secret, now, retrieveSession, handlePaid, priceId}) {
  if (!checkSignature(raw, signature, secret, now)) return {status: 400, state: 'invalid-signature'};
  let event;
  try { event = JSON.parse(raw); } catch { return {status: 400, state: 'invalid-event'}; }
  const session = event?.data?.object;
  if (!['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event?.type) ||
      session?.object !== 'checkout.session' || session?.metadata?.sku !== BAG.sku)
    return {status: 200, state: 'ignored'};
  if (event.livemode !== true || session.livemode !== true ||
      !/^cs_live_[a-zA-Z0-9]{12,160}$/.test(session.id ?? '')) return {status: 200, state: 'ignored'};
  if (session.payment_status !== 'paid') return {status: 200, state: 'waiting-for-payment'};
  try {
    const fresh = await retrieveSession(session.id);
    if (fresh?.id !== session.id || fresh.payment_status !== 'paid') return {status: 503, state: 'payment-not-confirmed'};
    const outcome = await handlePaid({session: fresh,priceId});
    return {status: outcome.state === 'submitted' ? 200 : 503, ...outcome};
  } catch { return {status: 503,state:'review-required'}; }
}
