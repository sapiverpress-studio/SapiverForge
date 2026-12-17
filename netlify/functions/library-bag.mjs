import {getStore} from '@netlify/blobs';
import {BAG,alltheBagClient,bagEstimateRequest} from '../../lib/physical-shop/allthe-library-bag.mjs';
import {bagCheckout} from '../../lib/physical-shop/bag-checkout.mjs';
import {bagPaymentEvent} from '../../lib/physical-shop/bag-payment-event.mjs';
import {ORIGIN,SUPPORT} from '../../lib/phonics-live/seller-policy.mjs';
import {sendOrder} from '../../lib/phonics-live/fulfillment.mjs';
import {deliverVerifiedOrder} from '../../lib/phonics-live/order-outbox.mjs';
import {ensureBagLaunch} from '../../lib/physical-shop/bag-launch-gate.mjs';

// Netlify registers function routes from a statically analyzable literal.
export const config={path:'/api/library-bag'};
const env=n=>globalThis.Netlify?.env?.get(n)??process.env[n];
const asJson=(result,status)=>Response.json({result},{status,headers:{'Cache-Control':'no-store'}});
const TOKEN=/^[a-f0-9]{64}$/;
const ID=/^cs_live_[a-zA-Z0-9]{12,160}$/;
const EMAIL=/^[^\s@<>]{1,64}@[^\s@<>]{1,180}\.[A-Za-z]{2,63}$/;

