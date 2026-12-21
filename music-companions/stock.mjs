import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
const [root,input,work]=process.argv.slice(2).map(resolvePath);
function resolvePath(x){return resolve(x);}
const here=dirname(fileURLToPath(import.meta.url)), lib=join(root,'lib/phonics-live'), siteID='47bda30e-4698-4cf5-bcd4-d59785e1f399';
const token=process.env.NETLIFY_AUTH_TOKEN, stripe=process.env.STRIPE_CATALOG_WRITE_KEY;
const H=x=>createHash('sha256').update(x).digest('hex');
const pathfile=f=>join(lib,f+'.mjs');
const read=f=>fs.readFileSync(pathfile(f),'utf8');
const write=(f,s)=>fs.writeFileSync(pathfile(f),s);
const load=f=>import(pathToFileURL(pathfile(f)).href);
const exact=(s,a,b)=>{assert.equal(s.split(a).length,2,'Anchor mismatch: '+a);return s.replace(a,()=>b);};
const freeze=(n,o)=>'export const '+n+'=Object.freeze('+JSON.stringify(o,null,2)+'.map(Object.freeze));\n';
assert.ok(token&&stripe&&process.env.GITHUB_REPOSITORY==='sapiverpress-studio/SapiverForge');
assert.equal(process.env.RELEASE_INTENT,'seven-companions-matching-pair-199');
const req=createRequire(join(root,'package.json'));
const {getStore}=await import(pathToFileURL(req.resolve('@netlify/blobs')).href);
const stock=getStore({siteID,token,consistency:'strong',name:'private-phonics-downloads'});
const audit=getStore({siteID,token,consistency:'strong',name:'shop-release-private'});
const manifest=await audit.get('music-accuracy/2026-12-21/6186101f0fc3bb64e03a5aa861907d81935154d6.json',{type:'json'});
assert.ok(manifest&&manifest.replacementCount===5&&manifest.offers.length===6);
const {MUSIC_BOOKS:old}=await load('music-book-catalog');
const {DIRECT_PACKS:before}=await load('pack-catalog');
const spec=JSON.parse(fs.readFileSync(join(here,'catalog.json')));
const inputs=JSON.parse(fs.readFileSync(join(here,'release-integrity.json')));
assert.equal(old.length,8);assert.equal(spec.length,7);
assert.deepEqual(old.slice(0,7).map(x=>x.slug),spec.map(x=>x.slug));
fs.mkdirSync(work,{recursive:true,mode:0o700});
const bookFiles=[];
async function get(f){
 const bytes=await stock.get(f.key,{type:'arrayBuffer'});
 assert.ok(bytes,'Private stock missing: '+f.name);
 const b=Buffer.from(bytes);
 assert.equal(H(b),f.sha);assert.equal(b.toString('latin1',0,5),'%PDF-');
 if(f.size!==undefined)assert.equal(b.length,f.size);
 return b;
}
for(const o of old.slice(0,7)){
 const corr=manifest.offers.find(x=>x[0]===o.slug);
 const file={...o.files[0]};
 let ff=file,b;
 if(corr){
  const sha=corr[2][0];
  assert.match(sha,/^[a-f0-9]{64}$/);
  b=await get({...file,key:o.slug+'-'+sha+'.pdf',sha,size:undefined});
  ff={...file,key:o.slug+'-'+sha+'.pdf',sha,size:b.length};
  assert.equal(H(JSON.stringify([ff])),corr[1],o.slug);
 }else b=await get(file);
 bookFiles.push(ff);
 fs.writeFileSync(join(work,o.slug+'.pdf'),b,{mode:0o600});
}
const current=old.map((o,i)=>{
 const files=i===7?bookFiles:[bookFiles[i]];
 if(files.every((f,n)=>f.sha===o.files[n].sha))return o;
 const sha=H(JSON.stringify(files));
 assert.equal(sha,manifest.offers.find(z=>z[0]===o.slug)[1],o.slug);
 return {...o,files,sha,size:files.reduce((sum,f)=>sum+f.size,0),legacy:[...new Set([...(o.legacy??[]),o.sha])]};
});
fs.writeFileSync(join(work,'before-music.json'),JSON.stringify(old),{mode:0o600});
write('music-book-catalog',freeze('MUSIC_BOOKS',current));
const companions=[];
for(const [i,p] of spec.entries()){
 const src=join(input,p.slug+'.pdf'), b=fs.readFileSync(src);
 const m=inputs.files[p.slug+'.pdf'];assert.equal(b.length,m.size);assert.equal(H(b),m.sha);
 assert.ok(b.length<20_000_000);
 const info=execFileSync('pdfinfo',[src],{encoding:'utf8'});
 assert.match(info,/^Pages:\s+41\b/m);assert.match(info,/^Page size:.*\(A4\)/m);
 const f={name:'Hen and Bea Music Activity Pack - '+p.slug+'.pdf',key:p.slug+'-activity-pack-'+m.sha+'.pdf',size:b.length,kind:'pdf',sha:m.sha};
 if(!await stock.get(f.key,{type:'arrayBuffer'}))await stock.set(f.key,b,{onlyIfNew:true,metadata:{sha256:f.sha,contentType:'application/pdf'}});
 await get(f);companions.push(f);
 fs.writeFileSync(join(work,p.slug+'-activity-pack.pdf'),b,{mode:0o600});
}
console.log('COMPANION_PRIVATE_STOCK_VERIFIED 7 new assets and exact current original books');
async function stripeAPI(path,form,key){
 const headers={Authorization:'Bearer '+stripe};
 if(form){headers['Content-Type']='application/x-www-form-urlencoded';headers['Idempotency-Key']=key;}
 const r=await fetch('https://api.stripe.com/v1/'+path,{headers,method:form?'POST':'GET',body:form?new URLSearchParams(form):undefined,redirect:'error',signal:AbortSignal.timeout(45_000)});
 if(r.status===404&&!form&&path.startsWith('products/'))return null;
 assert.ok(r.ok,'Stripe catalogue status '+r.status);return r.json();
}
const added=[];
for(const [i,b] of spec.entries())for(const pair of [false,true]){
 const slug=b.slug+(pair?'-with-activity-pack':'-activity-pack'),sku='hen-bea-music-'+slug+'-direct-v1';
 const name=b.title+(pair?' · Book + Activity Pack':' · Music Activity Pack');
 const pence=pair?699:199, productId='prod_henbea_music_'+H(sku).slice(0,22);
 assert.ok(!before.some(p=>p.slug===slug||p.sku===sku||p.productId===productId));
 const prod=await stripeAPI('products/'+productId)??await stripeAPI('products',{id:productId,name,'metadata[sku]':sku},sku+'-product');
 assert.ok(prod.livemode&&prod.active&&prod.name===name&&prod.metadata?.sku===sku);
 const prices=await stripeAPI('prices?'+new URLSearchParams({product:productId,currency:'gbp',type:'one_time',active:'true',limit:'50'}));
 const match=x=>x.product===productId&&x.active&&x.livemode&&x.currency==='gbp'&&x.type==='one_time'&&x.unit_amount===pence&&!x.recurring&&!x.custom_unit_amount;
 const hits=prices.data.filter(match);assert.ok(!prices.has_more&&hits.length<=1);
 const pr=hits[0]??await stripeAPI('prices',{product:productId,currency:'gbp',unit_amount:String(pence),'metadata[sku]':sku},sku+'-'+pence);
 assert.ok(match(pr)&&/^price_[a-zA-Z0-9]+$/.test(pr.id));
 const files=pair?[current[i].files[0],companions[i]]:[companions[i]];
 added.push({name,slug,productId,priceId:pr.id,sku,pence,musicCompanion:true,musicPair:pair,storySlug:b.slug,bundle:false,legacy:[],legacyRoute:false,pages:41,version:slug+'-2026-12-21-v1',size:files.reduce((s,f)=>s+f.size,0),sha:H(JSON.stringify(files)),files});
}
assert.equal(added.length,14);
for(const key of ['slug','sku','productId','priceId']){
 const vals=before.concat(added).map(x=>x[key]).filter(Boolean);
 assert.equal(vals.length,new Set(vals).size,key);
}
write('music-companion-catalog',freeze('MUSIC_COMPANIONS',added));
let cat=read('pack-catalog');
assert.equal((cat.match(/\.\.\.KITE_OFFERS/g)??[]).length,1);
cat="import {MUSIC_COMPANIONS} from './music-companion-catalog.mjs';\n"+cat.replace('...KITE_OFFERS','...KITE_OFFERS,...MUSIC_COMPANIONS');
write('pack-catalog',cat);
let policy=read('seller-policy');
policy=exact(policy,'export const packPage=pack=>',"export const packPage=pack=>pack.musicCompanion===true?'/shop/books/'+(pack.musicPair?pack.storySlug+'/':'activity-packs/'+pack.storySlug+'/'):");
policy=exact(policy,'export const packFormat=pack=>',"export const packFormat=pack=>pack.musicCompanion===true?(pack.musicPair?'Interactive storybook and printable activity pack · two PDFs':'41-page A4 printable Music Activity Pack'):");
const musicBranch='  ...(pack.musicBook===true?[';
policy=exact(policy,musicBranch,"  ...(pack.musicCompanion===true?[\n"+
 "    'Product: '+packFormat(pack)+'. Digital download only; nothing is posted. You need a PDF reader and an A4 printer if you want a paper copy. The free Music House keyboard and activities are optional.',\n"+
 "    'Total: '+money(pack)+'. Sapiver Press is not VAT registered, so no VAT is charged. There is no delivery charge or subscription. Card payment is handled by Stripe. This checkout is for customers with a UK billing address. A temporary bank authorisation may appear while your payment is checked.',\n"+
 "    'After payment is confirmed, download your PDF or PDFs from the confirmation page. We also email a private link that works for seven days.'\n"+
 "  ]:pack.musicBook===true?[");
