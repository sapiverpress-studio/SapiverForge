import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {checkoutHandler} from '../netlify/functions/phonics-checkout.mjs';

const accessCode='1'.repeat(24);
const cfg={PHONICS_TEST_ACCESS_HASH:createHash('sha256').update(accessCode).digest('hex'),STRIPE_PHONICS_TEST_KEY:'sk_test_unit',STRIPE_PHONICS_TEST_PRICE:'price_Unit',PHONICS_TEST_GATED_CHECKOUT:'true',PHONICS_TEST_ORIGIN:'https://preview.example',PHONICS_TEST_BLOB_KEY:'first-sounds-'+'b'.repeat(64)+'.pdf'};
const secret='a'.repeat(64), id='cs_test_ValidID1234567', product='hen-bea-first-sounds-a4-v1';
const meta={product,asset:cfg.PHONICS_TEST_BLOB_KEY,browser:createHash('sha256').update(secret).digest('hex')};
let paid=true, refund=0, disputed=false, hasAsset=true, wrongPrice=false, sessionLive=false, failed=false, downloads=0;
const fetcher=async (url,opts)=>{
 assert.match(url,/^https:\/\/api\.stripe\.com\//);
 if(failed) throw Error('network down');
 if(url.includes('/prices/')) return Response.json({livemode:false,active:true,currency:'gbp',unit_amount:wrongPrice?249:224,type:'one_time'});
 if(url.endsWith('/checkout/sessions')){
  assert.equal(opts.body.get('metadata[asset]'),cfg.PHONICS_TEST_BLOB_KEY);
  assert.equal(opts.body.get('line_items[0][price]'),cfg.STRIPE_PHONICS_TEST_PRICE);
  assert.equal(opts.body.get('success_url'),'https://preview.example/api/phonics-checkout?session_id={CHECKOUT_SESSION_ID}');
  return Response.json({livemode:false,url:'https://checkout.stripe.com/c/pay/valid'});
 }
 if(url.includes('payment_intents')) return Response.json({livemode:false,status:'succeeded',currency:'gbp',amount_received:224,latest_charge:{paid:true,amount_refunded:refund,disputed}});
 return Response.json({id,livemode:sessionLive,mode:'payment',status:'complete',payment_status:paid?'paid':'unpaid',currency:'gbp',amount_total:224,metadata:meta,payment_intent:'pi_Unit'});
};
const openFile=async (key,{metadataOnly})=>{
 assert.equal(key,cfg.PHONICS_TEST_BLOB_KEY);
 if(!hasAsset) return null;
 if(metadataOnly) return {metadata:{}};
 downloads++;
 return {data:new Blob(['%PDF-test-only']).stream()};
};
const run=checkoutHandler({env:n=>cfg[n],fetcher,openFile,nonce:()=>secret});
const request=(path='',{method='GET',body,cookie=true,origin=cfg.PHONICS_TEST_ORIGIN}={})=>new Request(cfg.PHONICS_TEST_ORIGIN+'/api/phonics-checkout'+path,{
 method,body,headers:{...(body?{'content-type':'application/x-www-form-urlencoded',origin}:{}),...(cookie?{cookie:'__Host-sapiver_phonics_test='+secret}:{})}
});
const start=o=>request('',{method:'POST',body:'action=start&test_code='+accessCode,...o});
const download=o=>request('',{method:'POST',body:'action=download&session_id='+id,...o});
assert.deepEqual(await (await run(request('?action=status'))).json(),{ready:true,mode:'test'});
assert.equal((await run(new Request('https://sapiverpress.example/api/phonics-checkout?action=status')).then(r=>r.json())).ready,false);
assert.match(await (await run(request('?action=access'))).text(), /Continue to Stripe test checkout/);
assert.equal((await run(start({body:'action=start'}))).status,403);
assert.equal((await run(start({body:'action=start&test_code='+'3'.repeat(24)}))).status,403);
assert.equal((await run(request('?action=access'))).headers.get('referrer-policy'),'same-origin');
assert.equal((await run(start({origin:'null'}))).status,403);
const created=await run(start());
assert.equal(created.status,303);
assert.equal(created.headers.get('location'),'https://checkout.stripe.com/c/pay/valid');
assert.match(created.headers.get('set-cookie'),/Secure; HttpOnly; SameSite=Lax/);
assert.equal((await run(start({origin:'https://elsewhere.example'}))).status,403);
assert.equal((await run(download({cookie:false}))).status,403);
paid=false; assert.equal((await run(download())).status,403); paid=true;
refund=224; assert.equal((await run(download())).status,403); refund=0;
disputed=true; assert.equal((await run(download())).status,403); disputed=false;
sessionLive=true; assert.equal((await run(download())).status,403); sessionLive=false;
meta.browser='e'.repeat(64); assert.equal((await run(download())).status,403); meta.browser=createHash('sha256').update(secret).digest('hex');
hasAsset=false; assert.equal((await run(start())).status,503); hasAsset=true;
wrongPrice=true; assert.equal((await run(start())).status,502); wrongPrice=false;
failed=true; assert.equal((await run(start())).status,502); failed=false;
assert.equal(downloads,0);
assert.match(await (await run(request('?session_id='+id))).text(),/Test payment confirmed/);
const result=await run(download());
assert.equal(result.headers.get('content-type'),'application/pdf');
assert.equal(result.headers.get('cache-control'),'private, no-store');
assert.equal(await result.text(),'%PDF-test-only');
assert.equal(downloads,1);
cfg.STRIPE_PHONICS_TEST_KEY='sk_live_donotuse';
assert.equal((await run(start())).status,503);
const html=await readFile(new URL('../public/shop/phonics/index.html',import.meta.url),'utf8');
assert.equal((html.match(/data:image\/webp;base64,/g)||[]).length,6);
assert.equal((html.match(/class="sample"/g)||[]).length,5);
assert.match(html,/MEET MISS PITCH/);
assert.match(html,/noindex/);
assert.match(html,/id="test-checkout" hidden/);
assert.match(html,/free activities/);
assert.doesNotMatch(html, /drive\.google|stripe\.com\/c\/pay/);
console.log('Checkout security boundaries and product-page checks passed.');
