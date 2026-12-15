import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
import {PRICE_ID,PRODUCT_ID,PDF_SHA256,TERMS_VERSION} from '../../lib/phonics-live/seller-policy.mjs';
import {SKU,checkSignature,captureDecision,recoveryLink,recoverId,orderPayload,processSignedEvent,sendOrder} from '../../lib/phonics-live/fulfillment.mjs';
const now=()=>1797333200000;
const id='cs_live_UnitFixture12345', piID='pi_UnitFixture12345', terms='Unit fixture only.';
const key='whsec_unitFixtureNoSecret12345', dlKey='9'.repeat(64);
const s={id,livemode:true,status:'complete',mode:'payment',currency:'gbp',amount_total:224,payment_intent:piID,payment_status:'unpaid',
 customer_details:{email:'test@example.test',address:{country:'GB'}},metadata:{sku:SKU,asset_sha256:PDF_SHA256,terms_version:TERMS_VERSION,instant_download:'yes',instant_download_at:new Date(now()).toISOString(),browser_hash:'c'.repeat(64),terms_digest:createHash('sha256').update(terms).digest('hex')},
 line_items:{has_more:false,data:[{quantity:1,price:{id:PRICE_ID,product:PRODUCT_ID}}]}};
const pi={id:piID,livemode:true,currency:'gbp',amount:224,amount_capturable:224,status:'requires_capture',capture_method:'manual',
 latest_charge:{paid:true,captured:false,amount_refunded:0,disputed:false,billing_details:{address:{country:'GB'}},payment_method_details:{type:'card'}}};
const paidPi={...pi,status:'succeeded',amount_received:224,latest_charge:{...pi.latest_charge,captured:true}};
const paidS={...s,payment_status:'paid'};
assert.equal(captureDecision(s,pi,terms),'capture');
assert.equal(captureDecision(paidS,paidPi,terms),'deliver');
for(const [a,b] of [[{...s,amount_total:223},pi],[{...s,livemode:false},pi],[{...s,metadata:{...s.metadata,instant_download:'no'}},pi],[s,{...pi,capture_method:'automatic'}]])assert.equal(captureDecision(a,b,terms),'ignore');
assert.equal(captureDecision(s,{...pi,latest_charge:{...pi.latest_charge,billing_details:{address:{country:'FR'}}}},terms),'cancel-unsupported');
assert.equal(captureDecision(paidS,{...paidPi,latest_charge:{...paidPi.latest_charge,amount_refunded:224}},terms),'wait');
assert.equal(captureDecision(paidS,{...paidPi,latest_charge:{...paidPi.latest_charge,disputed:true}},terms),'wait');
assert.equal(captureDecision(s,pi,'modified terms'),'ignore');
const link=recoveryLink(id,dlKey,now());
assert.equal(recoverId(new URL(link).hash.slice(1),dlKey,now()),id);
assert.equal(recoverId(new URL(link).hash.slice(1),dlKey,now()+604_800_000),null);
assert.equal(recoverId(new URL(link).hash.slice(1)+'1',dlKey,now()),null);
const email=orderPayload({s:paidS,terms,link});
assert.deepEqual(email.to,[{email:'test@example.test'}]);
assert.ok(email.html.includes(link));
assert.match(email.text,/Paid: £2.24/);
assert.deepEqual(email.settings,{track_clicks:false,track_opens:false,track_content:false});
assert.equal((await sendOrder(email,{key:'test-fixture',fetcher:async()=>new Response(null,{status:202,headers:{'x-message-id':'validId123'}})})).kind,'accepted');
assert.equal((await sendOrder(email,{key:'test-fixture',fetcher:async()=>new Response(null,{status:202,headers:{'x-message-id':'validId123','x-send-paused':'true'}})})).kind,'unknown');
function hook(payload,seconds=Math.floor(now()/1000)){
 const body=JSON.stringify(payload);
 const signature=createHmac('sha256',key).update(seconds+'.'+body).digest('hex');
 return new Request('https://suite.sapiverpress.co.uk/api/phonics-live?action=webhook',{method:'POST',headers:{'stripe-signature':'t='+seconds+',v1='+signature},body});
}
let captured=0,mailed=0,cancelled=0;
const params={key,now,getPayment:async()=>captured?{s:paidS,pi:paidPi}:{s,pi},loadTerms:async()=>terms,capture:async(piID,amount,key)=>{assert.equal(amount,224);assert.match(key,/^capture-first-sounds/);captured++;},cancel:async()=>{cancelled++;},makeDelivery:async()=>{mailed++;return {result:'accepted'};}};
const event={type:'checkout.session.completed',livemode:true,data:{object:s}};
assert.equal((await processSignedEvent({...params,request:hook({...event,livemode:false})})).result,'not-ours');
assert.equal((await processSignedEvent({...params,request:hook(event,Math.floor(now()/1000)-301)})).status,400);
assert.equal((await processSignedEvent({...params,request:hook(event),getPayment:async()=>({s:{...s,customer_details:{...s.customer_details,address:{country:'FR'}}},pi})})).result,'authorisation-released');
assert.equal(cancelled,1);
const pilot={...s,metadata:{...s.metadata,release_mode:'pilot'}};
const pilotEvent={...event,data:{object:pilot}};
const isOwner=session=>session.customer_details?.email==='owner@example.test';
assert.equal((await processSignedEvent({...params,request:hook(pilotEvent),getPayment:async()=>({s:pilot,pi}),validatePilot:isOwner})).result,'not-eligible');
assert.equal((await processSignedEvent({...params,request:hook(pilotEvent)})).result,'not-eligible');
assert.equal(captured,0);
assert.equal(mailed,0);
assert.equal((await processSignedEvent({...params,request:hook(event)})).status,200);
assert.equal(captured,1);
assert.equal(mailed,1);
assert.equal((await processSignedEvent({...params,request:hook(event)})).status,200);
assert.equal(captured,1);
assert.equal(checkSignature('{}','',key,now()),false);
console.log('Live order fulfillment tests passed.');
