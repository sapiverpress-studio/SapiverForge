import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
const [pro,input,out]=process.argv.slice(2).map(x=>resolve(x));
assert.equal(process.env.GITHUB_REPOSITORY,'sapiverpress-studio/SapiverForge');
assert.equal(process.env.GITHUB_REF_NAME,'release/retail-audit-fixes-20261222');
assert.equal(process.env.RELEASE_INTENT,'retail-audit-corrections-20261222');
const siteID='47bda30e-4698-4cf5-bcd4-d59785e1f399',baseline=process.env.MUSIC_BASELINE,token=process.env.NETLIFY_AUTH_TOKEN;
assert.ok(token && /^[a-f0-9]{24}$/.test(baseline));
const getLive=async()=>{const r=await fetch('https://api.netlify.com/api/v1/sites/'+siteID,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(30000)});assert.ok(r.ok);return(await r.json()).published_deploy.id;};
assert.equal(await getLive(),baseline,'Production changed before approved stock staging');
const H=x=>createHash('sha256').update(x).digest('hex');
const lib=join(pro,'lib/phonics-live'),load=x=>import(pathToFileURL(join(lib,x+'.mjs')).href);
const {MUSIC_BOOKS}=await load('music-book-catalog'),{MUSIC_COMPANIONS}=await load('music-companion-catalog'),{DIRECT_PACKS}=await load('pack-catalog');
assert.equal(MUSIC_BOOKS.length,8);assert.equal(MUSIC_COMPANIONS.length,14);
const previous=JSON.parse(fs.readFileSync(join(input,'baseline-manifest.json')));
const bookChange=JSON.parse(fs.readFileSync(join(input,'book-change.json')));
assert.equal(bookChange.book,3);assert.equal(bookChange.pages,28);
const companionChange=JSON.parse(fs.readFileSync(join(input,'companion-integrity.json')));
const original=new Map(previous.offers.map(o=>[o.sku,o]));
for(const p of DIRECT_PACKS){
 const o=original.get(p.sku);assert.ok(o,'Missing independently verified baseline '+p.slug);
 assert.deepEqual([p.slug,p.priceId,p.productId,p.pence,p.sha,p.version],[o.slug,o.priceId,o.productId,o.pence,o.sha,o.version],p.slug);
}
assert.equal(original.size,DIRECT_PACKS.length);
const {getStore}=await import(pathToFileURL(createRequire(join(pro,'package.json')).resolve('@netlify/blobs')).href);
const blob=getStore({siteID,token,consistency:'strong',name:'private-phonics-downloads'});
const slugs=MUSIC_BOOKS.slice(0,7).map(p=>p.slug);
assert.ok(slugs.includes('the-lost-note'));
const updates=new Map();
async function replace(old,filename,manifest,expectedPages){
 assert.ok(old?.kind==='pdf'&&/^[a-f0-9]{64}$/.test(old.sha));
 const a=manifest; assert.ok(a?.sha && (a.size===undefined||Number.isInteger(a.size)));
 const b=fs.readFileSync(join(input,filename)); assert.ok(b.length>0&&b.length<20_000_000); assert.equal(H(b),a.sha);assert.equal(b.toString('ascii',0,5),'%PDF-');
 if(a.size!==undefined)assert.equal(b.length,a.size);
 const info=execFileSync('pdfinfo',[join(input,filename)],{encoding:'utf8'});assert.equal(Number(info.match(/^Pages:\s+(\d+)$/m)?.[1]),expectedPages);
 const before=await blob.get(old.key,{type:'arrayBuffer'});assert.ok(before);assert.equal(H(Buffer.from(before)),old.sha);assert.equal(before.byteLength,old.size);
 assert.ok(old.key.includes(old.sha),'Old immutable key missing hash');assert.equal(old.key.split(old.sha).length,2);
 const key=old.key.replace(old.sha,a.sha);
 if(a.sha===old.sha){assert.equal(key,old.key);return old;}
 const next={...old,key,sha:a.sha,size:b.length};
 assert.equal(next.name,old.name);assert.equal(next.kind,old.kind);
 updates.set(old.key,{old,next,b});
 return next;
}
const book=MUSIC_BOOKS.find(p=>p.slug==='the-lost-note');
assert.equal(book.files.length,1);assert.equal(book.files[0].sha,bookChange.previous_digital_sha256,'Audit book source differs from exact paid stock: stop');
const bookChanged=bookChange.digital_sha256!==bookChange.previous_digital_sha256;
await replace(book.files[0],'book3.pdf',{sha:bookChange.digital_sha256},28);
const musicStockUpdates=7+Number(bookChanged);
const musicOffersChanged=14+2*Number(bookChanged);
if(!bookChanged)console.log('BOOK3_EXACT_PAID_NO_CHANGE_NEEDED');
for(const slug of slugs){
 const o=MUSIC_COMPANIONS.find(x=>x.slug===slug+'-activity-pack');
 assert.ok(o&&o.files.length===1);
 await replace(o.files[0],slug+'.pdf',companionChange[slug+'.pdf'],41);
}
assert.equal(updates.size,musicStockUpdates);
const dailySpecs=join(input,'daily-corrections','daily-corrections.json');
const dailyGroups=[];
if(fs.existsSync(dailySpecs)){
 const entries=JSON.parse(fs.readFileSync(dailySpecs));
 assert.ok(Array.isArray(entries)&&entries.length>0&&entries.length<=44);
 const seen=new Set();
 for(const e of entries){
  assert.ok(typeof e.old_key==='string'&&!seen.has(e.old_key));seen.add(e.old_key);
  assert.match(e.old_sha,/^[a-f0-9]{64}$/);assert.match(e.new_sha,/^[a-f0-9]{64}$/);
  assert.notEqual(e.old_sha,e.new_sha);assert.equal(e.filename,e.old_sha+'.pdf');assert.equal(e.pages,41);
  const owners=DIRECT_PACKS.filter(p=>p.files?.some(f=>f.key===e.old_key));
  assert.ok(owners.length&&owners.every(p=>!p.musicCompanion&&!p.musicBook&&!p.phonicsBundle&&p.files.every(f=>f.kind==='pdf'||f.kind==='zip')),'Not approved daily stock');
  const old=owners[0].files.find(f=>f.key===e.old_key);
  assert.equal(old.sha,e.old_sha);assert.equal(previous.files[e.old_key].sha,old.sha);assert.equal(previous.files[e.old_key].size,old.size);
  assert.ok(!updates.has(e.old_key));assert.equal(old.kind,'pdf');
  for(const p of owners){const f=p.files.find(f=>f.key===e.old_key);assert.deepEqual([f.key,f.sha,f.size],[old.key,old.sha,old.size]);}
  await replace(old,'daily-corrections/'+e.filename,{sha:e.new_sha,size:e.size},41);
 }
 for(const [mod,exp] of [['activity-catalog','ACTIVITY_PACKS'],['activity-age-catalog','ACTIVITY_AGE_OFFERS'],['kite-catalog','KITE_OFFERS']]){
  const modExports=await load(mod);assert.ok(Array.isArray(modExports[exp]),mod);
  const before=modExports[exp], after=before.map(update);
  if(after.some((p,i)=>p.sha!==before[i].sha))dailyGroups.push([mod,exp,after]);
 }
 assert.equal(updates.size,musicStockUpdates+entries.length);
}

