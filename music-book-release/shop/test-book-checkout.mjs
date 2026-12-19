/** In-process route test: no actual Stripe checkout, payment, or message. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';
const [root,pdf]=process.argv.slice(2).map(s=>resolve(s));
const load=name=>import(pathToFileURL(join(root,'lib/phonics-live',name+'.mjs')).href);
const {MUSIC_BOOKS}=await load('music-book-catalog');
const {DIRECT_PACKS}=await load('pack-catalog');
const C=await load('seller-policy');
const {liveHandler}=await load('phonics-live');
const {recoveryLink,orderPayload}=await load('fulfillment');
assert.equal(MUSIC_BOOKS.length,8);
const prior=DIRECT_PACKS.filter(x=>!x.musicBook);
assert.ok(prior.length>=20);assert.equal(C.packFileLimit(prior.find(p=>p.slug==='first-sounds')),5);
const t=MUSIC_BOOKS[7], storeFiles=new Map();
const H=x=>createHash('sha256').update(x).digest('hex');
const now=()=>Date.parse('2026-12-19T16:00:00Z');
const home=C.ORIGIN, sess='cs_live_fixtureDinosaur012345', piID='pi_fixtureTestOnly456';
const signature='a'.repeat(64), browser='b'.repeat(64), formToken='c'.repeat(64);
const details={PHONICS_SELLER_LEGAL_NAME:'Fixture Name',PHONICS_SELLER_PUBLIC_ADDRESS:'Fixture address AB1 2CD',STRIPE_PHONICS_LIVE_KEY:'sk_live_fixtureABCDEFGHIJKLMNOP',STRIPE_PHONICS_LIVE_WEBHOOK_SECRET:'whsec_fixtureABCDEFGHIJKLMNOP',PHONICS_LIVE_RECOVERY_KEY:signature,PHONICS_LIVE_MAILERSEND_API_KEY:'test-unused',PHONICS_LIVE_FULFILLMENT_READY:'true',PHONICS_LIVE_TAX_READY:'GB',PHONICS_MULTI_PACK_CHECKOUT:'enabled',PHONICS_LIVE_CHECKOUT:'enabled'};
const env=x=>details[x];
const makeStore=()=>({loadTerms:async sum=>terms.get(sum),saveTerms:async(sum, str)=>terms.set(sum,str),recordConsent:async (_, iso)=>iso, readPdf:async key=>storeFiles.get(key),outbox:{read:async()=>null}});
const terms=new Map();
const request=(p, action, extra='', opts={})=>new Request(home+C.packRoute(p,action)+extra,opts);
for(const item of MUSIC_BOOKS.slice(0,7)){
 const b=readFileSync(join(pdf,item.slug+'.pdf')),f=item.files[0];
 assert.equal(H(b),f.sha);assert.equal(b.length,f.size);storeFiles.set(f.key,b);
}
for(const p of MUSIC_BOOKS){
 const seller=C.sellerDetails(env), str=C.saveableTerms(seller,p), digest=H(str);
 const meta={sku:p.sku, browser_hash:H(browser), asset_sha256:p.sha,terms_version:p.version,terms_digest:digest,instant_download:'yes',instant_download_at:new Date(now()).toISOString()};
 terms.set(digest,str);
 const price={id:p.priceId,product:p.productId,unit_amount:p.pence,active:true,currency:'gbp',livemode:true,type:'one_time'};
 const intent={id:piID,livemode:true,amount:p.pence,currency:'gbp',status:'succeeded',amount_received:p.pence,capture_method:'manual',latest_charge:{paid:true,captured:true,amount_refunded:0,disputed:false,billing_details:{address:{country:'GB'}},payment_method_details:{type:'card'}}};
 const order={id:sess,livemode:true,mode:'payment',status:'complete',payment_status:'paid',amount_total:p.pence,currency:'gbp',metadata:meta,payment_intent:piID,customer_details:{email:'fixture@example.org',address:{country:'GB'}},line_items:{data:[{price,quantity:1}],has_more:false}};
 const writes=[];
 const network=async(u,o)=>{
  const url=new URL(u);
  assert.equal(url.origin,'https://api.stripe.com');
  if(o.method==='POST'){
   assert.equal(url.pathname,'/v1/checkout/sessions');writes.push(new URLSearchParams(o.body));
   return Response.json({livemode:true,id:sess,url:'https://checkout.stripe.com/c/pay/fixture-not-a-real-session',payment_method_types:['card']});
  }
  if(url.pathname==='/v1/prices/'+p.priceId)return Response.json(price);
  if(url.pathname==='/v1/checkout/sessions/'+sess)return Response.json(order);
  if(url.pathname==='/v1/payment_intents/'+piID)return Response.json(intent);
  throw Error('Unexpected fixture network call');
 };
 const h=liveHandler({pack:p,env,makeStore,fetcher:network,now,rand:()=>formToken});
 assert.deepEqual(await (await h(request(p,'status'))).json(),{ready:true});
 assert.ok(await C.verifyStock(p,k=>storeFiles.get(k)));
 const status=await h(request(p,'review'));assert.equal(status.status,200);
 const markup=await status.text();
 assert.ok(markup.includes(C.money(p)+' total'));
 assert.ok(markup.includes(p.bundle?'Seven interactive PDF books':'interactive PDF book'));
 assert.ok(!str.includes('ZIP')&&!str.includes('A4'));
 const cookie=status.headers.get('set-cookie').split(';')[0];
 const csrf=/name="csrf" value="([^"]+)"/.exec(markup)?.[1];assert.ok(csrf);
 const start=(consent)=>h(request(p,'start','',{method:'POST',headers:{Origin:home,Cookie:cookie,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({csrf,terms_version:p.version,instant_download:consent})}));
 assert.equal((await start('no')).status,400);assert.equal(writes.length,0);
 assert.equal((await start('yes')).status,303);assert.equal(writes.length,1);
 assert.equal(writes[0].get('line_items[0][price]'),p.priceId);
 assert.equal(writes[0].get('metadata[sku]'),p.sku);
 const auth={headers:{Cookie:'__Host-phonics_live_order_'+p.slug+'='+browser}};
 const paid=await h(request(p,'receipt','&session_id='+sess,auth));
 assert.equal(paid.status,200);
 const html=await paid.text();assert.equal((html.match(/ download>/g)??[]).length,p.files.length);
 for(const [i,f] of p.files.entries()) {
  const target='&session_id='+sess+'&file='+(i+1);
  assert.equal((await h(request(p,'download',target))).status,403);
  const r=await h(request(p,'download',target,auth));assert.equal(r.status,200,p.slug+' download '+(i+1));
  assert.equal(r.headers.get('content-type'),'application/pdf');
  assert.equal(H(Buffer.from(await r.arrayBuffer())),f.sha);
 }
 const link=recoveryLink(sess,signature,now(),p);
 const {text:emailText,html:email}=orderPayload({s:order,terms:str,link,pack:p});
 assert.ok(email.includes('Download')&&emailText.includes('lasts seven days'));
 assert.ok(emailText.includes(p.bundle?'seven separate interactive PDFs':'interactive PDF'));
 const proof=new URL(link).hash.slice(1);
 const restore=()=>h(request(p,'recover','',{method:'POST',headers:{Origin:home,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({proof})}));
 const reopened=await restore();
 assert.equal(reopened.status,303);
 const restored={headers:{Cookie:reopened.headers.get('set-cookie').split(';')[0]}};
 assert.equal((await h(request(p,'download','&session_id='+sess+'&file=1',restored))).status,200);
 order.payment_status='unpaid';
 assert.equal((await restore()).status,403);
 assert.equal((await h(request(p,'download','&session_id='+sess+'&file=1',auth))).status,403);
 order.payment_status='paid';
 for(const bad of ['&file=8','&file=1&file=7','&file=0',''])assert.equal((await h(request(p,'download','&session_id='+sess+bad,auth))).status,404);
}
assert.equal(C.packFileLimit(t),7);
assert.equal(C.packFileLimit({...t,sku:'unrelated'}),5);
console.log('MUSIC_BOOKS_NO_CHARGE_ROUTE_TESTS eight priced reviews, mandatory consent, seven stock hashes with same original PDFs, paid receipts, recovery and downloads, denied unauthorised or unpaid files; Stripe and email were mocked');
