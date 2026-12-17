import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {liveHandler} from '../../lib/phonics-live/phonics-live.mjs';
import {ORIGIN,PRICE_ID,PRODUCT_ID,TERMS_VERSION,PDF_SHA256} from '../../lib/phonics-live/seller-policy.mjs';
import {createHash,createHmac} from 'node:crypto';

const mock={PHONICS_SELLER_LEGAL_NAME:'Example Trader',PHONICS_SELLER_PUBLIC_ADDRESS:'Test premises, HX1 1AA',PHONICS_LIVE_CHECKOUT:'enabled',PHONICS_LIVE_TAX_READY:'GB',PHONICS_LIVE_FULFILLMENT_READY:'true',
 PHONICS_LIVE_MAILERSEND_API_KEY:'only-unit-fixture',STRIPE_PHONICS_LIVE_KEY:'sk_live_unitfixture_notreal'.replace('_notreal','notreal'),
 STRIPE_PHONICS_LIVE_WEBHOOK_SECRET:'whsec_unitFixtureForTestsOnly',PHONICS_LIVE_RECOVERY_KEY:'b'.repeat(64)};
const calls=[],terms=new Map(),consents=new Map();
const file=process.env.QA_PAID_PDF?new Uint8Array(await readFile(process.env.QA_PAID_PDF)):new Uint8Array([1,2,3]);
const exact=createHash('sha256').update(file).digest('hex')===PDF_SHA256;
const store={saveTerms:async(k,v)=>terms.set(k,v),loadTerms:async k=>terms.get(k),readPdf:async()=>file,recordConsent:async(k,t)=>{if(!consents.has(k))consents.set(k,t);return consents.get(k);}};
const run=liveHandler({env:k=>mock[k],makeStore:()=>store,rand:()=>'a'.repeat(64),now:()=>1797333200000,fetcher:async(url,o)=>{
 calls.push([url,o]);
 if(url.endsWith(PRICE_ID))return Response.json({id:PRICE_ID,product:PRODUCT_ID,livemode:true,active:true,currency:'gbp',unit_amount:224,type:'one_time'});
 return Response.json({id:'cs_live_MockCheckout012345',url:'https://checkout.stripe.com/test-fixture',livemode:true,payment_method_types:['card']});
}});
const request=(action,init)=>new Request(ORIGIN+'/api/phonics-live?action='+action,init);
mock.PHONICS_LIVE_CHECKOUT='off';
assert.equal((await run(request('review'))).status,503);
mock.PHONICS_LIVE_CHECKOUT='enabled';
const review=await run(request('review'));
assert.equal(review.status,200);
assert.equal(review.headers.get('referrer-policy'),'same-origin');
const cookie=review.headers.get('set-cookie').split(';')[0], html=await review.text();
assert.match(html,/Test premises/);
assert.match(html,/required/);
const csrf=html.match(/name="csrf" value="([^"]+)"/)[1];
const headers={origin:ORIGIN,cookie,'content-type':'application/x-www-form-urlencoded'};
const start=(opts={})=>request('start',{method:'POST',headers:{...headers,...opts.headers},body:new URLSearchParams({csrf,terms_version:TERMS_VERSION,...opts.form})});
assert.equal((await run(start())).status,400);
assert.equal((await run(start({headers:{origin:'https://wrong.example'},form:{instant_download:'yes'}}))).status,403);
const expired=await run(start({form:{csrf:'forged',instant_download:'yes'}}));
assert.equal(expired.status,403);
assert.match(await expired.text(),/No payment was taken on this attempt.*Try checkout again/);
assert.equal(calls.length,0);
const order=await run(start({form:{instant_download:'yes'}}));
assert.equal(order.status,exact?303:503);
assert.equal(calls.length,exact?2:1);
if(exact){
 assert.equal(order.headers.get('location'),'https://checkout.stripe.com/test-fixture');
 assert.equal(order.headers.get('referrer-policy'),'no-referrer');
 const [,o]=calls[1];
 assert.equal(o.body.get('line_items[0][price]'),PRICE_ID);
 assert.equal(o.body.get('payment_intent_data[capture_method]'),'manual');
 assert.equal(o.body.get('metadata[instant_download]'),'yes');
 assert.equal(o.body.get('allowed_payment_method_types[0]'),'card');
 assert.equal(o.body.has('payment_method_types[0]'),false);
 assert.equal(o.headers['Stripe-Version'],'2026-11-18.endive');
 assert.equal(terms.size,1);
 assert.equal(consents.size,1);
}
assert.equal((await run(request('download&session_id=cs_live_MockCheckout012345'))).status,403);
console.log('Live checkout route guards passed'+(exact?' with the original PDF.':'.'));

