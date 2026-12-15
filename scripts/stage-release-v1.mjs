import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {constants,createDecipheriv,createHash,privateDecrypt} from 'node:crypto';
import {inflateSync} from 'node:zlib';
import {getStore} from '@netlify/blobs';
const directId='47bda30e-4698-4cf5-bcd4-d59785e1f399';
const etsyId='d1753fca-2098-4b96-a684-75921df7c3da';
const oldDeploy='6b216bfb761f9798a19d3851';
const token=process.env.NETLIFY_AUTH_TOKEN;
assert.ok(token);
const opt={token,consistency:'strong'};
const active=await fetch('https://api.netlify.com/api/v1/sites/'+directId,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(15000)});
assert.ok(active.ok);
assert.equal((await active.json()).published_deploy?.id,oldDeploy,'Published baseline changed: do not replace it.');
const stock=getStore({...opt,siteID:directId,name:'private-phonics-downloads'});
const keys=getStore({...opt,siteID:directId,name:'phonics-listen-correction-staging'});
const etsy=getStore({...opt,siteID:etsyId,name:'sapiver-poster-uploads'});
const id='hen-bea-qa-release-v1';
const slot='9e573ce2a1774128a538cad68185e741';
const stage=await keys.get(id,{type:'json'});
assert.ok(stage?.privateKey&&stage.expires>Date.now(),'Scoped transfer unavailable');
const SHA=b=>createHash('sha256').update(b).digest('hex');
function parse(base,p,size){
 let cur=0,w=0;const out=Buffer.alloc(size);
 while(cur<p.length){
  const n=p[cur++];let i,len;
  if(n===1){i=p.readUInt32BE(cur);len=p.readUInt32BE(cur+4);cur+=8;
   assert.ok(len>0&&i+len<=base.length&&w+len<=size);
   base.copy(out,w,i,i+len);
  }else{
   assert.equal(n,2);len=p.readUInt32BE(cur);cur+=4;
   assert.ok(len>0&&cur+len<=p.length&&w+len<=size);
   p.copy(out,w,cur,cur+len);cur+=len;
  }w+=len;
 }
 assert.equal(w,size);return out;
}
const top=resolve(process.argv[2]);
const all=[];
for(const sub of readdirSync(top,{withFileTypes:true}).filter(x=>x.isDirectory()).sort((a,b)=>a.name.localeCompare(b.name))){
 const at=resolve(top,sub.name);
 const m=JSON.parse(readFileSync(resolve(at,'manifest.json'),'utf8'));
 const auth=Buffer.from(m.manifest,'base64');const doc=JSON.parse(auth);
 assert.deepEqual(doc,m.doc);assert.equal(doc.protocol,id);
 const key=privateDecrypt({key:stage.privateKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},Buffer.from(m.wrapped,'base64'));
 const blob=Buffer.concat(m.parts.map((f,i)=>{
  assert.equal(f.name,'part-'+String(i).padStart(3,'0')+'.bin');
  const b=readFileSync(resolve(at,f.name)); assert.equal(b.length,f.length);assert.equal(SHA(b),f.sha);return b;
 }));
 const c=createDecipheriv('aes-256-gcm',key,Buffer.from(m.iv,'base64'));
 c.setAAD(auth);c.setAuthTag(blob.subarray(-16));
 const plain=Buffer.concat([c.update(blob.subarray(0,-16)),c.final()]);
 for(const f of doc.files){
  assert.ok(f.start>=0&&f.length>0&&f.start+f.length<=plain.length&&f.size>128&&f.size<20_000_000&&['pdf','zip'].includes(f.kind));
  assert.match(f.baseKey,/^[a-z0-9-]+\.(?:pdf|zip)$/);
  const base=Buffer.from(await stock.get(f.baseKey,{type:'arrayBuffer'}));
  assert.equal(SHA(base),f.oldSha);
  const data=parse(base,inflateSync(plain.subarray(f.start,f.start+f.length),{maxOutputLength:40_000_000}),f.size);
  assert.equal(SHA(data),f.sha);
  assert.ok(data.subarray(0,4).equals(Buffer.from(f.kind==='pdf'?'%PDF':'PK\x03\x04')));
  if(f.direct){
   const {slug,part}=f.direct;
   assert.match(slug,/^[a-z0-9-]+$/);
   const dst=slug+(part===null?'-':'-download-'+part+'-')+f.sha+'.'+f.kind;
   await stock.set(dst,data,{onlyIfNew:true});
   assert.equal(SHA(Buffer.from(await stock.get(dst,{type:'arrayBuffer'}))),f.sha);
  }
  if(f.etsy&&f.etsy.canAppend){
   const label=f.sha.slice(0,32),pieces=[];
   for(let start=0,i=0;start<data.length;start+=4_000_000,i++){
    const key='uploads/'+label+'/delivery/'+i;
    await etsy.set(key,data.subarray(start,start+4_000_000),{onlyIfNew:true});
    pieces.push(Buffer.from(await etsy.get(key,{type:'arrayBuffer'})));
   }
   assert.equal(SHA(Buffer.concat(pieces)),f.sha);
   all.push({...f.etsy,id:f.id,label,size:f.size,kind:f.kind,sha:f.sha,pieces:pieces.length});
  }
  console.log('HEN_BEA_RELEASE_ASSET_VERIFIED '+f.id+' '+f.sha);
 }
}
assert.ok(all.length>0&&new Set(all.map(f=>f.id)).size===all.length);
const manifest={release:id,files:all};
await etsy.setJSON('uploads/'+slot+'/state',manifest,{onlyIfNew:true});
assert.deepEqual(await etsy.get('uploads/'+slot+'/state',{type:'json'}),manifest);
await keys.delete(id);
console.log('HEN_BEA_RELEASE_ETSY_STAGED '+all.length+' files');
