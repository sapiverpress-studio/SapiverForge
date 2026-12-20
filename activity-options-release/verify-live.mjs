import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
const [out,publicRoot='public']=process.argv.slice(2);
const origin='https://suite.sapiverpress.co.uk', site='47bda30e-4698-4cf5-bcd4-d59785e1f399',base='6b26c14141e1536c6c74c19a';
const token=process.env.NETLIFY_AUTH_TOKEN;
assert.equal(process.env.ENABLE_APPROVED_AGE_RELEASE,'individual-ages-199-keep-live-bundles');
assert.ok(token&&out);
const offers=JSON.parse(fs.readFileSync(out,'utf8'));
assert.equal(offers.length,33);
const dir=resolve(publicRoot);
let published;
const H=x=>createHash('sha256').update(x).digest('hex');
async function net(path,method='GET'){
 const r=await fetch('https://api.netlify.com/api/v1'+path,{method,headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(45000)});
 assert.ok(r.ok,'Netlify HTTP '+r.status);return r.json();
}
const live=async()=>(await net('/sites/'+site)).published_deploy?.id;
const req=async(path,opts={})=>fetch(origin+path,{cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(60000),...opts});
async function html(p){const r=await req(p);assert.equal(r.status,200,p);return r.text();}
const keep=['/shop/','/shop/books/','/shop/books/music-house-bundle/','/shop/phonics-packs/','/shop/for-grown-ups/','/shop/accessories/','/shop/merch/library-bag/'];
const stock=async s=>{const r=await req('/api/phonics-live?action=status&pack='+s);assert.equal(r.status,200,s);assert.deepEqual(await r.json(),{ready:true},s);};
async function validatePublished(){
 const liveData=await net('/deploys/'+published);
 assert.equal(liveData.state,'ready');
 const old=await net('/deploys/'+base);
 const signature=d=>(d.available_functions??[]).map(f=>f.n+':'+f.r).sort();
 assert.equal(signature(old).length,19);assert.deepEqual(signature(liveData),signature(old));

 for(const p of keep)assert.equal(H(await html(p)),H(fs.readFileSync(join(dir,p,'index.html'))),p);
 const shelf=await html('/shop/activity-packs/');
 assert.equal(H(shelf),H(fs.readFileSync(join(dir,'shop/activity-packs/index.html'))));
 const ids=new Set(offers.map(o=>o.baseActivitySlug));
 for(const slug of ids){
  const p='/shop/activity/'+slug+'/';
  const raw=await html(p);
  assert.equal(H(raw),H(fs.readFileSync(join(dir,p,'index.html'))));
  assert.equal((shelf.match(new RegExp('href="/shop/activity/'+slug+'/"','g'))??[]).length,1);
  assert.match(raw,/Choose an edition/);
  for(const age of offers.filter(x=>x.baseActivitySlug===slug))assert.ok(raw.includes('action=review&amp;pack='+age.slug+'"'));
 }
 for(const name of ['dinosaur-dig','woodland-tracks','float-or-sink']){
  const raw=await html('/shop/activity/'+name+'/');
  assert.equal((raw.match(/alt="[^"]+ worksheet sample"/g)??[]).length,16);
  const img=await req('/shop/activity/'+name+'/samples/maze.webp');
  assert.equal(img.status,200);assert.match(img.headers.get('content-type'),/image\/webp/);
 }
 for(let i=0;i<offers.length;i+=4)await Promise.all(offers.slice(i,i+4).map(async o=>{
  const review=await html('/api/phonics-live?action=review&pack='+o.slug);
  assert.match(review,/£1\.99/);assert.match(review,/instant_download/);assert.ok(review.includes('ages '+o.ageBand.replace('-','–')));
  assert.ok(review.includes('/shop/activity/'+o.baseActivitySlug+'/'));
  await stock(o.slug);
 }));
 for(const slug of ['first-sounds','dinosaur-dig','float-or-sink','woodland-tracks','post-a-letter','music-house-bundle','musical-trip-to-the-zoo'])await stock(slug);
 const bag=await req('/api/library-bag?action=status');assert.equal(bag.status,200);assert.deepEqual(await bag.json(),{result:'ready'});
 assert.equal(await live(),published);
}
assert.equal(await live(),base,'The live shop baseline changed; stop without deployment');
try{
 const raw=execFileSync('npx',['--yes','netlify-cli@27.5.2','deploy','--prod','--no-build','--dir=public','--site='+site,'--json','--message=Activity packs: age choices, shelf layout and previews'],{encoding:'utf8',maxBuffer:4000000,timeout:600000});
 const d=JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1));
 published=d.deploy_id;assert.match(published,/^[0-9a-f]{24}$/);assert.notEqual(published,base);
 console.log('ACTIVITY_SHOP_DEPLOY_CREATED '+published);
 await validatePublished();
 console.log('ACTIVITY_33_SINGLE_AGE_OFFERS_LIVE_VERIFIED '+published);
}catch(e){
 if(published&&await live()===published){
  await net('/sites/'+site+'/deploys/'+base+'/restore','POST');assert.equal(await live(),base);
  console.error('Restored previous shop after verification failed.');
 }
 throw e;
}