mock.PHONICS_LIVE_FULFILLMENT_READY='false';
const before= calls.length;
const staged=await run(request('status'));
assert.deepEqual(await staged.json(),{ready:false});
assert.equal((await run(request('review'))).status,503);
const sendStaged=async(evt,sign=true)=>{
 const raw=JSON.stringify(evt), t='1797333200';
 const sig=createHmac('sha256',mock.STRIPE_PHONICS_LIVE_WEBHOOK_SECRET).update(t+'.'+raw).digest('hex');
 return run(request('webhook',{method:'POST',headers:sign?{'stripe-signature':'t='+t+',v1='+sig}:{},body:raw}));
};
const unrelated={type:'checkout.session.completed',livemode:true,data:{object:{livemode:true,id:'cs_live_UnrelatedOrder123',metadata:{sku:'unrelated'}}}};
assert.equal((await sendStaged(unrelated,false)).status,400);
assert.equal((await sendStaged(unrelated)).status,200);
unrelated.data.object.metadata.sku='hen-bea-first-sounds-a4-v1';
assert.equal((await sendStaged(unrelated)).status,503);
assert.equal(calls.length,before,'staged webhook made no payment or email calls');
console.log('Staged endpoint can verify Stripe signatures with all fulfillment disabled.');
mock.PHONICS_LIVE_FULFILLMENT_READY='true';
mock.PHONICS_LIVE_CHECKOUT='pilot';
mock.PHONICS_LIVE_PILOT_CODE='c'.repeat(64);
mock.PHONICS_LIVE_PILOT_EMAIL='test@example.com';
assert.deepEqual(await (await run(request('status'))).json(),{ready:false});
assert.equal((await run(request('review'))).status,503);
assert.equal((await run(start({form:{instant_download:'yes'}}))).status,503);
const enter=(code,origin=ORIGIN)=>request('pilot',{method:'POST',headers:{origin,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code})});
assert.equal((await run(enter('d'.repeat(64)))).status,403);
assert.equal((await run(enter(mock.PHONICS_LIVE_PILOT_CODE,'https://wrong.example'))).status,403);
const pilot=await run(enter(mock.PHONICS_LIVE_PILOT_CODE));
assert.equal(pilot.status,303);
assert.equal(pilot.headers.get('location'),'/api/phonics-live?action=review');
const pilotCookie=pilot.headers.get('set-cookie').split(';')[0];
const privateReview=await run(request('review',{headers:{cookie:pilotCookie}}));
assert.equal(privateReview.status,200);
const privateForm=privateReview.headers.get('set-cookie').split(';')[0];
const privateCsrf=(await privateReview.text()).match(/name="csrf" value="([^"]+)"/)[1];
const prior=calls.length;
const privateOrder=await run(start({headers:{cookie:pilotCookie+'; '+privateForm},form:{csrf:privateCsrf,instant_download:'yes'}}));
assert.equal(privateOrder.status,exact?303:503);
if(exact){
 assert.equal(calls[prior+1][1].body.get('customer_email'),'test@example.com');
 assert.equal(calls[prior+1][1].body.get('metadata[release_mode]'),'pilot');
}
console.log('Private pilot requires its code and does not enable public checkout.');
