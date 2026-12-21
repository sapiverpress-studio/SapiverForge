import assert from 'node:assert/strict';
import fs from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
import {apply,hash,replacements} from './apply.mjs';
import {updatePackDescriptions} from './mark-single-pdf.mjs';
const [pro,tmp]=process.argv.slice(2).map(x=>resolve(x));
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
const plan={},guides={},records={};fs.mkdirSync(tmp,{recursive:true,mode:0o700});
for(const [slug,p] of Object.entries(titles)){
 assert.ok(p?.files?.length,slug);plan[slug]={};
 for(const a of p.bundle?['4-5','5-6','6-7']:['5-6']){
  const ageOffer=map.get(slug+'-ages-'+a);
  const files=ageOffer?.files??p.files;
  assert.ok(files?.length);plan[slug][a]={files,single:!!ageOffer||!p.bundle};
  for(const f of files) records[f.key]=f;
 }
 const extra=p.files.filter(f=>f.kind==='pdf'&&/start.here|parent.guide|print.guide/i.test(f.name));
 if(extra.length){assert.equal(extra.length,1,slug);guides[slug]=extra;records[extra[0].key]=extra[0];}
}
assert.equal(Object.values(plan).reduce((n,x)=>n+Object.keys(x).length,0),41);
const ord=Object.values(records);
for(let i=0;i<ord.length;i+=4)await Promise.all(ord.slice(i,i+4).map(async f=>fs.writeFileSync(join(tmp,f.key),await checked(f),{mode:0o600})));
console.log('Verified all '+ord.length+' candidate source files against live catalogue');
fs.writeFileSync(join(tmp,'plan.json'),JSON.stringify(plan));
const job=spawnSync('python3',[join(src,'convert.py'),tmp],{stdio:'inherit'});
assert.equal(job.status,0);
const editions=JSON.parse(fs.readFileSync(join(tmp,'outputs.json'),'utf8'));
assert.equal(Object.values(editions).reduce((n,x)=>n+Object.keys(x).length,0),41);
const changes=replacements(P,editions,guides);
assert.ok(Object.keys(changes).length>=17);
const stats={base,editions:41,titles:17,offers:Object.keys(changes).length,guideTitles:Object.keys(guides),maxMse:0,bytes:0};
for(const [title,values] of Object.entries(editions))for(const [age,g] of Object.entries(values)){
 const f=g.file;
 assert.ok(g.pageCount===41&&f.size<19_500_000);
 assert.ok(g.archiveExtraNames.every(n=>/read.?me|start.?here|print(ing)?.?(guide|tip|instruction)|licen[cs]e|manifest/i.test(n)),title+' includes additional material: '+g.archiveExtraNames.join(', '));
 stats.maxMse=Math.max(stats.maxMse,g.worstMse);stats.bytes+=f.size;
}
for(const g of Object.values(changes)){
 assert.equal(g.files.filter(f=>!(/start.here|parent.guide|print.guide/i.test(f.name))).length,g.files.length>1?3:1);
 assert.equal(g.sha,hash(JSON.stringify(g.files)));
}
apply(pro,changes);
stats.copyUpdated=updatePackDescriptions(join(pro,'public'),editions,guides).length;
const {DIRECT_PACKS:NP}=await import(pathToFileURL(join(root,'pack-catalog.mjs')).href+'?staged');
const {packFileLimit,packPage,packFileIndex,deliveryPackForOrder,packFiles}=await import(pathToFileURL(join(root,'seller-policy.mjs')).href+'?staged');
assert.equal(NP.length,70);
for(const [i,n] of NP.entries()){
 const p=P[i];
 for(const k of ['name','slug','sku','pence','priceId','productId'])assert.equal(n[k],p[k]);
 if(!changes[n.slug]){assert.deepEqual(n,p);continue;}
 assert.ok(fs.existsSync(join(pro,'public',packPage(n),'index.html')),n.slug);
 const old=deliveryPackForOrder(n,{terms_version:p.version,asset_sha256:p.sha});
 assert.equal(old.sha,p.sha);assert.equal(old.version,p.version);assert.deepEqual(packFiles(old),p.files);
 assert.equal(deliveryPackForOrder(n,{terms_version:p.version,asset_sha256:n.sha}),n);
 assert.ok(n.files.length<=packFileLimit(n));
 n.files.forEach((_,k)=>assert.equal(packFileIndex(n,n.files,new URLSearchParams('file='+(k+1))),k));
}
await confirm();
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
console.log('All '+stats.editions+' PDFs and '+stats.offers+' offer mappings passed; checking live baseline before private storage readback.');
await confirm();
console.log('Live baseline unchanged; starting private stock upload.');
let stored=0;
for(const [title,g] of Object.entries(editions))for(const [age,{file:f}] of Object.entries(g)){
 const bytes=fs.readFileSync(join(tmp,f.key));safe(f);assert.equal(hash(bytes),f.sha);
 await storageRetry('Private PDF '+title+' '+age,async()=>{
  const old=await stock.get(f.key,{type:'arrayBuffer'});
  if(!old)await stock.set(f.key,new Uint8Array(bytes),{onlyIfNew:true,metadata:{sha256:f.sha,contentType:'application/pdf'}});
  await checked(f);
 });
 stored++;
 if(stored%5===0||stored===stats.editions)console.log('Private PDF readback verified '+stored+'/'+stats.editions);
}
assert.equal(stored,stats.editions);
await confirm();
const manifest={stats,editions,changes,sourceCommit:process.env.GITHUB_SHA};
const manifestId='activity-single-pdf/'+base+'/'+process.env.GITHUB_SHA+'.json';
const body=JSON.stringify(manifest);
await storageRetry('Private release manifest',async()=>{
 const existing=await audit.get(manifestId,{type:'text'});
 if(existing===null)await audit.set(manifestId,body,{onlyIfNew:true});
 assert.equal(await audit.get(manifestId,{type:'text'}),body);
});
console.log('ACTIVITY_SINGLE_PDF_READY_NOT_DEPLOYED '+JSON.stringify(stats));
