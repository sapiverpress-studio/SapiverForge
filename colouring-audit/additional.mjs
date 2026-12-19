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
 const cur=(await r.json()).published_deploy.id; assert.match(cur,/^[0-9a-f]{24}$/); return cur;
}
const version=await snapshot();
const requested=new Set(['winter-star-hunt','winter-music-parade','woodland-adventure','christmas-adventure']);
const targeted=DIRECT_PACKS.filter(p=>requested.has(p.slug));
assert.equal(targeted.length,4);
const store=getStore({siteID:site,name:'private-phonics-downloads',token,consistency:'strong'});
const seen=new Set(), outputs=[];
mkdirSync('work/verified',{recursive:true});
for(const p of targeted){
 assert.match(p.slug,/^[a-z0-9-]+$/);
 let counter=0;
 for(const f of packFiles(p).slice(0,1)){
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
const ending=await snapshot(); assert.equal(ending,version,'Site changed mid-export; recheck runtime offers.');
writeFileSync('work/ledger.json',JSON.stringify(outputs));