function update(o){
 if(!o.files)return o;
 const files=o.files.map(f=>{const u=updates.get(f.key);return u?{...f,key:u.next.key,sha:u.next.sha,size:u.next.size}:f;});
 if(files.every((f,i)=>f.sha===o.files[i].sha))return o;
 const sha=H(JSON.stringify(files)),size=files.reduce((n,f)=>n+f.size,0);
 return {...o,files,sha,size,legacy:[...new Set([...(o.legacy??[]),o.sha])]};
}
const books=MUSIC_BOOKS.map(update),companions=MUSIC_COMPANIONS.map(update);
const changedMusic=[...books,...companions].filter(p=>p.sha!==original.get(p.sku).sha);
assert.equal(changedMusic.length,musicOffersChanged,'Expected 14 companion/paired offers and 2 book offers only if needed');
const dailyChanged=dailyGroups.flatMap(([mod,exp,offers])=>offers.filter(p=>p.sha!==original.get(p.sku).sha));
const changed=[...changedMusic,...dailyChanged];
const expected=DIRECT_PACKS.filter(p=>p.files?.some(f=>updates.has(f.key))).map(p=>p.sku).sort();
assert.deepEqual(changed.map(p=>p.sku).sort(),expected,'Every individual/bundle offer referencing updated stock must be migrated');
assert.equal(new Set(changed.map(p=>p.sku)).size,changed.length);
for(const p of changed){
 const prev=original.get(p.sku);assert.ok(p.legacy.includes(prev.sha));
 assert.deepEqual([p.slug,p.sku,p.priceId,p.productId,p.pence,p.version],[prev.slug,prev.sku,prev.priceId,prev.productId,prev.pence,prev.version]);
 assert.deepEqual(p.files.map(f=>[f.name,f.kind]),prev.files.map(f=>[f.name,f.kind]));
}
// All content checks before any immutable new asset is written.
assert.equal(await getLive(),baseline);
for(const {old,next,b} of updates.values()){
 const found=await blob.get(next.key,{type:'arrayBuffer'});
 if(found)assert.equal(H(Buffer.from(found)),next.sha);
 else await blob.set(next.key,b,{onlyIfNew:true,metadata:{sha256:next.sha,contentType:'application/pdf'}});
 const actual=await blob.get(next.key,{type:'arrayBuffer'});
 assert.ok(actual);assert.equal(actual.byteLength,next.size);assert.equal(H(Buffer.from(actual)),next.sha);
 // Never alter any historical blob; prior receipt compatibility is maintained below.
 const orig=await blob.get(old.key,{type:'arrayBuffer'});assert.ok(orig);assert.equal(H(Buffer.from(orig)),old.sha);
}
for(const [name,exportName,v] of [['music-book-catalog','MUSIC_BOOKS',books],['music-companion-catalog','MUSIC_COMPANIONS',companions],...dailyGroups]){
 fs.writeFileSync(join(lib,name+'.mjs'),'export const '+exportName+'=Object.freeze('+JSON.stringify(v,null,2)+'.map(Object.freeze));\n');
}
fs.mkdirSync(out,{recursive:true,mode:0o700});
fs.writeFileSync(join(out,'changed-offers.json'),JSON.stringify(changed.map(o=>({slug:o.slug,sku:o.sku,sha:o.sha,files:o.files.map(f=>({name:f.name,sha:f.sha,size:f.size}))})),null,2));
console.log('IMMUTABLE_NEW_STOCK_VERIFIED',updates.size,'offers revised',changed.length);

