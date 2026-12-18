import assert from 'node:assert/strict';
import {createHash,constants,privateDecrypt,createDecipheriv} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve,join} from 'node:path';
import {getStore} from '@netlify/blobs';
const site='47bda30e-4698-4cf5-bcd4-d59785e1f399', baseline='6b23ee86aaa422be6f66ffcb', origin='https://suite.sapiverpress.co.uk', root=resolve(process.argv[2]), stageID='dino-20261218-v1';
const token=process.env.NETLIFY_AUTH_TOKEN, stripeKey=process.env.STRIPE_CATALOG_WRITE_KEY;
assert.ok(token&&stripeKey&&process.env.RUNNER_TEMP);
const H=b=>createHash('sha256').update(b).digest('hex');
const read=(path)=>readFileSync(join(root,path));
async function api(path,method='GET'){
 const r=await fetch('https://api.netlify.com/api/v1'+path,{method,redirect:'error',headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(30000)});
 assert.ok(r.ok,'Netlify HTTP '+r.status);return r.json();
}
const state=async()=>(await api('/sites/'+site)).published_deploy.id;
const req=(p,opts={})=>fetch(origin+p,{redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(40000),...opts});
const data=async(p)=>{const r=await req(p);assert.equal(r.status,200,p);return Buffer.from(await r.arrayBuffer());};
const check=async p=>assert.deepEqual(JSON.parse(await data('/api/phonics-live?action=status&pack='+p)),{ready:true});
const preserved=['/','/shop/','/shop/books/','/shop/for-grown-ups/','/shop/accessories/','/shop/merch/library-bag/','/shop/phonics-packs/','/shop/activity/float-or-sink/','/shop/activity/woodland-tracks/'];
const snapshot=()=>Promise.all(preserved.map(async p=>H(await data(p))));
assert.equal(await state(),baseline,'Shop changed; nothing published');
const old=await api('/deploys/'+baseline), before=await snapshot();
const stage=getStore({siteID:site,token,consistency:'strong',name:'phonics-listen-correction-staging'});
const stock=getStore({siteID:site,token,consistency:'strong',name:'private-phonics-downloads'});
const {privateKey,expires}=await stage.get(stageID,{type:'json'});
assert.ok(privateKey&&expires>Date.now());
const manifest=read('stock.json'), M=JSON.parse(manifest);
const enc=JSON.parse(read('encrypted-stock.json'));
assert.equal(enc.aad,H(manifest));
const ct=Buffer.concat(enc.parts.map(p=>{assert.match(p.name,/^data-[0-9]{3}\.bin$/);const b=read(p.name);assert.equal(b.length,p.size);assert.equal(H(b),p.sha);return b}));
const key=privateDecrypt({key:privateKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},Buffer.from(enc.key,'base64'));
const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(enc.iv,'base64'));
decipher.setAAD(manifest);decipher.setAuthTag(ct.subarray(-16));
const zPath=join(process.env.RUNNER_TEMP,'protected-dino.pdf.zip');
writeFileSync(zPath,Buffer.concat([decipher.update(ct.subarray(0,-16)),decipher.final()]),{mode:0o600});
assert.deepEqual(execFileSync('unzip',['-Z1',zPath],{encoding:'utf8'}).trim().split('\n'),M.files.map(f=>f.key));
const ages=['4-5','5-6','6-7'];
assert.equal(M.files.length,3);
for(const [i,f] of M.files.entries()){
 assert.equal(f.kind,'pdf');assert.match(f.sha,/^[a-f0-9]{64}$/);
 assert.equal(f.key,'dinosaur-dig-'+ages[i]+'-'+f.sha+'.pdf');
 const bytes=execFileSync('unzip',['-p',zPath,f.key],{maxBuffer:20_000_000});
 assert.ok(f.size<20_000_000);assert.equal(f.size,bytes.length);assert.equal(H(bytes),f.sha);assert.equal(bytes.subarray(0,4).toString(),'%PDF');
 await stock.set(f.key,bytes,{onlyIfNew:true});
 assert.equal(H(Buffer.from(await stock.get(f.key,{type:'arrayBuffer'}))),f.sha);
}
console.log('DINO_THREE_PRIVATE_PDFS_VERIFIED');
const slug='dinosaur-dig',title='Hen & Bea Go on a Dinosaur Dig',productPath='/shop/activity/'+slug+'/',assetDir='public'+productPath;
const variants=[{tag:'all',label:'All ages (4–7)',pence:399,files:M.files},...ages.map((a,i)=>({tag:a,label:'Ages '+a.replace('-','–'),pence:199,files:[M.files[i]]}))];
const products=[];
async function stripe(path, opts={}){
 const h={Authorization:'Bearer '+stripeKey};
 if(opts.body){h['Content-Type']='application/x-www-form-urlencoded';h['Idempotency-Key']=opts.idempotency;}
 const r=await fetch('https://api.stripe.com/v1/'+path,{method:opts.body?'POST':'GET',headers:h,body:opts.body&&new URLSearchParams(opts.body),signal:AbortSignal.timeout(25000)});
 if(opts.allow404&&r.status===404)return null;
 assert.ok(r.ok,'Stripe catalogue '+r.status);return r.json();
}
for(const v of variants){
 const sku='hen-bea-dinosaur-dig-'+v.tag+'-direct-v1', pId='prod_henbea_dinosaur_dig_'+v.tag.replaceAll('-','_'), pname=title+' · '+v.label;
 const active=await stripe('products/'+pId,{allow404:true})??await stripe('products',{idempotency:sku+'-product',body:{id:pId,name:pname,'metadata[sku]':sku}});
 assert.equal(active.id,pId);assert.equal(active.livemode,true);assert.equal(active.active,true);assert.equal(active.name,pname);
 const qs=new URLSearchParams({product:pId,currency:'gbp',type:'one_time',active:'true',limit:'50'});
 const list=await stripe('prices?'+qs);
 assert.equal(list.has_more,false);
 const matched=list.data.filter(p=>p.unit_amount===v.pence);
 assert.ok(matched.length<2);
 const p=matched[0]??await stripe('prices',{idempotency:sku+'-price-'+v.pence,body:{product:pId,currency:'gbp',unit_amount:String(v.pence),'metadata[sku]':sku}});
 assert.equal(p.livemode,true);assert.equal(p.product,pId);assert.equal(p.active,true);assert.equal(p.unit_amount,v.pence);assert.equal(p.currency,'gbp');assert.equal(p.type,'one_time');
 products.push({name:pname,slug:slug+(v.tag==='all'?'':'-ages-'+v.tag),productId:pId,pence:v.pence,priceId:p.id,sku,bundle:v.tag==='all',legacy:[],legacyRoute:false,version:'dino-2026-12-18-'+v.tag+'-v1',size:v.files.reduce((n,f)=>n+f.size,0),sha:H(JSON.stringify(v.files)),files:v.files,ageLabel:v.tag==='all'?null:v.label});
}
console.log('DINO_STRIPE_FOUR_CATALOGUE_PRICES_VERIFIED_199_399');
const cat='lib/phonics-live/activity-catalog.mjs';
let orig=readFileSync(cat,'utf8'),tail=orig.lastIndexOf('].map(p=>Object.freeze(');
assert.ok(tail>0&&products.every(p=>!orig.includes('"slug": "'+p.slug+'"')));
writeFileSync(cat,orig.slice(0,tail).trimEnd().replace(/,?$/,',')+'\n'+JSON.stringify(products,null,2).slice(1,-1)+'\n'+orig.slice(tail));
const core='lib/phonics-live/seller-policy.mjs';
let policy=readFileSync(core,'utf8');
assert.equal(policy.split("export const packPage=pack=>").length,2);
policy=policy.replace("export const packPage=pack=>","export const packPage=pack=>/^dinosaur-dig(?:-ages-(?:4-5|5-6|6-7))?$/.test(pack.slug)?'/shop/activity/dinosaur-dig/':").replace("'One age edition (ages 5–6)'","(pack.ageLabel?'One age edition ('+pack.ageLabel.toLowerCase()+')':'One age edition (ages 5–6)')");
writeFileSync(core,policy);
const fn='netlify/functions/phonics-live.mjs';let s=readFileSync(fn,'utf8');
assert.equal(s.split('DIRECT_PACKS.length===19').length,2);
writeFileSync(fn,s.replace('DIRECT_PACKS.length===19','DIRECT_PACKS.length===25'));
const {DIRECT_PACKS}=await import(resolve('lib/phonics-live/pack-catalog.mjs'));
const P=await import(resolve(core));
assert.equal(DIRECT_PACKS.length,25);
assert.equal(new Set(DIRECT_PACKS.map(p=>p.productId)).size,25);
for(const [i,p] of products.entries()){
 const found=DIRECT_PACKS.find(v=>v.slug===p.slug);
 assert.deepEqual(found.files,i===0?M.files:[M.files[i-1]]);
 assert.equal(P.packPage(found),productPath);
 assert.equal(!!await P.verifyStock(found,key=>stock.get(key,{type:'arrayBuffer'})),true);
 if(i>0)assert.match(P.packFormat(found),new RegExp(variants[i].label.toLowerCase()));
}
mkdirSync(assetDir,{recursive:true});
for(const asset of ['cover','footprints','maze','fossils']){
 const f=asset+'.webp',b=read(f);assert.equal(H(b),M.previews[f]);
 assert.equal(b.subarray(8,12).toString(),'WEBP');writeFileSync(assetDir+f,b);
}
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
const html=read('product.html').toString();
assert.ok(!/href="[^"]+\.(?:pdf|zip)/ig.test(html));
for(const p of products)assert.ok(html.includes('action=review&amp;pack='+p.slug+'"'));
writeFileSync(assetDir+'index.html',html);
const shelf='public/shop/activity-packs/index.html';
const shelfSrc=readFileSync(shelf,'utf8'), marker='<li class="stock-card"><a href="/shop/activity/float-or-sink/">';
assert.equal(shelfSrc.split(marker).length,2);assert.ok(!shelfSrc.includes(productPath));
const card='<li class="stock-card"><a href="'+productPath+'"><img src="'+productPath+'cover.webp" width="608" height="850" alt="'+esc(title)+' cover" loading="lazy"><section><h3>'+esc(title)+'</h3><p>Ages 4–7 · Single editions or bundle</p><strong>From £1.99</strong></section></a></li>';
writeFileSync(shelf,shelfSrc.replace(marker,card+marker));
for(const code of [fn,core,cat])execFileSync('node',['--check',code]);
assert.equal(await state(),baseline,'Shop changed before deployment; current deployment not touched');
for(const p of ['first-sounds','float-or-sink','woodland-tracks'])await check(p);
const args=['--yes','netlify-cli@27.5.2','deploy','--prod','--no-build','--dir=public','--site='+site,'--json','--message=Dinosaur Dig three editions and bundle'];
const output=execFileSync('npx',args,{encoding:'utf8',timeout:480000,stdio:['ignore','pipe','pipe']});
const next=JSON.parse(output).deploy_id;assert.match(next,/^[a-f0-9]{24}$/);
console.log('DINO_DEPLOY_CREATED '+next);
try{
 assert.equal(await state(),next);
 assert.deepEqual((await api('/deploys/'+next)).available_functions.map(f=>f.n).sort(),old.available_functions.map(f=>f.n).sort());
 assert.deepEqual(await snapshot(),before,'An unrelated page changed');
 assert.ok((await data('/shop/activity-packs/')).toString().includes(productPath));
 assert.equal(H(await data(productPath)),H(html));
 for(const name of Object.keys(M.previews))assert.equal(H(await data(productPath+name)),M.previews[name]);
 for(const [i,p] of products.entries()){
  await check(p.slug);
  const review=P.packRoute(p,'review');
  const doc=(await data(review)).toString();
  assert.ok(doc.includes(P.money(p)+' total')&&doc.includes(i===0?'Three age editions':variants[i].label.toLowerCase()),p.slug+' terms');
  const denied=await req(P.packRoute(p,'download')+'&file=1&session_id=cs_live_VerificationFake');
  assert.ok([400,403,404].includes(denied.status));
 }
 for(const p of ['first-sounds','float-or-sink','woodland-tracks'])await check(p);
 assert.deepEqual(JSON.parse(await data('/api/library-bag?action=status')),{result:'ready'});
 console.log('DINO_FOUR_OFFERS_LIVE_VERIFIED '+next+' no charge or order');
}catch(e){
 if(await state()===next){await api('/sites/'+site+'/deploys/'+baseline+'/restore','POST');assert.equal(await state(),baseline);}
 console.log('DINO_ROLLBACK '+baseline);throw e;
}
try{await stage.delete(stageID)}catch{console.warn('DINO_TRANSFER_KEY_EXPIRES_AUTOMATICALLY')}
