import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {checkOperations} from '../../lib/phonics-live/operations.mjs';
import {checkSignature,SKU} from '../../lib/phonics-live/fulfillment.mjs';
import {noticeKey} from '../../lib/phonics-live/order-outbox.mjs';
import {PRICE_ID,PRODUCT_ID,ORIGIN} from '../../lib/phonics-live/seller-policy.mjs';
const now=()=>1797333200000;
const stripeKey='rk_live_'+'OnlyMockForContract123456', hookKey='whsec_'+'OnlyMockForContract123456';
const idA='cs_live_ReadyMockOrder123456', idB='cs_live_LostMockOrder123456';
const fixture={id:idA,livemode:true,metadata:{sku:SKU},amount_total:224,currency:'gbp',status:'complete',payment_status:'paid'};
const seen=[], outbox=[];
let blockedPrice=false;
const file=process.env.QA_PAID_PDF?await readFile(process.env.QA_PAID_PDF):Buffer.alloc(10);
const run=(noKey=false)=>checkOperations({
 now,env:k=>noKey?null:k==='STRIPE_PHONICS_LIVE_KEY'?stripeKey:hookKey,
 store:{pdf:async()=>file,notice:async k=>{outbox.push(k);return k===noticeKey(idA)?{state:'accepted'}:null;}},
 fetcher:async(url,req)=>{
  seen.push([url,req.method]);
  if(url.startsWith(ORIGIN)){
   assert.equal(req.body.includes('cs_live_'),false);
   assert.ok(checkSignature(req.body,req.headers['stripe-signature'],hookKey,now()));
   return Response.json({result:'not-ours'});
  }
  assert.equal(req.method,'GET');
  assert.equal(req.headers.Authorization,'Bearer '+stripeKey);
  if(url.endsWith(PRICE_ID))return blockedPrice?new Response(null,{status:403}):Response.json({id:PRICE_ID,product:PRODUCT_ID,livemode:true,active:true,type:'one_time',currency:'gbp',unit_amount:224});
  if(url.includes('starting_after='))return Response.json({has_more:false,data:[{...fixture,id:idB}]});
  return Response.json({has_more:true,data:[fixture,{...fixture,id:'cs_live_UnrelatedMock123456',metadata:{sku:'different'}},{...fixture,id:'cs_live_UnpaidMock123456',payment_status:'unpaid'}]});
 }});
const a=await run();
assert.deepEqual(a,{price:true,pdf:process.env.QA_PAID_PDF!==undefined,signature:true,fulfilled:1,needsAttention:1,complete:true});
assert.deepEqual(outbox,[noticeKey(idA),noticeKey(idB)]);
assert.equal(seen.filter(([,m])=>m==='POST').length,1);
blockedPrice=true;
assert.equal((await run()).price,false);
assert.equal((await run(true)).complete,false);
console.log('Price, original PDF, signed no-op and missing receipt operations checks passed.');
