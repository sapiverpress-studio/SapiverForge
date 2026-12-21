import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve,join,dirname} from 'node:path';
import {createRequire} from 'node:module';
const [runtime,privatePath,mode]=process.argv.slice(2);
assert.ok(['acquire','stock','activate','publish'].includes(mode));
const root=resolve(runtime), input=resolve(privatePath), src=dirname(fileURLToPath(import.meta.url));
const site='47bda30e-4698-4cf5-bcd4-d59785e1f399',account='68fe379a6eae166922e06395',base='6b277e66b59b0ab76eb61c49',origin='https://suite.sapiverpress.co.uk';
const stockKey='KITE_RELEASE_TRANSFER_20261221';
const H=x=>createHash('sha256').update(x).digest('hex');
const data=JSON.parse(fs.readFileSync(join(src,'data.json'),'utf8'));
const net=async(p,m='GET')=>{
 const r=await fetch('https://api.netlify.com/api/v1'+p,{method:m,headers:{Authorization:'Bearer '+process.env.NETLIFY_AUTH_TOKEN},redirect:'error',signal:AbortSignal.timeout(60000)});
 assert.ok(r.ok,'Netlify API error: '+r.status);return m==='DELETE'?null:r.json();
};
const live=async()=>(await net('/sites/'+site)).published_deploy?.id;
assert.ok(process.env.NETLIFY_AUTH_TOKEN);
assert.equal(await live(),base,'Shop baseline has changed; stopped.');
if(mode==='acquire'){
 fs.mkdirSync(input,{recursive:true,mode:0o700});
 const ep='/accounts/'+account+'/env/'+stockKey+'?site_id='+site;
 const env=await net(ep);
 const address=env.values?.find(v=>v.context==='dev')?.value;
 assert.ok(address&&address.startsWith('https://'),'Transfer reference unavailable. No stock written.');
 assert.match(new URL(address).hostname,/^sdmnt[a-z0-9]+\.oaiusercontent\.com$/);
 let bytes;
 try{const r=await fetch(address,{redirect:'follow',signal:AbortSignal.timeout(150000)});assert.ok(r.ok);bytes=Buffer.from(await r.arrayBuffer());}catch{throw Error('Private transfer could not be downloaded.');}
 assert.equal(H(bytes),data.zipSha);
 const filename=join(input,'transfer.zip');fs.writeFileSync(filename,bytes,{mode:0o600});
 await net(ep,'DELETE');
 console.log('KITE_TEMPORARY_PRIVATE_TRANSFER_VERIFIED');
 process.exit(0);
}