write('seller-policy',policy);
let live=read('phonics-live');
live=exact(live,"bookTitles?(parts.length>1?", "pack.musicCompanion===true?part.name.slice(0,-4)+' (PDF)':bookTitles?(parts.length>1?");
live=exact(live,'const tip=bookTitles?', "const tip=pack.musicCompanion===true?(pack.musicPair?'<p>Save your interactive story and printable pack as two separate PDFs.</p>':'<p>Print the activity pack at A4. No ZIP to unpack.</p>'):bookTitles?");
write('phonics-live',live);
let fulfill=read('fulfillment');
const ef='pack.musicBook===true?(pack.bundle?';
assert.equal(fulfill.split(ef).length,3);
fulfill=fulfill.replaceAll(ef,"pack.musicCompanion===true?(pack.musicPair?'interactive storybook and printable activity pack':'printable Music Activity Pack'):"+ef);
write('fulfillment',fulfill);
for(const f of ['phonics-live.mjs','first-sounds-operations.mjs']){
 const fp=join(root,'netlify/functions',f);
 if(fs.existsSync(fp)){
  let s=fs.readFileSync(fp,'utf8');
  const guards=[...s.matchAll(/DIRECT_PACKS\.length===\d+/g)];
  if(guards.length){
   assert.equal(guards.length,1); assert.equal(guards[0][0],'DIRECT_PACKS.length==='+before.length);
   fs.writeFileSync(fp,s.replace(guards[0][0],'DIRECT_PACKS.length==='+(before.length+14)));
  }else assert.notEqual(f,'phonics-live.mjs');
 }
}
fs.writeFileSync(join(work,'offers.json'),JSON.stringify([...current,...added]),{mode:0o600});
console.log('COMPANION_PRICES_VERIFIED 7 x £1.99, 7 x £6.99; existing prices unchanged');
