import assert from 'node:assert/strict';
import fs from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {spawnSync,execFileSync} from 'node:child_process';
import {apply,hash,replacements} from './apply.mjs';
import {updatePackDescriptions} from './mark-single-pdf.mjs';
const pro=resolve(process.argv[2]);
const src=dirname(fileURLToPath(import.meta.url));
const site='47bda30e-4698-4cf5-bcd4-d59785e1f399',base='6b28ca21c694ec2e32dbd0cc';
const token=process.env.NETLIFY_AUTH_TOKEN;
assert.ok(token);
const confirm=async()=>storageRetry('Live baseline check',async()=>{
 // Open a fresh HTTPS connection; the conversion can outlive a pooled socket.
 const check=spawnSync('curl',['--silent','--show-error','--fail','--max-time','15','--header','@-','https://api.netlify.com/api/v1/sites/'+site],{input:'Authorization: Bearer '+token+'\n',encoding:'utf8',timeout:17000,maxBuffer:2_000_000});
 if(check.error||check.status!==0)throw new Error('Could not verify the live site: curl '+check.status,{cause:check.error});
 assert.equal(JSON.parse(check.stdout).published_deploy?.id,base,'Production baseline changed');
});
await confirm();
const req=createRequire(join(pro,'package.json'));
const {getStore}=await import(pathToFileURL(req.resolve('@netlify/blobs')).href);
const stock=getStore({siteID:site,token,consistency:'strong',name:'private-phonics-downloads'});
const audit=getStore({siteID:site,token,consistency:'strong',name:'shop-release-private'});
const root=join(pro,'lib/phonics-live');
const {DIRECT_PACKS:P}=await import(pathToFileURL(join(root,'pack-catalog.mjs')).href);
assert.equal(P.length,70);const map=new Map(P.map(p=>[p.slug,p]));
console.log('Direct checkout metadata', P.map(p=>[p.slug,!!p.bundle,p.files?.length??0,p.baseActivitySlug??'']).flatMap(x=>[x.join(':')]).join(' '));
const old=[...new Set(P.filter(p=>p.files&&!p.phonicsBundle&&fs.existsSync(join(pro,'public/shop/activity',p.baseActivitySlug??p.slug,'index.html'))).map(p=>p.baseActivitySlug??p.slug))].filter(s=>s!=='make-a-kite').sort();
assert.equal(old.length,17,old.join(', '));
const titles=Object.fromEntries(old.map(slug=>[slug,map.get(slug)]));
const safe=f=>assert.ok(f.key.match(/^[a-z0-9._-]+$/i)&&Number.isInteger(f.size)&&f.size>0&&f.size<20_000_000&&/^[a-f0-9]{64}$/.test(f.sha));
const checked=async f=>{safe(f);const b=await stock.get(f.key,{type:'arrayBuffer'});assert.ok(b,f.key.split(/-[a-f0-9]{64}/)[0]);const v=Buffer.from(b);assert.equal(v.length,f.size);assert.equal(hash(v),f.sha);return v;};
async function storageRetry(label,fn){
 for(let attempt=1;;attempt++){
  try{return await fn();}
  catch(e){
   if(attempt===5||e instanceof assert.AssertionError)throw new Error(label+' failed after '+attempt+' attempt(s): '+(e.cause?.code??e.code??e.name),{cause:e});
   console.log(label+' retry '+attempt+': '+(e.cause?.code??e.code??e.name));
   await new Promise(resolve=>setTimeout(resolve,500*2**attempt));
  }
 }
}