const {getStore}=await import(pathToFileURL(createRequire(join(root,'package.json')).resolve('@netlify/blobs')).href);
const stock=getStore({siteID:site,token:process.env.NETLIFY_AUTH_TOKEN,consistency:'strong',name:'private-phonics-downloads'});
const trusted=f=>({...f,key:'make-a-kite-'+f.age+'-part-'+f.part+'-'+f.sha+'.pdf',kind:'pdf',name:'Hen and Bea Make a Kite Ages '+f.age+' Part '+f.part+'.pdf'});
const descriptors=data.files.map(trusted);
if(mode==='stock'){
 fs.mkdirSync(input,{recursive:true,mode:0o700});
 for(const [i,d] of descriptors.entries()){
  const value=await stock.get(d.key,{type:'arrayBuffer'});assert.ok(value,'Verified private stock absent');
  const bytes=Buffer.from(value);assert.equal(bytes.length,d.size);assert.equal(H(bytes),d.sha);
  fs.writeFileSync(join(input,data.files[i].name),bytes,{mode:0o600});
 }
 for(const age of ['4-5','5-6','6-7']){
  let count=0;
  for(const f of data.files.filter(f=>f.age===age)){
   const p=join(input,f.name); const b=fs.readFileSync(p);assert.equal(b.length,f.size);assert.equal(H(b),f.sha);assert.ok(f.size<20000000);
   const info=execFileSync('pdfinfo',[p],{encoding:'utf8'});assert.match(info,/^Page size:.*\(A4\)/m);count+=Number(info.match(/^Pages:\s+(\d+)$/m)?.[1]);
  }
  assert.equal(count,41);
 }
 execFileSync('python3',[join(src,'page.py'),join(root,'public'),input],{stdio:'inherit'});
 for(const [i,f] of data.files.entries()){
  const g=descriptors[i];const old=await stock.get(g.key,{type:'arrayBuffer'});
  if(!old)await stock.set(g.key,fs.readFileSync(join(input,f.name)),{onlyIfNew:true,metadata:{sha256:g.sha,contentType:'application/pdf'}});
  const checked=await stock.get(g.key,{type:'arrayBuffer'});assert.ok(checked);assert.equal(H(Buffer.from(checked)),g.sha);
 }
 console.log('KITE_SIX_PRIVATE_PDFS_AND_PAGE_VERIFIED');
}
if(mode==='activate'){
 const checkout=join(root,'lib/phonics-live');
 const imported=await import(pathToFileURL(join(checkout,'pack-catalog.mjs')).href);
 const policyPath=join(checkout,'seller-policy.mjs');
 const oldPolicy=fs.readFileSync(policyPath,'utf8');
 const exact="'hen-bea-woodland-tracks-direct-v1']);";
 assert.equal(oldPolicy.split(exact).length,2);
 fs.writeFileSync(policyPath,oldPolicy.replace(exact,"'hen-bea-woodland-tracks-direct-v1','hen-bea-make-a-kite-direct-v1']);"));
 const policy=await import(pathToFileURL(join(checkout,'seller-policy.mjs')).href);
 assert.equal(imported.DIRECT_PACKS.length,66);
 for(const d of descriptors){const b=await stock.get(d.key,{type:'arrayBuffer'});assert.ok(b);assert.equal(H(Buffer.from(b)),d.sha);}
 const plan=[...['4-5','5-6','6-7'].map(age=>({slug:'make-a-kite-ages-'+age,age,pence:199})),{slug:'make-a-kite',age:null,pence:399}];
 const stripe=process.env.STRIPE_CATALOG_WRITE_KEY;assert.ok(stripe);
 async function stripeAPI(path,form,id){
  const headers={Authorization:'Bearer '+stripe};
  if(form){headers['Content-Type']='application/x-www-form-urlencoded';headers['Idempotency-Key']=id;}
  const r=await fetch('https://api.stripe.com/v1/'+path,{headers,method:form?'POST':'GET',body:form?new URLSearchParams(form):undefined,redirect:'error',signal:AbortSignal.timeout(30000)});
  if(r.status===404&&!form&&path.startsWith('products/'))return null;
  assert.ok(r.ok,'Stripe catalogue status '+r.status);return r.json();
 }
 await (async()=>{for(const p of plan){assert.ok(!imported.DIRECT_PACKS.some(x=>x.slug===p.slug));}})();
 const offers=[];
 for(const {slug,age,pence} of plan){
  const sku='hen-bea-'+slug+'-direct-v1',productId='prod_henbea_kite_'+H(sku).slice(0,23),name='Hen & Bea Make a Kite'+(age?' · Ages '+age.replace('-','–'):' · All Three Ages');
  const p=await stripeAPI('products/'+productId)??await stripeAPI('products',{id:productId,name,'metadata[sku]':sku},sku+'-product');
  assert.ok(p.active&&p.livemode&&p.id===productId&&p.metadata?.sku===sku&&p.name===name);
  const ps=await stripeAPI('prices?'+new URLSearchParams({product:productId,currency:'gbp',type:'one_time',active:'true',limit:'50'}));
  const match=x=>x.product===productId&&x.active&&x.livemode&&x.currency==='gbp'&&x.type==='one_time'&&x.unit_amount===pence&&!x.recurring&&!x.custom_unit_amount;
  assert.ok(!ps.has_more);const hits=ps.data.filter(match);assert.ok(hits.length<=1);
  const price=hits[0]??await stripeAPI('prices',{product:productId,currency:'gbp',unit_amount:String(pence),'metadata[sku]':sku},sku+'-'+pence);
  assert.ok(match(price)&&/^price_[A-Za-z0-9]+$/.test(price.id));
  const files=descriptors.filter(f=>!age||f.age===age).map(({name,key,size,kind,sha})=>({name,key,size,kind,sha}));
  const entry={name,slug,productId,priceId:price.id,pence,sku,bundle:!age,baseActivitySlug:'make-a-kite',...(age?{ageBand:age}:{}),legacy:[],legacyRoute:false,version:slug+'-2026-12-21-v1',size:files.reduce((n,f)=>n+f.size,0),sha:H(JSON.stringify(files)),files};
  assert.equal(policy.packPage(entry),'/shop/activity/make-a-kite/');
  const stockFiles=policy.packFiles(entry);
  assert.equal(stockFiles.length,age?2:6);
  for(let i=0;i<stockFiles.length;i++)assert.equal(policy.packFileIndex(entry,stockFiles,new URLSearchParams('file='+(i+1))),i);
  assert.equal(policy.packFileIndex(entry,stockFiles,new URLSearchParams('file='+(stockFiles.length+1))),-1);
  offers.push(entry);
 }
 fs.writeFileSync(join(checkout,'kite-catalog.mjs'),'export const KITE_OFFERS=Object.freeze('+JSON.stringify(offers,null,2)+'.map(Object.freeze));\n');
 const catalogue=join(checkout,'pack-catalog.mjs');
 const original=fs.readFileSync(catalogue,'utf8');
 assert.equal(original.split('...ACTIVITY_AGE_OFFERS]);').length,2);
 fs.writeFileSync(catalogue,"import {KITE_OFFERS} from './kite-catalog.mjs';\n"+original.replace('...ACTIVITY_AGE_OFFERS]);','...ACTIVITY_AGE_OFFERS,...KITE_OFFERS]);'));
 const adapter=join(root,'netlify/functions/phonics-live.mjs');const before=fs.readFileSync(adapter,'utf8');
 assert.equal(before.split('DIRECT_PACKS.length===66').length,2);fs.writeFileSync(adapter,before.replace('DIRECT_PACKS.length===66','DIRECT_PACKS.length===70'));
 fs.writeFileSync(join(input,'offers.json'),JSON.stringify(offers));
 console.log('KITE_4_OFFER_PRICES_AND_FILE_MAPPINGS_VERIFIED');
}
if(mode==='publish'){
 const offers=JSON.parse(fs.readFileSync(join(input,'offers.json'),'utf8'));assert.equal(offers.length,4);
 const {DIRECT_PACKS}=await import(pathToFileURL(join(root,'lib/phonics-live/pack-catalog.mjs')).href);
 assert.equal(DIRECT_PACKS.length,70);
 for(const k of ['slug','sku','productId','priceId']){const v=DIRECT_PACKS.map(p=>p[k]).filter(Boolean);assert.equal(new Set(v).size,v.length);}
 const dir=join(root,'public');
 const liveHTML=async p=>{const r=await fetch(origin+p,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(30000)});assert.ok(r.ok,p);return r.text();};
 const keep=['/shop/','/shop/books/','/shop/phonics-packs/','/shop/accessories/','/shop/for-grown-ups/','/shop/merch/library-bag/','/shop/activity/dinosaur-dig/'];
 const original=await Promise.all(keep.map(async p=>H(await liveHTML(p))));
 assert.equal(await live(),base);
 const raw=execFileSync('npx',['--yes','netlify-cli@27.5.2','deploy','--prod','--no-build','--dir=public','--site='+site,'--json','--message=Hen and Bea Make a Kite'],{cwd:root,encoding:'utf8',maxBuffer:4000000,timeout:600000});
 const deployed=JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1)).deploy_id;
 assert.match(deployed,/^[a-f0-9]{24}$/); console.log('KITE_DEPLOY_CREATED '+deployed);
 assert.notEqual(deployed,base);
 assert.equal(await live(),deployed);
 const names=async id=>(await net('/deploys/'+id)).available_functions.map(f=>f.n+':'+f.r).sort();
 assert.deepEqual(await names(deployed),await names(base));
 assert.deepEqual(await Promise.all(keep.map(async p=>H(await liveHTML(p)))),original);
 for(const p of ['/shop/activity-packs/','/shop/activity/make-a-kite/'])assert.equal(H(await liveHTML(p)),H(fs.readFileSync(join(dir,p,'index.html'))),p);
 for(const o of offers){
  const page=await liveHTML('/api/phonics-live?action=review&pack='+o.slug);
  assert.ok(page.includes('£'+(o.pence/100).toFixed(2))&&page.includes('instant_download')&&page.includes('/shop/activity/make-a-kite/'));
  assert.deepEqual(JSON.parse(await liveHTML('/api/phonics-live?action=status&pack='+o.slug)),{ready:true});
 }
 for(const s of ['dinosaur-dig','woodland-tracks','first-sounds','music-house-bundle'])assert.deepEqual(JSON.parse(await liveHTML('/api/phonics-live?action=status&pack='+s)),{ready:true});
 assert.equal(await live(),deployed);
 console.log('KITE_RELEASE_LIVE_VERIFIED '+deployed);
}
