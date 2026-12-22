import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import {resolve,join} from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const [root,out]=process.argv.slice(2).map(x=>resolve(x));
assert.ok(process.env.NETLIFY_AUTH_TOKEN && root && out);
const lib=join(root,'lib/phonics-live');
const load=n=>import(pathToFileURL(join(lib,n+'.mjs')).href);
const C=await load('seller-policy'),{DIRECT_PACKS}=await load('pack-catalog'),{liveHandler}=await load('phonics-live'),{recoveryLink,orderPayload,priceBinding}=await load('fulfillment');
const req=createRequire(join(root,'package.json'));
const {getStore}=await import(pathToFileURL(req.resolve('@netlify/blobs')).href);
const readStore=getStore({siteID:'47bda30e-4698-4cf5-bcd4-d59785e1f399',token:process.env.NETLIFY_AUTH_TOKEN,consistency:'strong',name:'private-phonics-downloads'});
const H=x=>createHash('sha256').update(x).digest('hex');
fs.mkdirSync(out,{recursive:true,mode:0o700});
const stockdir=join(out,'payloads');fs.mkdirSync(stockdir,{recursive:true,mode:0o700});
const offers=[...new Map([C.FIRST_PRODUCT,...DIRECT_PACKS].map(p=>[p.sku,p])).values()];
const manifest={offers:[],files:{}};
const staticNow=Date.parse('2026-12-22T12:00:00Z');
let timestamp=staticNow;
const now=()=>timestamp;
const browser='b'.repeat(64), formToken='c'.repeat(64), secret='a'.repeat(64), sess='cs_live_fixtureDinosaur012345',piID='pi_fixtureTestOnly456';
const values={PHONICS_SELLER_LEGAL_NAME:'Fixture Name',PHONICS_SELLER_PUBLIC_ADDRESS:'Fixture address AB1 2CD',STRIPE_PHONICS_LIVE_KEY:'sk_live_fixtureABCDEFGHIJKLMNOP',STRIPE_PHONICS_LIVE_WEBHOOK_SECRET:'whsec_fixtureABCDEFGHIJKLMNOP',PHONICS_LIVE_RECOVERY_KEY:secret,PHONICS_LIVE_MAILERSEND_API_KEY:'test-unused',PHONICS_LIVE_FULFILLMENT_READY:'true',PHONICS_LIVE_TAX_READY:'GB',PHONICS_MULTI_PACK_CHECKOUT:'enabled',PHONICS_LIVE_CHECKOUT:'enabled'};
const env=x=>values[x];
const home=C.ORIGIN;
const terms=new Map();
const makeStore=()=>({loadTerms:async sum=>terms.get(sum),saveTerms:async(sum,str)=>terms.set(sum,str),recordConsent:async(_,iso)=>iso,readPdf:async k=>{const f=manifest.files[k];return f?fs.readFileSync(join(stockdir,f.local)):null;},outbox:{read:async()=>null}});
for(const p of offers){
 const files=C.packFiles(p);
 for(const f of files){
  if(manifest.files[f.key]) {assert.equal(manifest.files[f.key].sha,f.sha);continue;}
  assert.ok(/^[a-f0-9]{64}$/.test(f.sha));
  const data=await readStore.get(f.key,{type:'arrayBuffer'});
  assert.ok(data,'missing '+p.slug);
  const b=Buffer.from(data);assert.equal(H(b),f.sha,p.slug);assert.equal(b.length,f.size,p.slug);
  assert.ok(f.kind==='zip'?b.toString('hex',0,2)==='504b':b.toString('ascii',0,5)==='%PDF-',p.slug);
  const local=f.sha+'.'+(f.kind==='zip'?'zip':'pdf');
  if(!fs.existsSync(join(stockdir,local)))fs.writeFileSync(join(stockdir,local),b,{mode:0o600});
  manifest.files[f.key]={...f,local};
 }
 assert.ok(await C.verifyStock(p,k=>makeStore().readPdf(k)),p.slug);
 const sTerms=C.saveableTerms(C.sellerDetails(env),p), digest=H(sTerms);
 terms.set(digest,sTerms);
 const meta={sku:p.sku,browser_hash:H(browser),asset_sha256:p.sha,terms_version:p.version,terms_digest:digest,instant_download:'yes',instant_download_at:new Date(now()).toISOString()};
 const price={id:p.priceId||'price_fixtureTestOnly1234',product:p.productId,unit_amount:p.pence,active:true,currency:'gbp',livemode:true,type:'one_time'};
 if(!p.priceId)meta.price_binding=priceBinding(secret,p,price.id,meta);
 const pi={id:piID,livemode:true,amount:p.pence,currency:'gbp',status:'succeeded',amount_received:p.pence,capture_method:'manual',latest_charge:{paid:true,captured:true,amount_refunded:0,disputed:false,billing_details:{address:{country:'GB'}},payment_method_details:{type:'card'}}};
 const order={id:sess,livemode:true,mode:'payment',status:'complete',payment_status:'paid',amount_total:p.pence,currency:'gbp',metadata:meta,payment_intent:piID,customer_details:{email:'fixture@example.org',address:{country:'GB'}},line_items:{data:[{price,quantity:1,amount_total:p.pence,currency:'gbp'}],has_more:false}};
 const writes=[];
 const fakeNetwork=async(u,o)=>{const u1=new URL(u);assert.equal(u1.origin,'https://api.stripe.com');
  if(o.method==='POST'){assert.equal(u1.pathname,'/v1/checkout/sessions');writes.push(new URLSearchParams(o.body));return Response.json({livemode:true,id:sess,url:'https://checkout.stripe.com/c/pay/fixture-not-a-real-session',payment_method_types:['card']});}
  if(u1.pathname==='/v1/prices/'+price.id)return Response.json(price);
  if(u1.pathname==='/v1/prices')return Response.json({data:[price],has_more:false});
  if(u1.pathname==='/v1/checkout/sessions/'+sess)return Response.json(order);
  if(u1.pathname==='/v1/payment_intents/'+piID)return Response.json(pi);
  throw Error('unexpected mocked call');
 };
 const h=liveHandler({pack:p,env,makeStore,fetcher:fakeNetwork,now,rand:()=>formToken});
 const call=(a,e='',opts={})=>h(new Request(home+C.packRoute(p,a)+e,opts));
 assert.deepEqual(await (await call('status')).json(),{ready:true},p.slug);
 const review=await call('review');assert.equal(review.status,200,p.slug);
 const markup=await review.text();assert.ok(markup.includes(C.money(p)+' total'),p.slug);
 const cookie=review.headers.get('set-cookie').split(';')[0],csrf=/name="csrf" value="([^"]+)"/.exec(markup)?.[1];
 assert.ok(csrf,p.slug);
 const start=consent=>call('start','',{method:'POST',headers:{Origin:home,Cookie:cookie,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({csrf,terms_version:p.version,instant_download:consent})});
 assert.equal((await start('no')).status,400,p.slug);assert.equal(writes.length,0);
 assert.equal((await start('yes')).status,303,p.slug);assert.equal(writes.length,1);assert.equal(writes[0].get('line_items[0][price]'),price.id,p.slug);
 const suffix=p.legacyRoute?'':'_'+p.slug;
 const auth={headers:{Cookie:'__Host-phonics_live_order'+suffix+'='+browser}};
 const arg='&session_id='+sess;
 let r=await call('receipt',arg,auth);assert.equal(r.status,200,p.slug);
 assert.equal(((await r.text()).match(/ download>/g)??[]).length,files.length,p.slug);
 for(let i=0;i<files.length;i++){
  const target=arg+(p.files?'&file='+(i+1):'');
  assert.equal((await call('download',target)).status,403,p.slug);
  r=await call('download',target,auth);assert.equal(r.status,200,p.slug);
  assert.equal(H(Buffer.from(await r.arrayBuffer())),files[i].sha,p.slug);
 }
 const link=recoveryLink(sess,secret,now(),p);
 const payload=orderPayload({s:order,terms:sTerms,link,pack:p});
 assert.ok(payload.text.includes(link)&&payload.text.includes('seven days')&&payload.html.includes('Download'),p.slug);
 assert.equal(payload.to[0].email,'fixture@example.org');
 const proof=new URL(link).hash.slice(1);
 const restore=k=>call('recover','',{method:'POST',headers:{Origin:home,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({proof:k})});
 r=await restore(proof);assert.equal(r.status,303,p.slug);
 const restored={headers:{Cookie:r.headers.get('set-cookie').split(';')[0]}};
 for(let i=0;i<files.length;i++){
  r=await call('download',arg+(p.files?'&file='+(i+1):''),restored);
  assert.equal(r.status,200,p.slug);assert.equal(H(Buffer.from(await r.arrayBuffer())),files[i].sha,p.slug);
 }
 assert.equal((await restore(proof.slice(0,-1)+(proof.endsWith('0')?'1':'0'))).status,403,p.slug);
 timestamp+=7*86400000;assert.equal((await restore(proof)).status,403,p.slug);timestamp=staticNow;
 // Older authorised receipts should resolve to the currently approved PDF.
 for(const oldSha of p.legacy??[]){
  meta.asset_sha256=oldSha;
  if(!p.priceId)meta.price_binding=priceBinding(secret,p,price.id,meta);
  r=await call('download',arg+(p.files?'&file=1':''),auth);
  assert.equal(r.status,200,p.slug+' legacy receipt');assert.equal(H(Buffer.from(await r.arrayBuffer())),files[0].sha,p.slug);
 }
 meta.asset_sha256=p.sha;if(!p.priceId)meta.price_binding=priceBinding(secret,p,price.id,meta);
 const savedSku=meta.sku;meta.sku='fixture-unmatched';assert.equal((await call('download',arg+(p.files?'&file=1':''),auth)).status,403,p.slug);meta.sku=savedSku;
 order.payment_status='unpaid';assert.equal((await restore(proof)).status,403,p.slug);assert.equal((await call('download',arg+(p.files?'&file=1':''),auth)).status,403,p.slug);order.payment_status='paid';
 for(const bad of ['&file=0','&file=999','&file=1&file=1'])assert.equal((await call('download',arg+bad,auth)).status,404,p.slug);
 manifest.offers.push({slug:p.slug,sku:p.sku,pence:p.pence,priceId:p.priceId,productId:p.productId,sha:p.sha,size:p.size,version:p.version,files,legacy:p.legacy??[],tests:'verified stock, review, consent, mocked checkout/paid receipt, recovery, tamper/expiry/unpaid/invalid-file rejection'});
 console.log('VERIFIED',p.slug,files.length);
 fs.writeFileSync(join(out,'manifest.json'),JSON.stringify(manifest,null,2),{mode:0o600});
}
console.log('ALL_OFFER_QA_PASS',offers.length,Object.keys(manifest.files).length);

