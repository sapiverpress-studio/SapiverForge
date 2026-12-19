// The live workflow alone may retrieve the short-lived key. Without a Netlify token,
// this code cannot open production ciphertext. Local test mode uses synthetic stock only.
import assert from 'node:assert/strict';
import {constants,createDecipheriv,createHash,privateDecrypt} from 'node:crypto';
import {mkdirSync,mkdtempSync,readdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
const [buildReference,transfer,dest,mode]=process.argv.slice(2);
assert.ok(buildReference&&transfer&&dest);
const base='6b26555ee71c800430dd0b25', siteID='47bda30e-4698-4cf5-bcd4-d59785e1f399';
const id='music-house-books-20261219-v1',H=b=>createHash('sha256').update(b).digest('hex');
const input=resolve(transfer),target=resolve(dest);
const part=p=>readFileSync(join(input,p));
const manifest=part('manifest.json');
const m=JSON.parse(manifest), envelope=JSON.parse(part('envelope.json'));
assert.equal(m.schema,'music-house-private-transfer-v1');
assert.equal(envelope.schema,'music-house-private-envelope-v1');
assert.equal(m.keyId,id);assert.equal(envelope.aadSha,H(manifest));
const entries=m.entries;
assert.ok(entries.length===23&&new Set(entries.map(x=>x.path)).size===entries.length);
const rules={pdf:/^[a-z0-9][a-z0-9-]+\.pdf$/,covers:/^[a-z0-9][a-z0-9-]+\.(webp|jpg|png)$/,video:/^[a-z0-9][a-z0-9-]+\.mp4$/};
for(const e of entries){
 const [a,b,rest]=e.path.split('/');
 assert.ok(!rest&&rules[a]?.test(b));
 assert.match(e.sha,/^[a-f0-9]{64}$/);
 assert.ok(Number.isSafeInteger(e.bytes)&&e.bytes>0&&e.bytes<20_000_000);
}
for(const [dir,count] of Object.entries({pdf:7,covers:8,video:8})) assert.equal(entries.filter(e=>e.path.startsWith(dir+'/')).length,count);
let privateKey;
if(mode==='--test-local'){
 assert.ok(!process.env.NETLIFY_AUTH_TOKEN&&buildReference.startsWith('/tmp/'));
 privateKey=readFileSync(buildReference);
}else{
 const token=process.env.NETLIFY_AUTH_TOKEN;
 assert.ok(token&&buildReference.startsWith('/')&&process.env.RUNNER_TEMP);
 const {getStore}=await import('@netlify/blobs');
 const s=await fetch('https://api.netlify.com/api/v1/sites/'+siteID,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(30000)});
 assert.ok(s.ok);assert.equal((await s.json()).published_deploy?.id,base);
 const ticket=await getStore({siteID,token,consistency:'strong',name:'phonics-listen-correction-staging'}).get(id,{type:'json'});
 assert.ok(ticket?.privateKey&&ticket.expires>Date.now());
 privateKey=ticket.privateKey;
}
const size=entries.reduce((sum,f)=>sum+f.bytes,0);
assert.ok(size<155_000_000&&envelope.parts.length>=1&&envelope.parts.length<=14);
const chunks=envelope.parts.map((p,i)=>{
 assert.equal(p.name,'part-'+String(i).padStart(3,'0')+'.bin');
 const b=part(p.name);assert.equal(b.length,p.bytes);assert.ok(b.length>0&&b.length<=12_000_000);
 assert.equal(H(b),p.sha); return b;
});
const ct=Buffer.concat(chunks);
assert.ok(ct.length>size&&ct.length<size+200_016);
const key=privateDecrypt({key:privateKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},Buffer.from(envelope.key,'base64'));
assert.equal(key.length,32);const iv=Buffer.from(envelope.iv,'base64');assert.equal(iv.length,12);
const dec=createDecipheriv('aes-256-gcm',key,iv);dec.setAAD(manifest);dec.setAuthTag(ct.subarray(-16));
const b=Buffer.concat([dec.update(ct.subarray(0,-16)),dec.final()]);
const temp=mkdtempSync(join(process.env.RUNNER_TEMP??tmpdir(),'music-open-'));
try {
 const p=join(temp,'private.zip');writeFileSync(p,b,{mode:0o600});
 const names=execFileSync('unzip',['-Z1',p],{encoding:'utf8'}).trim().split('\n');assert.deepEqual(names,entries.map(x=>x.path));
 const verified=entries.map(e=>{
  const bytes=execFileSync('unzip',['-p','-qq',p,e.path],{maxBuffer:20_000_000});
  assert.equal(bytes.length,e.bytes);assert.equal(H(bytes),e.sha);
  return [e.path,bytes];
 });
 mkdirSync(target,{recursive:true,mode:0o700});assert.equal(readdirSync(target).length,0);
 for(const [f,bytes] of verified){
  const folder=join(target,f.split('/')[0]);mkdirSync(folder,{recursive:true,mode:0o700});writeFileSync(join(target,f),bytes,{mode:0o600});
 }
 console.log('MUSIC_TRANSFER_OPENED '+verified.length+' exact private assets');
}finally{rmSync(temp,{recursive:true,force:true});}
