import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const [manifestPath,production,assets]=process.argv.slice(2).map(x=>resolve(x));
const manifest=JSON.parse(readFileSync(manifestPath,'utf8'));
const digest=x=>createHash('sha256').update(x).digest('hex');
const valid=new Set(['winter-canal-walk','winter-library-visit','winter-star-hunt','make-it-again','winter-music-parade','woodland-adventure','christmas-adventure']);
assert.ok(manifest.packs.length>0&&manifest.packs.every(x=>valid.has(x.slug)));
assert.equal(new Set(manifest.packs.map(x=>x.slug)).size,manifest.packs.length);
const file=join(production,'lib/phonics-live/activity-catalog.mjs');
const data=readFileSync(file,'utf8');
const start=data.indexOf('Object.freeze([')+'Object.freeze('.length;
const end=data.lastIndexOf('].map(p=>Object.freeze(');
assert.ok(start>0&&end>start);
const parts=JSON.parse(data.slice(start,end+1));
assert.equal(parts.length,20); // 14 original, 2 additional, 4 Dinosaur variations.
const out=structuredClone(parts);
for(const patch of manifest.packs){
 const i=parts.findIndex(p=>p.slug===patch.slug);
 assert.ok(i>=0);
 const prev=parts[i], next=out[i];
 assert.equal(prev.sha,patch.pack_prior_sha);
 assert.equal(digest(JSON.stringify(prev.files)),prev.sha);
 assert.equal(new Set(patch.files.map(f=>f.old_sha)).size,patch.files.length);
 for(const f of patch.files){
  const j=prev.files.findIndex(x=>x.sha===f.old_sha);
  assert.ok(j>=0);const old=prev.files[j];
  assert.equal(old.kind,'zip');assert.equal(old.name,f.name);
  assert.match(f.sha,/^[a-f0-9]{64}$/);assert.ok(f.size<20_000_000);
  assert.equal(old.key.replace(f.old_sha,f.sha),f.key);
  next.files[j]={...old,key:f.key,size:f.size,sha:f.sha};
 }
 next.size=next.files.reduce((n,f)=>n+f.size,0);
 next.sha=digest(JSON.stringify(next.files));
 next.legacy=[...new Set([...prev.legacy,prev.sha])];
 // Never change access, terms version, offer identity, filenames or prices.
 for(const k of Object.keys(prev))if(!['size','sha','legacy','files'].includes(k))assert.deepEqual(next[k],prev[k],prev.slug+' '+k);
}
writeFileSync(file,data.slice(0,start)+JSON.stringify(out,null,2)+data.slice(end+1));
for(const spec of manifest.assets??[]){
 assert.match(spec.asset,/^[a-z0-9-]+\.(?:webp|jpg)$/);
 assert.match(spec.output,/^\/(?:shop\/activity\/[a-z0-9-]+\/colouring-revised-cover\.webp|activity-books\/hb-[a-f0-9]{32}\/pages\/\d{2}\.jpg)$/);
 const img=readFileSync(join(assets,spec.asset)); assert.equal(digest(img),spec.new_sha);
 const t=join(production,'public',spec.output.slice(1));
 if(spec.prior_asset_sha)assert.equal(digest(readFileSync(t)),spec.prior_asset_sha);
 mkdirSync(dirname(t),{recursive:true});writeFileSync(t,img);
 for(const [p,old] of (spec.rewrite??[])){
  assert.match(p,/^\/shop\/(?:activity\/[a-z0-9-]+\/|activity-packs\/)index\.html$/);
  assert.match(old,/^https:\/\/i\.etsystatic\.com\//);
  const f=join(production,'public',p.slice(1)),html=readFileSync(f,'utf8');
  const anchor='src="'+old+'"'; assert.equal(html.split(anchor).length,2);
  writeFileSync(f,html.replace(anchor,'src="'+spec.output+'"'));
 }
}
const {DIRECT_PACKS}=await import(pathToFileURL(join(production,'lib/phonics-live/pack-catalog.mjs')));
const policy=await import(pathToFileURL(join(production,'lib/phonics-live/seller-policy.mjs')));
assert.equal(DIRECT_PACKS.length,25);
for(const p of manifest.packs){
 const hit=DIRECT_PACKS.find(x=>p.slug===x.slug);
 assert.deepEqual(policy.packFiles(hit,p.pack_prior_sha),hit.files);
}
console.log('STAGED_EXISTING_OFFERS_ONLY '+manifest.packs.length);
