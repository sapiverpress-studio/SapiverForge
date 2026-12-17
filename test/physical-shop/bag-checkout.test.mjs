import test from 'node:test';
import assert from 'node:assert/strict';
import {bagCheckout,CHECKOUT} from '../../lib/physical-shop/bag-checkout.mjs';
import {ORIGIN} from '../../lib/phonics-live/seller-policy.mjs';
const TARGET=ORIGIN+CHECKOUT, p='price_12345678', sid='cs_live_12345678abcdef';
const fields={name:'Example Person',line1:'1 Example Road',city:'London',postcode:'EC1V 2NX'};
const oneTimePrice={id:p,type:'one_time',active:true,livemode:true,unit_amount:1999,currency:'gbp'};
function fixture({enabled=true,estimate=1467,slot=true,price=oneTimePrice}={}) {
 const e={LIBRARY_BAG_CHECKOUT:enabled?'enabled':'disabled',STRIPE_LIBRARY_BAG_PRICE_ID:p,
  PHONICS_LIVE_RECOVERY_KEY:'b'.repeat(64),PHONICS_SELLER_LEGAL_NAME:'Sample Seller',
  PHONICS_SELLER_PUBLIC_ADDRESS:'1 Example Street, London, EC1V 2NX'};
 const calls=[],rows=new Map();
 const handler=bagCheckout({env:n=>e[n],random:()=> 'a'.repeat(64),now:()=>1760000000000,
  stripe:async (path,body,key)=>{
   calls.push([path,body,key]);
   if(path==='prices/'+p)return price;
   if(path==='checkout/sessions/'+sid)return {id:sid,payment_status:'paid'};
   if(path==='checkout/sessions')return {id:sid,livemode:true,url:'https://checkout.stripe.com/c/pay/example'};
   throw Error('Unexpected API call');
  },
  supplier:{estimate:async input=>{calls.push(['estimate',input]);return estimate;}},
  store:{get:async key=>rows.get(key),save:async(key,row)=>rows.set(key,row),
    reserve:async()=>{calls.push(['reserve']);return slot;}},
 });
 return {handler,calls,rows};
}
async function form(handler){
 const r=await handler(new Request(TARGET));
 return {cookie:r.headers.get('Set-Cookie')?.split(';')[0],csrf:(await r.text()).match(/name="csrf" value="([a-f0-9]+)"/)?.[1]};
}
const post=(handler,f,field={},origin=ORIGIN)=>handler(new Request(TARGET,{method:'POST',headers:{origin,cookie:f.cookie},body:new URLSearchParams({...fields,...field,csrf:f.csrf})}));
test('live storefront off by default and does not contact suppliers',async()=>{
 const {handler,calls}=fixture({enabled:false});
 const r=await handler(new Request(TARGET));
 assert.equal(r.status,503);assert.equal(calls.length,0);
});
test('confirmed delivery and fixed price before Stripe, address does not enter metadata',async()=>{
 const {handler,calls,rows}=fixture();
 const f=await form(handler);assert.ok(f.csrf);
 const r=await post(handler,f);
 assert.equal(r.status,303);assert.match(r.headers.get('Location'),/^https:\/\/checkout.stripe.com\//);
 assert.deepEqual(calls.map(c=>c[0]),['prices/'+p,'estimate','reserve','checkout/sessions']);
 const stripeBody=calls[3][1].toString();
 assert.doesNotMatch(stripeBody,/Example|EC1V/);assert.equal(calls[3][1].get('line_items[0][price]'),p);
 assert.equal(calls[3][1].get('line_items[0][quantity]'),'1');
 assert.equal(rows.get('a'.repeat(64)).stripeId,sid);
});
test('wrong origin, nonce, postcode and unavailable carrier do not create a session',async()=>{
 const {handler,calls}=fixture({estimate:null});const f=await form(handler);
 assert.equal((await post(handler,f,{},'https://other.example')).status,403);
 assert.equal((await post(handler,{...f,csrf:'0'.repeat(64)})).status,403);
 assert.equal((await post(handler,f,{postcode:'BT1 1AA'})).status,400);
 assert.equal(calls.length,0);
 assert.equal((await post(handler,f)).status,503);
 assert.deepEqual(calls.map(c=>c[0]),['prices/'+p,'estimate']);
});
test('a repeated form submission cannot start a second Stripe session',async()=>{
 const {handler,calls}=fixture({slot:false});const f=await form(handler);
 assert.equal((await post(handler,f)).status,409);assert.equal(calls.length,3);
});
test('physical terms separate from instant download terms and includes cancellation form',async()=>{
 const {handler}=fixture();
 const r=await handler(new Request(TARGET+'?action=terms'));
 assert.equal(r.status,200);const t=await r.text();
 assert.match(t,/before delivery or within 14 days after the bag arrives/);assert.match(t,/Cancellation form/);
 assert.ok(t.indexOf('Business address:')>t.indexOf('Changing your mind:'));
 assert.doesNotMatch(t,/instant download/);
});
test('paid return is session-bound and cannot fulfil from the browser',async()=>{
 const {handler,calls}=fixture();const f=await form(handler);await post(handler,f);
 const url=TARGET+'?action=return&session_id='+sid;
 assert.equal((await handler(new Request(url))).status,403);
 assert.equal((await handler(new Request(url,{headers:{cookie:f.cookie}}))).status,200);
 assert.deepEqual(calls.map(c=>c[0]),['prices/'+p,'estimate','reserve','checkout/sessions','checkout/sessions/'+sid]);
});

test('different shoppers can open their own Stripe checkout',async()=>{
 const keys=['a'.repeat(64),'c'.repeat(64)];
 const reservations=new Set(),orders=new Map(),created=[];
 const env=n=>({LIBRARY_BAG_CHECKOUT:'enabled',STRIPE_LIBRARY_BAG_PRICE_ID:p,
  PHONICS_LIVE_RECOVERY_KEY:'b'.repeat(64),PHONICS_SELLER_LEGAL_NAME:'Sample Seller',
  PHONICS_SELLER_PUBLIC_ADDRESS:'1 Example Street, London, EC1V 2NX'})[n];
 const handler=bagCheckout({env,random:()=>keys.shift(),supplier:{estimate:async()=>1467},
  store:{get:async key=>orders.get(key),save:async(key,row)=>orders.set(key,row),
    reserve:async key=>{if(reservations.has(key))return false;reservations.add(key);return true;}},
  stripe:async(path,body)=>{
   if(path==='prices/'+p)return oneTimePrice;
   assert.equal(path,'checkout/sessions');created.push(body.get('metadata[bag_ref]'));
   return {id:sid+(created.length===1?'One':'Two'),livemode:true,url:'https://checkout.stripe.com/c/pay/example'};
  }});
 const [first,second]=await Promise.all([form(handler),form(handler)]);
 const accepted=await Promise.all([post(handler,first),post(handler,second)]);
 assert.deepEqual(accepted.map(r=>r.status),[303,303]);
 assert.equal(new Set(created).size,2);
 assert.equal((await post(handler,first)).status,409);
 assert.equal(created.length,2);
});

import {craftBoxReceiptCopy} from '../../lib/physical-shop/craft-box-receipt.mjs';
test('receipt has a one-time Craft Box link only with explicit, unambiguous opt-in',async()=>{
 for(const [value,allowed] of [[null,false],['yes',true],['no',false]]){
  const {handler,rows}=fixture();const f=await form(handler);
  await post(handler,f,value===null?{}:{craft_box:value});
  const receipt=craftBoxReceiptCopy(rows.get('a'.repeat(64)).craftBoxConsent);
  assert.equal(receipt.includes('/shop/for-grown-ups/'),allowed);
  assert.equal(receipt.includes('support@sapiverpress.co.uk'),allowed);
 }
 assert.equal(craftBoxReceiptCopy({version:'unexpected',at:new Date().toISOString()}),'');
});