function makeStripe(){
 const secret=env('STRIPE_PHONICS_LIVE_KEY');
 if(!/^(?:rk|sk)_live_[a-zA-Z0-9]{16,240}$/.test(secret??''))throw new Error('Stripe not configured');
 return async (path,body,idempotency)=>{
  const headers={Authorization:'Bearer '+secret,Accept:'application/json','Stripe-Version':'2026-11-18.endive'};
  if(body)headers['Content-Type']='application/x-www-form-urlencoded';
  if(idempotency)headers['Idempotency-Key']=idempotency;
  const r=await fetch('https://api.stripe.com/v1/'+path,{method:body?'POST':'GET',headers,body,redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!r.ok)throw new Error('Stripe request rejected');
  return r.json();
 };
}
function makeStores(stripe){
 const orders=getStore({name:'physical-library-bag-orders-v1',consistency:'strong'});
 const alerts=getStore({name:'physical-library-bag-notices-v1',consistency:'strong'});
 const get=key=>orders.get('checkout/'+key,{type:'json'});
 const slot='first-sale-slot';
 return {
  get, save:(key,row)=>orders.setJSON('checkout/'+key,row),
  reserve:async key=>{
   const old=await orders.getWithMetadata(slot,{type:'json'});
   if(!old)return (await orders.setJSON(slot,{key},{onlyIfNew:true})).modified;
   if(old.data.key===key)return false;
   const held=await get(old.data.key);
   if(!ID.test(held?.stripeId??''))return false;
   const prior=await stripe('checkout/sessions/'+held.stripeId);
   if(prior.id!==held.stripeId||prior.status!=='expired'||prior.payment_status!=='unpaid')return false;
   return (await orders.setJSON(slot,{key},{onlyIfMatch:old.etag})).modified;
  },
  outbox:kind=>({
   read:async key=>{
    const r=await alerts.getWithMetadata(kind+'/'+key,{type:'json'});
    return r?{version:r.etag,value:r.data}:null;
   },
   cas:async(key,version,row)=>(await alerts.setJSON(kind+'/'+key,row,version===null?{onlyIfNew:true}:{onlyIfMatch:version})).modified,
  }),
 };
}
function notice(email,subject,text){
 return {from:{email:SUPPORT,name:'Sapiver Press'},to:[{email}],subject,text,
 settings:{track_clicks:false,track_opens:false,track_content:false}};
}
export default async req=>{
 const u=new URL(req.url);
 if(u.origin!==ORIGIN)return asJson('not-found',404);
 const hook=u.searchParams.get('action')==='webhook';
 // Either opening checkout or allowing a live supplier order requires a separate production setting.
 if(!hook&&env('LIBRARY_BAG_CHECKOUT')!=='enabled')
  return new Response('This bag is not available to buy yet.',{status:503,headers:{'Cache-Control':'no-store'}});
 try {
  const stripe=makeStripe(),store=makeStores(stripe);
  const emailKey=env('PHONICS_LIVE_MAILERSEND_API_KEY'), owner=env('LIBRARY_BAG_OPERATOR_EMAIL');
  const priceId=env('STRIPE_LIBRARY_BAG_PRICE_ID');
  const costCapPence=Number(env('LIBRARY_BAG_MAX_COST_PENCE'));
  if(!emailKey||!EMAIL.test(owner??'')||!/^price_[A-Za-z0-9]{8,160}$/.test(priceId??''))
   return asJson('not-configured',503);
  const supplier=alltheBagClient({token:env('ALLTHE_FULFILMENT_API_KEY'),costCapPence,
    liveOrders:env('LIBRARY_BAG_SUPPLIER_ORDERS')==='enabled'});
  if (!hook) {
   const mode=u.searchParams.get('action');
   if (mode!=='return'&&mode!=='terms') {
    const live=getStore({name:'physical-library-bag-launch-v1',consistency:'strong'});
    const ready=await ensureBagLaunch({priceId,cap:costCapPence,
     supplierOrdersEnabled:env('LIBRARY_BAG_SUPPLIER_ORDERS')==='enabled',
     get:async key=>{const row=await live.getWithMetadata(key,{type:'json'});return row?{version:row.etag,data:row.data}:null},
     put:async(key,data,version)=>(await live.setJSON(key,data,version?{onlyIfMatch:version}:{onlyIfNew:true})).modified,
     readPrice:()=>stripe('prices/'+priceId),
     quote:()=>supplier.estimate(bagEstimateRequest({contact_name:'Release verification only',line1:'96 Euston Road',city:'London',postcode:'NW1 2DB',country_code:'GB'}))});
    if(!ready)return asJson('supplier-or-price-check-pending',503);
   }
   if(mode==='status'&&req.method==='GET')return asJson('ready',200);
   return bagCheckout({env,stripe,supplier,store})(req);
  }
  if (req.method!=='POST') return asJson('wrong-method',405);
  const result=await bagPaymentEvent({
   raw:await req.text(),signature:req.headers.get('stripe-signature'),secret:env('STRIPE_LIBRARY_BAG_WEBHOOK_SECRET'),
   now:Date.now(),priceId,
   retrieveSession: id=>stripe('checkout/sessions/'+id+'?expand%5B%5D=line_items'),
   handlePaid:async({session,priceId})=>{
    const key=session.metadata?.bag_ref;
    if(!TOKEN.test(key??''))return {state:'manual-check'};
    const row=await store.get(key);
    if(row?.stripeId!==session.id||row.termsVersion!==session.metadata?.terms_version||
        !EMAIL.test(session.customer_details?.email??''))
      return {state:'manual-check'};
    const details={...session,collected_information:{shipping_details:row.info}};
    // Notify James of the paid order even if supplier creation fails or is held.
    // Do not include customer information, checkout IDs or access tokens.
    const ownerNotice=await deliverVerifiedOrder({sessionId:session.id,store:store.outbox('owner'),send:()=>sendOrder(
     notice(owner,'A Library Bag order was paid','A Library Bag order was paid. Check the allthe order. If it’s awaiting payment, top up only what’s needed.\n\nhttps://www.allthe.com/dashboard/wallet'),{key:emailKey})});
    if(!['accepted','already-accepted'].includes(ownerNotice.result)){
     console.warn('Library Bag operations: owner notice needs attention');
     return {state:'owner-notice-not-confirmed'};
    }
    const outcome=await supplier.handlePaid({session:details,priceId});
    if(outcome.state!=='submitted'){
     console.warn('Library Bag operations: paid order needs attention');
     return outcome;
    }
    const confirmation=await deliverVerifiedOrder({sessionId:session.id,store:store.outbox('buyer'),send:()=>sendOrder(
     notice(session.customer_details.email,'Hen & Bea Library Bag order confirmation',
       'Thank you. We received your £19.99 payment for one Hen & Bea Library Bag. We’ll print and post it. Order reference: '+session.id.slice(-12)+'.\n\n'+row.terms),{key:emailKey})});
    if(!['accepted','already-accepted'].includes(confirmation.result)){
     console.warn('Library Bag operations: order confirmation needs attention');
     return {state:'buyer-notice-not-confirmed'};
    }
    console.info('Library Bag operations: paid order submitted and notices accepted');
    return {state:'submitted'};
   },
  });
  return asJson(result.state,result.status);
 }catch{
  console.warn('Library Bag operations: checkout or webhook unavailable');
  return asJson('not-ready',503);
 }
};
