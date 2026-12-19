import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve,join} from 'node:path';
import {getStore} from '@netlify/blobs';
const base='6b265267ddaa2c55b9fce685',site='47bda30e-4698-4cf5-bcd4-d59785e1f399',root=resolve(process.argv[2]), origin='https://suite.sapiverpress.co.uk';
const token=process.env.NETLIFY_AUTH_TOKEN;assert.ok(token);
const H=x=>createHash('sha256').update(x).digest('hex');
const M=JSON.parse(readFileSync(join(root,'stock.json'),'utf8'));
assert.equal(M.packs.length,3);
async function api(p,method='GET'){
 const x=await fetch('https://api.netlify.com/api/v1'+p,{method,headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(40_000)});
 assert.ok(x.ok,'Netlify HTTP '+x.status);return x.json();
}
const state=async()=>(await api('/sites/'+site)).published_deploy.id;
const get=async path=>{const r=await fetch(origin+path,{redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(30_000)});assert.equal(r.status,200,path);return Buffer.from(await r.arrayBuffer())};
const preserved=['/','/shop/','/shop/books/','/shop/for-grown-ups/','/shop/accessories/','/shop/merch/library-bag/','/shop/phonics-packs/','/shop/activity/dinosaur-dig/','/shop/activity/float-or-sink/','/shop/activity/woodland-tracks/','/shop/activity/robot-building/'];
const snap=async()=>Promise.all(preserved.map(async p=>H(await get(p))));
assert.equal(await state(),base);
const before=await snap(), baseMeta=await api('/deploys/'+base);
const {DIRECT_PACKS}=await import(join(process.cwd(),'lib/phonics-live/pack-catalog.mjs'));
const P=await import(join(process.cwd(),'lib/phonics-live/seller-policy.mjs'));
const stock=getStore({siteID:site,token,consistency:'strong',name:'private-phonics-downloads'});
const pending=M.packs.map(p=>({p,pack:DIRECT_PACKS.find(x=>x.slug===p.slug)}));
assert.ok(pending.every(x=>!!x.pack));
const check=async p=>assert.deepEqual(JSON.parse(await get('/api/phonics-live?action=status&pack='+p)),{ready:true});
for(const x of pending){
 assert.ok(x.pack.legacy.includes(x.p.pack_prior_sha));
 assert.ok(await P.verifyStock(x.pack,key=>stock.get(key,{type:'arrayBuffer'})));
 await check(x.pack.slug);
}
for(const a of M.assets){
 const b=readFileSync(join(process.cwd(),'public',a.output.slice(1)));
 assert.equal(H(b),a.new_sha);
 for(const [p] of a.rewrite??[]){
  assert.ok(readFileSync(join(process.cwd(),'public',p.slice(1)),'utf8').includes('src="'+a.output+'"'));
 }
}
assert.equal(await state(),base);
const args=['--yes','netlify-cli@27.5.2','deploy','--prod','--no-build','--dir=public','--site='+site,'--json','--message=Hen and Bea final three print corrections and companion preparation'];
const resp=execFileSync('npx',args,{encoding:'utf8',timeout:580000,stdio:['ignore','pipe','pipe']});
const id=JSON.parse(resp).deploy_id;assert.match(id,/^[a-f0-9]{24}$/);
console.log('FINAL_COLOUR_DEPLOY_CREATED '+id);
try{
 assert.equal(await state(),id);
 assert.deepEqual((await api('/deploys/'+id)).available_functions.map(f=>f.n).sort(),baseMeta.available_functions.map(f=>f.n).sort());
 assert.deepEqual(await snap(),before);
 for(const a of M.assets){
  assert.equal(H(await get(a.output)),a.new_sha);
  for(const [p] of a.rewrite??[]){
   const body=await get(p.replace(/index\.html$/,''));
   assert.ok(body.toString().includes('src="'+a.output+'"'));
  }
 }
 for(const {pack} of pending){
  await check(pack.slug);
  assert.ok((await get(P.packRoute(pack,'review'))).toString().includes(P.money(pack)+' total'));
 }
 for(const p of ['first-sounds','dinosaur-dig','float-or-sink','woodland-tracks','robot-building'])await check(p);
 assert.deepEqual(JSON.parse(await get('/api/library-bag?action=status')),{result:'ready'});
 console.log('FINAL_COLOUR_SWAP_LIVE_VERIFIED '+id+' '+pending.length+' existing direct-shop products no charges');
}catch(e){
 if(await state()===id){ await api('/sites/'+site+'/deploys/'+base+'/restore','POST'); assert.equal(await state(),base); }
 console.log('FINAL_COLOUR_ROLLBACK '+base);
 throw e;
}
try{
 await getStore({siteID:site,token,consistency:'strong',name:'phonics-listen-correction-staging'}).delete('final-colouring-20261219-v1');
}catch{console.warn('One-time key expires automatically');}
