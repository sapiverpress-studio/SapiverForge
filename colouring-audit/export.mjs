import { getStore } from '@netlify/blobs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { DIRECT_PACKS } from '../lib/phonics-live/pack-catalog.mjs';
import { packFiles } from '../lib/phonics-live/seller-policy.mjs';
const { NETLIFY_AUTH_TOKEN: token }=process.env;
assert.ok(token);
const site='47bda30e-4698-4cf5-bcd4-d59785e1f399', deployed='6b251dc28c1efd9e20554e36';
async function snapshot(){
 const r=await fetch('https://api.netlify.com/api/v1/sites/'+site,{headers:{Authorization:'Bearer '+token}});
 assert.ok(r.ok);
 assert.equal((await r.json()).published_deploy.id,deployed,'The published baseline changed; abort audit.');
}
await snapshot();
const older=new Set(['railway-station-adventure','post-a-letter','kitchen-band']);
const targeted=[...DIRECT_PACKS.filter(p=>!p.phonicsBundle&&!older.has(p.slug)),...JSON.parse(readFileSync('release-transfer-20261217/release-catalog.json','utf8')).packs];
const store=getStore({siteID:site,name:'private-phonics-downloads',token,consistency:'strong'});
const seen=new Set(), outputs=[];
mkdirSync('work/verified',{recursive:true});
for(const p of targeted){
 assert.match(p.slug,/^[a-z0-9-]+$/);
 let counter=0;
 for(const f of packFiles(p)){
  if(!['zip','pdf'].includes(f.kind)||f.name.toLowerCase().includes('start here')||seen.has(f.key))continue;
  assert.ok(f.size>0&&f.size<20_000_000);
  assert.match(f.sha,/^[a-f0-9]{64}$/);
  const raw=await store.get(f.key,{type:'arrayBuffer'});
  assert.ok(raw,'A manifest entry was not present');
  const b=Buffer.from(raw);
  assert.equal(b.length,f.size);
  assert.equal(createHash('sha256').update(b).digest('hex'),f.sha);
  const fname=p.slug+'-'+String(++counter).padStart(2,'0')+'.'+f.kind;
  writeFileSync('work/verified/'+fname,b,{flag:'wx',mode:0o600});
  outputs.push({slug:p.slug,kind:f.kind,name:f.name,fname,sha:f.sha,size:f.size});
  seen.add(f.key);
 }
 console.log('Verified colouring audit inputs for '+p.slug);
}
assert.ok(outputs.length>0&&outputs.length<=61);
await snapshot();
writeFileSync('work/ledger.json',JSON.stringify(outputs));
