import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {DIRECT_PACKS,findPack,findSku} from '../../lib/phonics-live/pack-catalog.mjs';
import {saveableTerms,sellerDetails,ORIGIN,packRoute} from '../../lib/phonics-live/seller-policy.mjs';
import {captureDecision,recoveryLink,recoverId,orderPayload} from '../../lib/phonics-live/fulfillment.mjs';
import {liveHandler} from '../../lib/phonics-live/phonics-live.mjs';

const [first,side,letter,words]=DIRECT_PACKS;
assert.equal(DIRECT_PACKS.length,18);
assert.equal(findPack('toString'),undefined);
assert.equal(findSku(letter.sku),letter);
const now=()=>1797333200000;
const envMap={PHONICS_SELLER_LEGAL_NAME:'Example Test Trader',PHONICS_SELLER_PUBLIC_ADDRESS:'Example Street, HX1 1AA',PHONICS_LIVE_CHECKOUT:'enabled',PHONICS_LIVE_TAX_READY:'GB',PHONICS_LIVE_FULFILLMENT_READY:'true',PHONICS_MULTI_PACK_CHECKOUT:'enabled',STRIPE_PHONICS_LIVE_KEY:'rk_live_'+'OnlyUnitFixtureAllowed012345',STRIPE_PHONICS_LIVE_WEBHOOK_SECRET:'whsec_'+'OnlyUnitFixture0123456789',PHONICS_LIVE_RECOVERY_KEY:'c'.repeat(64),PHONICS_LIVE_MAILERSEND_API_KEY:'mock-provider'};
const env=k=>envMap[k];
const id='cs_live_UnitSideSample01234',piId='pi_UnitFixture01234';
const terms=saveableTerms(sellerDetails(env),side);
assert.match(terms,/Sounds Side by Side/);
assert.match(terms,/£2.24/);
const s={id,livemode:true,status:'complete',mode:'payment',currency:'gbp',amount_total:224,payment_intent:piId,payment_status:'paid',customer_details:{email:'unit@example.test',address:{country:'GB'}},metadata:{sku:side.sku,asset_sha256:side.sha,terms_version:side.version,instant_download:'yes',instant_download_at:new Date(now()).toISOString(),browser_hash:'f'.repeat(64),terms_digest:createHash('sha256').update(terms).digest('hex')},line_items:{has_more:false,data:[{quantity:1,price:{id:side.priceId,product:side.productId}}]}};
const pi={id:piId,livemode:true,currency:'gbp',amount:224,amount_received:224,status:'succeeded',capture_method:'manual',latest_charge:{paid:true,captured:true,amount_refunded:0,disputed:false,billing_details:{address:{country:'GB'}},payment_method_details:{type:'card'}}};
assert.equal(captureDecision(s,pi,terms,side),'deliver');
for(const bad of [first,letter,words])assert.equal(captureDecision(s,pi,terms,bad),'ignore');
assert.equal(captureDecision({...s,metadata:{...s.metadata,asset_sha256:letter.sha}},pi,terms,side),'ignore');
let link=recoveryLink(id,env('PHONICS_LIVE_RECOVERY_KEY'),now(),side);
const proof=new URL(link).hash.slice(1);
assert.equal(recoverId(proof,env('PHONICS_LIVE_RECOVERY_KEY'),now(),side),id);
assert.equal(recoverId(proof,env('PHONICS_LIVE_RECOVERY_KEY'),now(),first),null);
assert.match(link,/pack=sounds-side-by-side/);
assert.match(orderPayload({s,terms,link,pack:side}).subject,/Sounds Side by Side/);

const files={}; if(process.env.QA_PACK_DIR){for(let i=0;i<4;i++)files[DIRECT_PACKS[i].slug+'-'+DIRECT_PACKS[i].sha+'.pdf']=await readFile(process.env.QA_PACK_DIR+'/'+String(i+1).padStart(2,'0')+'-revised.pdf');}
const stores={saveTerms:async()=>{},recordConsent:async(k,v)=>v,readPdf:async k=>files[k],loadTerms:async()=>terms,outbox:{read:async()=>null}};
const requests=[];
const handler=liveHandler({pack:side,env,makeStore:()=>stores,now,rand:()=> 'b'.repeat(64),fetcher:async (url,opts)=>{
 requests.push([url,opts]);
 if(url.endsWith(side.priceId))return Response.json({id:side.priceId,product:side.productId,livemode:true,active:true,currency:'gbp',unit_amount:224,type:'one_time'});
 if(url.includes('/checkout/sessions/'+id))return Response.json(s);
 if(url.includes('/payment_intents/'+piId))return Response.json(pi);
 if(url.endsWith('/checkout/sessions'))return Response.json({id,livemode:true,url:'https://checkout.stripe.com/test-fixture',payment_method_types:['card']});
 throw new Error('unexpected route');
}});
const req=(action,init,extra='')=>new Request(ORIGIN+packRoute(side,action)+extra,init);
envMap.PHONICS_MULTI_PACK_CHECKOUT='disabled';
assert.deepEqual(await(await handler(req('status'))).json(),{ready:false});
envMap.PHONICS_MULTI_PACK_CHECKOUT='enabled';
const review=await handler(req('review'));
const cook=review.headers.get('set-cookie').split(';')[0];
const form=await review.text();
assert.match(form,/Sounds Side by Side checkout/);
assert.match(form,/action=start&amp;pack=sounds-side-by-side/);
assert.match(cook,/_sounds-side-by-side=/);
const csrf=form.match(/name="csrf" value="([^"]+)"/)[1];
const accepted=await handler(req('start',{method:'POST',headers:{origin:ORIGIN,cookie:cook,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({csrf,terms_version:side.version,instant_download:'yes'})}));
assert.equal(accepted.status,process.env.QA_PACK_DIR?303:503);
if(process.env.QA_PACK_DIR){
 const [,o]=requests.find(([u])=>u.endsWith('/checkout/sessions'));
 assert.equal(o.body.get('line_items[0][price]'),side.priceId);
 assert.equal(o.body.get('metadata[sku]'),side.sku);
 assert.equal(o.body.get('metadata[asset_sha256]'),side.sha);
 for(const pack of DIRECT_PACKS.slice(0,4))assert.equal(createHash('sha256').update(files[pack.slug+'-'+pack.sha+'.pdf']).digest('hex'),pack.sha);
}
const open=await handler(req('recover',{method:'POST',headers:{origin:ORIGIN,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({proof})}));
assert.equal(open.status,303);const access=open.headers.get('set-cookie').split(';')[0];
const receipt=await handler(req('receipt',{headers:{cookie:access}},'&session_id='+id));
assert.match(await receipt.text(),/Download Sounds Side by Side \(PDF\)/);
if(process.env.QA_PACK_DIR){
 const pdf=await handler(req('download',{headers:{cookie:access,range:'bytes=0-7'}},'&session_id='+id));
 assert.equal(pdf.status,206);
 assert.match(await pdf.text(),/^%PDF-/);
}
console.log('Four-product contracts: price, entitlement, cookie isolation, and receipt fallback checked without a purchase.');