const source='8b7fea265f6b7ea132b6dc50fc1532f2e4a396a7';
const origin='https://suite.sapiverpress.co.uk';
const manifest=await storageRetry('Prepared stock manifest',()=>audit.get('activity-single-pdf/'+base+'/'+source+'.json',{type:'json'}));
assert.equal(manifest.sourceCommit,source);
const {stats,editions,changes}=manifest;
assert.equal(stats.base,base);
assert.equal(stats.maxMse,3.3697);
assert.equal(stats.bytes,761419038);
assert.equal(stats.copyUpdated,16);
assert.equal(stats.editions,41);
assert.equal(stats.titles,17);
assert.equal(stats.offers,30);
assert.deepEqual(Object.keys(editions).sort(),old);
const guides={};
for(const [slug,p] of Object.entries(titles)){
 assert.deepEqual(Object.keys(editions[slug]).sort(),p.bundle?['4-5','5-6','6-7']:['5-6']);
 const extra=p.files.filter(f=>f.kind==='pdf'&&/start.here|parent.guide|print.guide/i.test(f.name));
 if(extra.length)guides[slug]=extra;
}
assert.deepEqual(Object.keys(guides),stats.guideTitles);
assert.deepEqual(replacements(P,editions,guides),changes);
let checkedCount=0;
for(const [slug,ages] of Object.entries(editions))for(const [age,g] of Object.entries(ages)){
 assert.equal(g.pageCount,41);assert.ok(g.worstMse<=stats.maxMse);
 const f=g.file;assert.equal(f.kind,'pdf');assert.ok(f.size<19_500_000);assert.ok(f.key.startsWith(slug+'-ages-'+age+'-complete-'));
 const b=await storageRetry('Verify '+slug+' '+age,()=>checked(f));
 assert.equal(b.subarray(0,5).toString(),'%PDF-');checkedCount++;
}
assert.equal(checkedCount,41);
for(const f of Object.values(guides).flat())await storageRetry('Verify existing guide',()=>checked(f));
apply(pro,changes);
const downloads=updatePackDescriptions(join(pro,'public'),editions,guides);
assert.equal(downloads.length,stats.copyUpdated);
const fresh=(path)=>import(pathToFileURL(join(root,path)).href+'?release');
const {DIRECT_PACKS:NP}=await fresh('pack-catalog.mjs');
const {packFileLimit,packPage,packFileIndex,deliveryPackForOrder,packFiles,packFormat}=await fresh('seller-policy.mjs');
assert.equal(NP.length,70);
for(const [i,n] of NP.entries()){
 const p=P[i];
 for(const k of ['name','slug','sku','pence','priceId','productId'])assert.equal(n[k],p[k]);
 if(!changes[n.slug]){assert.deepEqual(n,p);continue;}
 assert.ok(fs.existsSync(join(pro,'public',packPage(n),'index.html')),n.slug);
 const historical=deliveryPackForOrder(n,{terms_version:p.version,asset_sha256:p.sha});
 assert.deepEqual(packFiles(historical),p.files);
 assert.equal(deliveryPackForOrder(n,{terms_version:p.version,asset_sha256:n.sha}),n);
 assert.ok(n.files.length<=packFileLimit(n));
 n.files.forEach((_,k)=>assert.equal(packFileIndex(n,n.files,new URLSearchParams('file='+(k+1))),k));
 assert.ok(packFormat(n).includes('PDF'));
}
// Use a fresh Node process so the original catalog imports cannot be cached.
execFileSync(process.execPath,[join(src,'receipt-replay.mjs'),pro],{input:JSON.stringify([map.get('float-or-sink'),map.get('robot-building'),map.get('float-or-sink-ages-4-5')]),stdio:['pipe','inherit','inherit'],timeout:180000});
console.log('PREDEPLOY_APPROVED_ACTIVITY_STOCK_AND_RECEIPTS_VERIFIED '+checkedCount+' files; '+Object.keys(changes).length+' offer mappings');
const keep=['/shop/','/shop/activity-packs/','/shop/books/','/shop/phonics-packs/','/shop/accessories/','/shop/for-grown-ups/','/shop/merch/library-bag/','/shop/activity/make-a-kite/'];
const html=async p=>storageRetry('Public GET '+p,async()=>{
 const r=await fetch(origin+p,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(25000),headers:{Connection:'close'}});
 if(!r.ok)throw new Error('HTTP '+r.status);return await r.text();
});
const before=await Promise.all(keep.map(async p=>hash(await html(p))));
for(const path of keep)assert.ok(fs.existsSync(join(pro,'public',path,'index.html')));
const deployMeta=async id=>storageRetry('Deploy metadata',async()=>{
 const r=await fetch('https://api.netlify.com/api/v1/deploys/'+id,{headers:{Authorization:'Bearer '+token,Connection:'close'},redirect:'error',signal:AbortSignal.timeout(25000)});
 if(!r.ok)throw new Error('HTTP '+r.status);return await r.json();
});
const functions=x=>x.available_functions.map(f=>f.n+':'+f.r).sort();
const expectedFunctions=functions(await deployMeta(base));
await confirm();
console.log('ACTIVITY_SINGLE_PDF_PRODUCTION_DEPLOY_STARTING');
const raw=execFileSync('npx',['--yes','netlify-cli@27.5.2','deploy','--prod','--no-build','--dir=public','--site='+site,'--json','--message=Hen and Bea single PDF activity packs'],{cwd:pro,encoding:'utf8',maxBuffer:4_000_000,timeout:600_000});
const deployed=JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1)).deploy_id;
assert.match(deployed,/^[a-f0-9]{24}$/);assert.notEqual(deployed,base);
console.log('ACTIVITY_SINGLE_PDF_DEPLOY_CREATED '+deployed);
assert.deepEqual(functions(await deployMeta(deployed)),expectedFunctions);
assert.deepEqual(await Promise.all(keep.map(async p=>hash(await html(p)))),before);
for(const slug of downloads){
 const p='/shop/activity/'+slug+'/';
 assert.equal(hash(await html(p)),hash(fs.readFileSync(join(pro,'public',p,'index.html'))),p);
}
const status=async slug=>assert.deepEqual(JSON.parse(await html('/api/phonics-live?action=status&pack='+slug)),{ready:true},slug);
const selected=NP.filter(p=>changes[p.slug]);
for(let i=0;i<selected.length;i+=4)await Promise.all(selected.slice(i,i+4).map(async p=>{
 await status(p.slug);
 const h=await html('/api/phonics-live?action=review&pack='+p.slug);
 assert.ok(h.includes('£'+(p.pence/100).toFixed(2))&&h.includes('instant_download')&&h.includes(packPage(p))&&h.includes(packFormat(p)),p.slug);
}));
for(const s of ['first-sounds','complete-satpin-bundle','music-house-bundle','make-a-kite','dinosaur-dig-ages-4-5'])await status(s);
const refused=await fetch(origin+'/api/phonics-live?action=download&pack=float-or-sink&file=1',{redirect:'error',signal:AbortSignal.timeout(20000)});
assert.equal(refused.status,403);
const end=spawnSync('curl',['--silent','--show-error','--fail','--max-time','15','--header','@-','https://api.netlify.com/api/v1/sites/'+site],{input:'Authorization: Bearer '+token+'\n',encoding:'utf8',timeout:17000,maxBuffer:2_000_000});
assert.equal(end.status,0);
assert.equal(JSON.parse(end.stdout).published_deploy?.id,deployed);
console.log('ACTIVITY_SINGLE_PDF_LIVE_VERIFIED '+deployed+' 17 titles, 41 editions, 30 updated offers');
