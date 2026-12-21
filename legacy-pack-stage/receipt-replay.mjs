import assert from 'node:assert/strict';
import fs from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {hash} from './apply.mjs';
const [dir]=process.argv.slice(2).map(p=>resolve(p));
const root=join(dir,'lib/phonics-live');
const fresh=file=>import(pathToFileURL(join(root,file)).href);
const {DIRECT_PACKS:NP}=await fresh('pack-catalog.mjs');
const map=new Map(JSON.parse(fs.readFileSync(0,'utf8')).map(p=>[p.slug,p]));
const req=createRequire(join(dir,'package.json'));
const {getStore}=await import(pathToFileURL(req.resolve('@netlify/blobs')).href);
const siteID='47bda30e-4698-4cf5-bcd4-d59785e1f399',token=process.env.NETLIFY_AUTH_TOKEN;
const stock=getStore({siteID,token,consistency:'strong',name:'private-phonics-downloads'});
const origin='https://suite.sapiverpress.co.uk';
const remember=new Map();
const packs=[map.get('float-or-sink'),map.get('robot-building'),NP.find(p=>p.slug==='float-or-sink')];
for(const p of packs)for(const f of p.files){
 if(remember.has(f.key))continue;
 let b;
 for(let attempt=1;attempt<=4;attempt++){
  try{b=await stock.get(f.key,{type:'arrayBuffer'});break;}
  catch(e){if(attempt===4)throw e;await new Promise(r=>setTimeout(r,600*attempt));}
 }
 assert.ok(b);const v=Buffer.from(b);assert.equal(v.length,f.size);assert.equal(hash(v),f.sha);remember.set(f.key,v);
}
// Full checkout receipt and download handler tested with synthetic paid records and
// verified private files. Test fetch never reaches Stripe and never sends email.
const {liveHandler}=await fresh('phonics-live.mjs');
const {priceBinding,recoveryLink}=await fresh('fulfillment.mjs');
const browser='b'.repeat(64), secret='a'.repeat(64), terms='Synthetic paid receipt for release regression';
const id='cs_live_'+'A'.repeat(24), pi='pi_'+'B'.repeat(24);
const packBySlug=slug=>NP.find(x=>x.slug===slug);
async function receiptTest(slug,older,expectCount){
 const pack=packBySlug(slug), prior=map.get(slug), paid=older?prior:pack;
 assert.equal(paid.files.length,expectCount);
 const meta={terms_version:paid.version,asset_sha256:paid.sha,sku:pack.sku,instant_download:'yes',instant_download_at:new Date().toISOString(),terms_digest:hash(terms),browser_hash:hash(browser)};
 const priceId=paid.priceId??'price_FIXTUREEXAMPLE';
 const price={id:priceId,product:pack.productId,livemode:true,unit_amount:pack.pence,currency:'gbp',type:'one_time'};
 if(!paid.priceId)meta.price_binding=priceBinding(secret,paid,priceId,meta);
 const country={country:'GB'};
 const session={id,livemode:true,mode:'payment',status:'complete',payment_status:'paid',currency:'gbp',amount_total:pack.pence,payment_intent:pi,customer_details:{email:'buyer@example.com',address:country},metadata:meta,line_items:{has_more:false,data:[{quantity:1,price,amount_total:pack.pence,currency:'gbp'}]}};
 const payment={id:pi,livemode:true,currency:'gbp',amount:pack.pence,amount_received:pack.pence,capture_method:'manual',status:'succeeded',latest_charge:{payment_method_details:{type:'card'},billing_details:{address:country},paid:true,captured:true,amount_refunded:0,disputed:false}};
 const env=k=>({STRIPE_PHONICS_LIVE_KEY:'sk_'+'live_'+'Z'.repeat(24),STRIPE_PHONICS_LIVE_WEBHOOK_SECRET:'whsec_'+'T'.repeat(24),PHONICS_LIVE_RECOVERY_KEY:secret,PHONICS_LIVE_MAILERSEND_API_KEY:'mock-only',PHONICS_LIVE_FULFILLMENT_READY:'true',PHONICS_MULTI_PACK_CHECKOUT:'enabled',PHONICS_LIVE_CHECKOUT:'enabled'})[k];
 const fn=liveHandler({pack,env,makeStore:()=>({loadTerms:async x=>x===hash(terms)?terms:null,outbox:{read:async()=>null},readPdf:async key=>remember.get(key)??null}),fetcher:async (value,opts)=>{
  assert.equal(opts.method,'GET');const u=new URL(value);
  assert.equal(u.origin,'https://api.stripe.com');
  if(u.pathname==='/v1/checkout/sessions/'+id)return Response.json(session);
  if(u.pathname==='/v1/payment_intents/'+pi)return Response.json(payment);
  throw Error('Unexpected synthetic provider path');
 }});
 const baseUrl=origin+'/api/phonics-live?pack='+slug+'&session_id='+id;
 const headers={cookie:'__Host-phonics_live_order_'+slug+'='+browser};
 const receipt=await fn(new Request(baseUrl+'&action=receipt',{headers}));
 assert.equal(receipt.status,200,slug+' receipt '+older);
 const text=await receipt.text();assert.match(text,/Payment confirmed/);
 for(const [i,f] of paid.files.entries()){
  assert.ok(text.includes(f.name),slug+' file name');
  const path=baseUrl+'&action=download&file='+(i+1);
  const resp=await fn(new Request(path,{headers:{...headers,range:'bytes=0-7'}}));
  assert.equal(resp.status,206,slug+' download '+older+' #'+i);
  assert.equal(resp.headers.get('content-type'),f.kind==='zip'?'application/zip':'application/pdf');
  assert.deepEqual(Buffer.from(await resp.arrayBuffer()),remember.get(f.key).subarray(0,8));
 }
 const denied=await fn(new Request(baseUrl+'&action=download&file=1'));assert.equal(denied.status,403);
 const recovery=new URL(recoveryLink(id,secret,Date.now(),pack));
 const recovered=await fn(new Request(recovery,{method:'POST',headers:{origin,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({proof:recovery.hash.slice(1)})}));
 assert.equal(recovered.status,303);
}
await receiptTest('float-or-sink',true,6);
await receiptTest('float-or-sink',false,3);
await receiptTest('float-or-sink-ages-4-5',false,1);
await receiptTest('robot-building',true,5);
console.log('Historical ZIP and split receipts, complete PDF receipts, recovery and unauthorised denial passed');
