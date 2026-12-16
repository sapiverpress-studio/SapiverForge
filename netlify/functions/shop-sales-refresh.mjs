import {getStore} from '@netlify/blobs';
import {DIRECT_PACKS} from '../../lib/phonics-live/pack-catalog.mjs';
import {STORE,KEY,countShopSales} from '../../lib/phonics-live/shop-sales.mjs';

export const config = {schedule:'*/15 * * * *'};
export default async function refreshShopSales() {
  const key = globalThis.Netlify?.env?.get('STRIPE_PHONICS_LIVE_KEY') ?? process.env.STRIPE_PHONICS_LIVE_KEY;
  const checked = Date.now();
  try {
    if (!/^(?:sk|rk)_live_[a-zA-Z0-9]{16,240}$/.test(key ?? '')) throw Error('unconfigured');
    const deadline=AbortSignal.timeout(17500);
    const sold=await countShopSales(async path => {
      const r=await fetch('https://api.stripe.com/v1/'+path,{method:'GET',redirect:'error',signal:deadline,
        headers:{Authorization:'Bearer '+key,Accept:'application/json','Stripe-Version':'2026-11-18.endive'}});
      if(!r.ok) { console.warn('Shop sales Stripe read HTTP '+r.status); throw Error('Stripe read failed'); }
      return r.json();
    },DIRECT_PACKS);
    const store=getStore({name:STORE,consistency:'strong'});
    await store.setJSON(KEY,{sold,checked});
    console.log('Shop sales snapshot updated');
    return new Response(null,{status:204});
  } catch {
    console.warn('Shop sales snapshot not updated');
    return new Response(null,{status:503});
  }
}