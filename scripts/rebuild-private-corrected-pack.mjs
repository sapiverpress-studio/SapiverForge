import {readFileSync} from 'node:fs';
import {privateDecrypt,createDecipheriv,constants,createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {getStore} from '@netlify/blobs';
const id='first-sounds-listening-v2';
const cfg={siteID:'47bda30e-4698-4cf5-bcd4-d59785e1f399',token:process.env.NETLIFY_AUTH_TOKEN,consistency:'strong'};
const keyStore=getStore({...cfg,name:'phonics-listen-correction-staging'});
const stock=getStore({...cfg,name:'private-phonics-downloads'});
const digest=b=>createHash('sha256').update(b).digest('hex');
const dir=process.argv[2];
const m=JSON.parse(readFileSync(dir+'/cipher.json','utf8'));
assert.match(m.sha,/^[a-f0-9]{64}$/);
assert.match(m.oldSha,/^[a-f0-9]{64}$/);
assert.ok(Number.isSafeInteger(m.size)&&m.size>1e6&&m.size<12e6);
assert.ok(Number.isSafeInteger(m.pieces)&&m.pieces>=1&&m.pieces<=25);
const newKey='first-sounds-'+m.sha+'.pdf';
const already=await stock.get(newKey,{type:'arrayBuffer'});
if(already){assert.equal(digest(Buffer.from(already)),m.sha);console.log('CORRECTED_PDF_VERIFIED '+m.sha);process.exit(0);}
const active=await keyStore.get(id,{type:'json'});
assert.ok(active?.expires>Date.now()&&active.privateKey,'Encrypted transfer key is missing or expired');
const key=privateDecrypt({key:active.privateKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},Buffer.from(m.wrapped,'base64'));
const encrypted=Buffer.from(Array.from({length:m.pieces},(_,i)=>readFileSync(dir+'/cipher-'+String(i).padStart(2,'0')+'.txt','utf8').trim()).join(''),'base64');
const cipher=createDecipheriv('aes-256-gcm',key,Buffer.from(m.iv,'base64'));
cipher.setAAD(Buffer.from(id+':'+m.oldSha+':'+m.sha+':'+m.size));
cipher.setAuthTag(encrypted.subarray(-16));
const p=inflateSync(Buffer.concat([cipher.update(encrypted.subarray(0,-16)),cipher.final()]),{maxOutputLength:12e6});
const old=await stock.get('first-sounds-'+m.oldSha+'.pdf',{type:'arrayBuffer'});assert.ok(old);
const base=Buffer.from(old);assert.equal(digest(base),m.oldSha);
let cur=0,out=0;const dst=Buffer.alloc(m.size);
while(cur<p.length){
 const opcode=p[cur++];
 if(opcode===1){
  assert.ok(cur+8<=p.length);
  const i=p.readUInt32BE(cur),n=p.readUInt32BE(cur+4);cur+=8;
  assert.ok(n>0&&i+n<=base.length&&out+n<=dst.length);
  base.copy(dst,out,i,i+n);out+=n;
 }else{
  assert.equal(opcode,2);assert.ok(cur+4<=p.length);
  const n=p.readUInt32BE(cur);cur+=4;
  assert.ok(n>0&&cur+n<=p.length&&out+n<=dst.length);
  p.copy(dst,out,cur,cur+n);cur+=n;out+=n;
 }
}
assert.equal(out,dst.length);
assert.equal(digest(dst),m.sha);
assert.ok(dst.subarray(0,5).equals(Buffer.from('%PDF-')));
const write=await stock.set(newKey,dst,{onlyIfNew:true});
assert.ok(write.modified);
const got=await stock.get(newKey,{type:'arrayBuffer'});
assert.ok(got&&got.byteLength===m.size&&digest(Buffer.from(got))===m.sha);
await keyStore.delete(id);
console.log('CORRECTED_PDF_VERIFIED '+m.sha);
