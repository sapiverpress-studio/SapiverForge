import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync,existsSync} from 'node:fs';
import {DIRECT_PACKS} from '../lib/phonics-live/pack-catalog.mjs';
import {ORIGIN,packPage,packRoute,verifyStock} from '../lib/phonics-live/seller-policy.mjs';

const {SITE,BASELINE,NETLIFY_AUTH_TOKEN}=process.env;
const host='https://api.netlify.com/api/v1';
const api=async(path,method='GET')=>{
 const r=await fetch(host+path,{method,headers:{Authorization:'Bearer '+NETLIFY_AUTH_TOKEN},redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error('Netlify HTTP '+r.status);
 return r.json();
};
const req=(path,init={})=>fetch(ORIGIN+path,{redirect:'manual',signal:AbortSignal.timeout(35000),...init});
const paths=['/','/shop/phonics/privacy/','/puzzles/','/shop/marketplaces/','/daily-brief/intelligence/2026-12-14/','/podcast/episodes/2026-12-14-daily-intelligence.mp3'];
const prod=()=>api('/sites/'+SITE);
const digest=b=>createHash('sha256').update(b).digest('hex');
const bytes=r=>r.arrayBuffer().then(Buffer.from);
const unchanged=()=>Promise.all(paths.map(async path=>{
 const r=await req(path);assert.ok(r.ok,'Unchanged page missing: '+path);return digest(await bytes(r));
}));
const scope=readFileSync('public/shop/index.html','utf8');
const all=Object.values(DIRECT_PACKS);
assert.equal(all.length,19);
assert.equal(new Set(all.map(p=>p.sku)).size,19);
assert.equal(new Set(all.map(p=>p.productId)).size,19);
assert.equal(all.filter(p=>p.phonicsBundle).length,1);
assert.equal(all.find(p=>p.phonicsBundle).pence,749);
assert.equal(all.filter(p=>!p.files&&p.pence===224).length,4);
assert.equal(all.filter(p=>p.bundle&&p.pence===359).length,9);
assert.equal(all.filter(p=>p.files&&!p.bundle&&!p.phonicsBundle&&p.pence===179).length,5);
assert.match(scope,/COMING SOON · STORYBOOKS/);
assert.match(scope,/The Curtain Won’t Wait/);
assert.match(scope,/£1\.47/);
const readPage=p=>readFileSync('public'+p+'index.html','utf8');
for(const pack of all){
 const page=packPage(pack);
 assert.ok(scope.includes('href="'+page+'"'), 'Missing shop link for '+pack.slug);
 const html=readPage(page);
 assert.ok(html.includes('£'+(pack.pence/100).toFixed(2)),'Wrong visible price: '+pack.slug);
 assert.ok(html.includes('action=review&amp;pack='+pack.slug),'Wrong visible buy link: '+pack.slug);
 assert.ok(!/href="[^"]+\.(?:pdf|zip)(?:[?#]|")/i.test(html),'Paid file link present in public HTML');
 for(const [,path] of html.matchAll(/\bsrc="(\/shop\/[^"]+)"/g))assert.ok(existsSync('public'+path),'Image missing: '+path);
}
for(const [,path] of scope.matchAll(/\bsrc="(\/shop\/[^"]+)"/g))assert.ok(existsSync('public'+path),'Shop image missing: '+path);
const {getStore}=await import('@netlify/blobs');
const store=getStore({name:'private-phonics-downloads',siteID:SITE,token:NETLIFY_AUTH_TOKEN,consistency:'strong'});
const seen=new Map();
const fileHashes=new Map();
for(const pack of all) {
 // The bundle shares the same private four files. Verify their bytes once.
 for(const part of (pack.files??[{key:pack.slug+'-'+pack.sha+'.pdf',size:pack.size,sha:pack.sha}])){
  if(seen.has(part.key)){
   assert.deepEqual(seen.get(part.key),[part.size,part.sha]);continue;
  }
  const buffer=await store.get(part.key,{type:'arrayBuffer'});
  assert.ok(buffer&&buffer.byteLength===part.size,pack.slug+' is missing an exact delivery file');
  assert.equal(digest(Buffer.from(buffer)),part.sha,pack.slug+' file hash mismatch');
  seen.set(part.key,[part.size,part.sha]);
 }
 if(pack.files){
  assert.equal(pack.size,pack.files.reduce((sum,f)=>sum+f.size,0));
  assert.equal(digest(JSON.stringify(pack.files)),pack.sha);
 }
}
console.log('Preflight verified 19 listings and '+seen.size+' exact unique private delivery files.');
const liveBaseline=await api('/deploys/'+BASELINE);
const before=await unchanged();
assert.equal((await prod()).published_deploy.id,BASELINE,'Production moved. No deploy attempted.');
const output=execFileSync('npx',['--yes','netlify-cli@27.5.2','deploy','--prod','--no-build','--dir=public','--site='+SITE,'--json','--message=Release all 18 Hen and Bea packs and the SATPIN bundle together'],{encoding:'utf8',timeout:480000});
const next=JSON.parse(output).deploy_id;
assert.match(next,/^[a-f0-9]{24}$/);
const fnNames=d=>d.available_functions.map(f=>f.n).sort();
async function checkPack(pack){
 const live=await req(packPage(pack));
 assert.ok(live.ok,pack.slug+' product page missing');
 const liveBody=await live.text();
 assert.ok(liveBody.includes('£'+(pack.pence/100).toFixed(2)),pack.slug+' product price wrong');
 assert.ok(liveBody.includes('action=review&amp;pack='+pack.slug),pack.slug+' buy link points elsewhere');
 const ready=await req(packRoute(pack,'status'));
 assert.equal(ready.status,200,pack.slug+' status endpoint unavailable');
 assert.deepEqual(await ready.json(),{ready:true});
 const review=await req(packRoute(pack,'review'));
 assert.equal(review.status,200,pack.slug+' review unavailable');
 assert.equal(review.headers.get('referrer-policy'),'same-origin');
 const doc=await review.text();
 const cookie=review.headers.get('set-cookie')?.split(';')[0];
 const csrf=doc.match(/name="csrf" value="([^"]+)"/)?.[1];
 const version=doc.match(/name="terms_version" value="([^"]+)"/)?.[1];
 assert.ok(cookie&&csrf&&version===pack.version&&doc.includes('£'+(pack.pence/100).toFixed(2)+' total'));
 const checkout=await req(packRoute(pack,'start'),{method:'POST',headers:{Origin:ORIGIN,Cookie:cookie,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({csrf,terms_version:version,instant_download:'yes'})});
 // Never enter a payment method or submit a payment. Confirm the hosted handoff only.
 assert.equal(checkout.status,303,pack.slug+' did not reach the hosted checkout');
 const loc=new URL(checkout.headers.get('location'));
 assert.equal(loc.origin,'https://checkout.stripe.com');
 console.log('Hosted checkout verified: '+pack.slug);
}
try{
 assert.equal((await prod()).published_deploy.id,next);
 const got=await api('/deploys/'+next);
 assert.deepEqual(fnNames(got),fnNames(liveBaseline).filter(name=>name!=='phonics-stock-import'));
 assert.deepEqual(await unchanged(),before,'Unrelated public content changed');
 const shop=await req('/shop/');
 assert.ok(shop.ok);
 const publicShop=await shop.text();
 assert.match(publicShop,/Complete SATPIN Phonics Bundle/);
 assert.match(publicShop,/COMING SOON · STORYBOOKS/);
 const invalid=await req('/api/phonics-live?action=webhook',{method:'POST',body:'{}'});
 assert.equal(invalid.status,400);
 const blocked=await req('/api/phonics-live?action=download&pack=complete-satpin-bundle&file=1&session_id=cs_live_VerificationFake');
 assert.equal(blocked.status,403);
 const importer=await req('/api/phonics-direct-stock-import?pack=first-sounds&part=0',{method:'POST',body:''});
 assert.ok([404,405].includes(importer.status),'Unexpected private importer route');
 for(let i=0;i<all.length;i+=3)await Promise.all(all.slice(i,i+3).map(checkPack));
 console.log('SHOP_RELEASE_VERIFIED '+next+'; all 19 checkout routes confirmed, no charges placed.');
}catch(e){
 if((await prod()).published_deploy.id===next){
  await api('/sites/'+SITE+'/deploys/'+BASELINE+'/restore','POST');
  assert.equal((await prod()).published_deploy.id,BASELINE);
  console.error('Restored original production after a release check failed.');
 }
 throw e;
}
