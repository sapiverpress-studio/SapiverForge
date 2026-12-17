import assert from 'node:assert/strict';
import { createHash, constants, privateDecrypt, createDecipheriv } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import {getStore} from '@netlify/blobs';
const repo=resolve(process.argv[2]);
const {NETLIFY_AUTH_TOKEN:token, SITE, BASELINE, ORIGIN, RUNNER_TEMP}=process.env;
assert.equal(SITE,'47bda30e-4698-4cf5-bcd4-d59785e1f399');
assert.equal(ORIGIN,'https://suite.sapiverpress.co.uk');
assert.ok(token&&RUNNER_TEMP);
const expected={
 'float-or-sink':['prod_henbea_float_or_sink','price_1UnXxvGqWG2kPHFEnSmLnSE9','Hen & Bea Test What Floats','A floating-and-sinking themed pack with maths, spelling, handwriting, mazes and original colouring scenes.'],
 'woodland-tracks':['prod_henbea_woodland_tracks','price_1UnXxwGqWG2kPHFExAM0H36X','Hen & Bea Follow the Woodland Trail','Follow woodland clues through themed maths, spelling, handwriting, mazes and colouring.']
};
const dig=b=>createHash('sha256').update(b).digest('hex');
const api=async(path,method='GET')=>{
 const r=await fetch('https://api.netlify.com/api/v1'+path,{method,headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(25000)});
 assert.ok(r.ok,'Netlify HTTP '+r.status);
 return r.json();
};
const getProd=()=>api('/sites/'+SITE);
const req=(p,init={})=>fetch(ORIGIN+p,{redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(35000),...init});
const readNet=async p=>{const r=await req(p);assert.ok(r.ok,p+' HTTP '+r.status);return Buffer.from(await r.arrayBuffer());};
const keepRoutes=['/','/shop/phonics/first-sounds/','/shop/phonics/complete-satpin-bundle/','/shop/phonics/privacy/','/shop/for-grown-ups/','/shop/marketplaces/','/shop/books/','/puzzles/','/shop/sales-badge.js'];
const snapshot=()=>Promise.all(keepRoutes.map(async p=>dig(await readNet(p))));
const keyStore=getStore({siteID:SITE,token,consistency:'strong',name:'phonics-listen-correction-staging'});
const stock=getStore({siteID:SITE,token,consistency:'strong',name:'private-phonics-downloads'});
const keyId='daily-packs-20261217-v1';
const catBytes=readFileSync(join(repo,'release-catalog.json'));
const {packs,previews}=JSON.parse(catBytes);
const enc=JSON.parse(readFileSync(join(repo,'daily-pack-transfer.json'),'utf8'));
assert.equal(dig(catBytes),enc.aadSha);
assert.deepEqual(packs.map(p=>p.slug),Object.keys(expected));
assert.equal(enc.parts.length,9);
const bundled=Buffer.concat(enc.parts.map((p,i)=>{
 assert.equal(p.name,'daily-pack-transfer-'+String(i).padStart(2,'0')+'.bin');
 assert.ok(p.size>0&&p.size<=19_000_000);
 const b=readFileSync(join(repo,p.name));assert.equal(b.length,p.size);assert.equal(dig(b),p.sha);return b;
}));
assert.equal((await getProd()).published_deploy.id,BASELINE,'Shop changed; no deploy attempted');
const stage=await keyStore.get(keyId,{type:'json'});
assert.ok(stage?.privateKey&&stage.expires>Date.now(),'Encrypted transfer key missing or expired');
const key=privateDecrypt({key:stage.privateKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},Buffer.from(enc.wrapped,'base64'));
const decoder=createDecipheriv('aes-256-gcm',key,Buffer.from(enc.iv,'base64'));
decoder.setAAD(catBytes);decoder.setAuthTag(bundled.subarray(-16));
const zip=join(RUNNER_TEMP,'daily-packs-delivery.zip');
writeFileSync(zip,Buffer.concat([decoder.update(bundled.subarray(0,-16)),decoder.final()]),{mode:0o600});
const names=execFileSync('unzip',['-Z1',zip],{encoding:'utf8'}).trim().split('\n');
assert.deepEqual(names,packs.flatMap(p=>p.files.map(f=>f.key)));
for(const p of packs){
 const [product,price,title]=expected[p.slug];
 assert.equal(p.name,title);assert.equal(p.productId,product);assert.equal(p.priceId,price);assert.equal(p.pence,359);
 assert.equal(p.files.length,6);assert.equal(dig(JSON.stringify(p.files)),p.sha);
 assert.equal(p.size,p.files.reduce((t,f)=>t+f.size,0));
 for(const [i,f] of p.files.entries()){
  assert.equal(f.kind,'pdf');assert.equal(f.key,p.slug+'-download-'+(1+Math.floor(i/2))+'-'+(1+i%2)+'-'+f.sha+'.pdf');
  assert.ok(f.size<20_000_000&&/^[a-f0-9]{64}$/.test(f.sha));
  const b=execFileSync('unzip',['-p',zip,f.key],{maxBuffer:21_000_000});
  assert.equal(b.length,f.size);assert.equal(dig(b),f.sha);assert.equal(b.subarray(0,4).toString(),'%PDF');
  await stock.set(f.key,b,{onlyIfNew:true});
  assert.equal(dig(Buffer.from(await stock.get(f.key,{type:'arrayBuffer'}))),f.sha);
 }
 console.log('DAILY_PACK_PRIVATE_STOCK_VERIFIED '+p.slug+' 6');
}
const old=await api('/deploys/'+BASELINE);
const before=await snapshot();
const dynamicBefore=JSON.parse((await readNet('/api/phonics-live?action=status')).toString());
const catalog='lib/phonics-live/activity-catalog.mjs';
let existing=readFileSync(catalog,'utf8');
assert.ok(existing.trimEnd().endsWith(']);')&&packs.every(p=>!existing.includes('"slug": "'+p.slug+'"')));
existing=existing.trimEnd().slice(0,-3);
writeFileSync(catalog,existing.trimEnd().replace(/,?$/,',')+'\n'+JSON.stringify(packs,null,2).slice(1,-1)+'\n]);\n');
const template=readFileSync('public/shop/activity/robot-building/index.html','utf8');
const styles=template.slice(0,template.indexOf('</style>')+8).replace(/<title>[^<]+<\/title>/,'<title>PACK_TITLE | Hen &amp; Bea Shop</title>');
const escape=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const tiles=[];
for(const p of packs){
 const title=escape(p.name), slug=p.slug, route='/shop/activity/'+slug+'/', asset=route;
 mkdirSync('public'+route,{recursive:true});
 for(const suffix of ['cover','preview-1','preview-2','preview-3']){
  const n=slug+'-'+suffix+'.webp';const b=readFileSync(join(repo,n));
  assert.equal(dig(b),previews[n]);assert.equal(b.subarray(8,12).toString(),'WEBP');assert.ok(b.length<500000);
  writeFileSync('public'+route+suffix+'.webp',b);
 }
 const gallery=[1,2,3].map(i=>'<figure class="cover"><img src="'+asset+'preview-'+i+'.webp" alt="Inside page '+i+' from '+title+'" width="566" height="800" loading="lazy"></figure>').join('');
 const buy='/api/phonics-live?action=review&amp;pack='+slug;
 const html=styles.replace('PACK_TITLE',title)+'</head><body><header><a href="/shop/">← Hen &amp; Bea Shop</a></header><main><p class="eyebrow">Printable activity pack</p><h1>'+title+'</h1><div class="product"><figure class="cover"><img src="'+asset+'cover.webp" alt="'+title+' book cover" width="566" height="800" fetchpriority="high"><figcaption>Real cover from the ages 5–6 edition.</figcaption></figure><section class="copy"><p>'+escape(expected[slug][3])+'</p><p><strong>Three editions: ages 4–5, 5–6 and 6–7</strong></p><p class="price">£3.59</p><p><a class="buy" href="'+buy+'">Buy the pack · £3.59</a></p><p>Digital download only. Nothing is posted. UK billing address required.</p><h2>What you get</h2><p>Each edition includes an A4 cover and 40 numbered pages, in two PDFs. Download both parts for your chosen age range. Print on A4 at actual size.</p></section></div><h2 style="margin-top:24px">Look inside</h2><div class="product">'+gallery+'</div></main><footer><a href="/shop/phonics/privacy/">Order privacy</a> · <a href="mailto:support@sapiverpress.co.uk">Order help</a></footer></body></html>';
 assert.ok(!/href="[^"]+\.(?:pdf|zip)/i.test(html));
 writeFileSync('public'+route+'index.html',html);
 tiles.push('<a class="pack-tile" href="'+route+'"><img src="'+asset+'cover.webp" alt="" width="566" height="800" loading="lazy"><span><strong>'+title+'</strong><small>Ages 4–7 · 3 editions</small><b>£3.59</b></span></a>');
}
const shelf='public/shop/index.html';
const original=readFileSync(shelf,'utf8');
const anchor=original.indexOf('href="/shop/activity/robot-building/"');
assert.ok(anchor>0);
const tileAt=original.lastIndexOf('<a ',anchor);
const robotTile=original.slice(tileAt,original.indexOf('</a>',tileAt)+4);
const titleTag=robotTile.match(/<([a-z]+)[^>]*>Robot Building<\/\1>/i)?.[1];
assert.ok(titleTag);
const tx=packs.map(p=>robotTile.replaceAll('/shop/activity/robot-building/','/shop/activity/'+p.slug+'/').replace(/<img\b[^>]+>/, '<img src="/shop/activity/'+p.slug+'/cover.webp" width="566" height="800" alt="" loading="lazy">').replaceAll('Robot Building',escape(p.name))).join('');
writeFileSync(shelf,original.slice(0,tileAt)+tx+original.slice(tileAt));
const {DIRECT_PACKS}=await import(resolve('lib/phonics-live/pack-catalog.mjs'));
const {packPage,packRoute}=await import(resolve('lib/phonics-live/seller-policy.mjs'));
const all=Object.values(DIRECT_PACKS);
assert.equal(all.length,21);assert.equal(new Set(all.map(p=>p.sku)).size,21);assert.equal(new Set(all.map(p=>p.productId)).size,21);
for(const p of packs){const got=all.find(x=>x.slug===p.slug);assert.equal(got?.sha,p.sha);assert.equal(packPage(got),'/shop/activity/'+p.slug+'/');}
execFileSync('node',['--check','netlify/functions/phonics-live.mjs'],{stdio:'inherit'});
assert.equal((await getProd()).published_deploy.id,BASELINE,'Shop moved; no deployment attempted');
const cmd=['--yes','netlify-cli@27.5.2','deploy','--prod','--no-build','--dir=public','--site='+SITE,'--json','--message=Add two checked Hen and Bea activity packs'];
const output=execFileSync('npx',cmd,{encoding:'utf8',timeout:480000,stdio:['ignore','pipe','pipe']});
const next=JSON.parse(output).deploy_id;assert.match(next,/^[a-f0-9]{24}$/);
console.log('DAILY_PACK_DEPLOY '+next);
try{
 assert.equal((await getProd()).published_deploy.id,next);
 assert.deepEqual((await api('/deploys/'+next)).available_functions.map(f=>f.n).sort(),old.available_functions.map(f=>f.n).filter(n=>n!=='deploy-succeeded').sort());
 assert.deepEqual(await snapshot(),before,'Unrelated shop pages changed');
 assert.deepEqual(JSON.parse((await readNet('/api/phonics-live?action=status')).toString()),dynamicBefore);
 const shop=(await readNet('/shop/')).toString();
 for(const p of packs){
  const found=all.find(x=>x.slug===p.slug);const route=packPage(found);assert.ok(shop.includes('href="'+route+'"'));
  const item=(await readNet(route)).toString();assert.ok(item.includes('£3.59')&&item.includes('pack='+p.slug));
  assert.ok((await req(route+'cover.webp')).ok);
  const status=await req(packRoute(found,'status'));assert.deepEqual(await status.json(),{ready:true});
  const rev=await req(packRoute(found,'review'));assert.equal(rev.status,200);
  const doc=await rev.text();assert.ok(doc.includes('£3.59 total'));
  const csrf=doc.match(/name="csrf" value="([^"]+)"/)?.[1], version=doc.match(/name="terms_version" value="([^"]+)"/)?.[1],cookie=rev.headers.get('set-cookie')?.split(';')[0];
  assert.ok(csrf&&cookie&&version===found.version);
  const h=await req(packRoute(found,'start'),{method:'POST',headers:{Origin:ORIGIN,Cookie:cookie,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({csrf,terms_version:version,instant_download:'yes'})});
  assert.equal(h.status,303);assert.equal(new URL(h.headers.get('location')).origin,'https://checkout.stripe.com');
  const deny=await req('/api/phonics-live?action=download&pack='+p.slug+'&file=1&session_id=cs_live_VerificationFake');
  assert.equal(deny.status,403);
  console.log('DAILY_PACK_LIVE_VERIFIED '+p.slug+' '+route);
 }
 console.log('DAILY_PACK_RELEASE_VERIFIED '+next+' 2 products, no payment');
}catch(e){
 if((await getProd()).published_deploy.id===next){
  await api('/sites/'+SITE+'/deploys/'+BASELINE+'/restore','POST');
  assert.equal((await getProd()).published_deploy.id,BASELINE);
  console.error('DAILY_PACK_RELEASE_RESTORED '+BASELINE);
 }
 throw e;
}
try{await keyStore.delete(keyId);}catch{console.warn('DAILY_TRANSFER_KEY_EXPIRY_UNCHANGED');}
