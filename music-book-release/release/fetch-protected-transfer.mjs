// Download only the approved encrypted transport; never log the URL or headers.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
const ENV=process.env, sha='6f88e71999c4f9b672578d5830db460c6229b695b6538de33cad082e9369519b', size=68424554;
const H=b=>createHash('sha256').update(b).digest('hex');
const names=['manifest.json','envelope.json',...Array.from({length:6},(_,i)=>'part-'+String(i).padStart(3,'0')+'.bin')];
const manifestSha='17bd99e3a0a0bdd3b2999fb928926db119cdb2561b3d5d3390e105cd9a361169',envelopeSha='c905ccabf0a24f81195d94b2669ae92a36ea78572a6f1851f3b8338c460547f9';
const verifyUrl=input=>{
 let u;try{u=new URL(input)}catch{throw Error('Invalid private transfer address')}
 assert.ok(u.protocol==='https:'&&u.hostname==='sdmntprdenmarkeast.oaiusercontent.com'&&u.port===''&&!u.username&&!u.password,'Unexpected protected transfer host');
 return u;
};
try{
 assert.equal(ENV.GITHUB_REPOSITORY,'sapiverpress-studio/SapiverForge');
 assert.ok(process.argv[2]);assert.match(sha??'',/^[a-f0-9]{64}$/);
 assert.ok(Number.isSafeInteger(size)&&size>60_000_000&&size<85_000_000);
 let url=verifyUrl(ENV.MUSIC_BOOK_ENCRYPTED_TRANSFER_URL), response;
 for(let hop=0;hop<=2;hop++){
  try { response=await fetch(url,{redirect:'manual',headers:{Accept:'application/octet-stream'},signal:AbortSignal.timeout(90_000)}); }
  catch { throw Error('Protected transfer request timed out or disconnected') }
  if([301,302,303,307,308].includes(response.status)){
   if(hop===2)throw Error('Too many protected transfer redirects');
   try{url=verifyUrl(new URL(response.headers.get('location')??'',url));}catch{throw Error('Invalid protected transfer redirect')}
  }else break;
 }
 assert.equal(response.status,200,'Protected transfer HTTP '+response.status);
 assert.ok(response.body,'Protected transfer response missing body');
 const declared=response.headers.get('Content-Length');if(declared)assert.equal(Number(declared),size,'Unexpected declared transfer size');
 let got=0;const chunks=[];
 for await(const chunk of response.body){
  got+=chunk.length;assert.ok(got<=size,'Transfer exceeded pinned length');chunks.push(chunk);
 }
 assert.equal(got,size,'Encrypted ZIP length');
 const data=Buffer.concat(chunks);assert.equal(H(data),sha,'Encrypted ZIP SHA256');
 const tmp=mkdtempSync(join(ENV.RUNNER_TEMP??tmpdir(),'music-transport-')),out=resolve(process.argv[2]);
 try{
  const z=join(tmp,'transport.zip');writeFileSync(z,data,{mode:0o600});
  const archived=execFileSync('unzip',['-Z1',z],{encoding:'utf8',maxBuffer:10_000,stdio:['ignore','pipe','ignore']}).trim().split('\n');
  assert.equal(archived.length,names.length,'Unexpected number of ZIP entries');
  assert.deepEqual(archived.toSorted(),names.toSorted(),'Unexpected or duplicate ZIP entries');
  const extract=(n,cap)=>execFileSync('unzip',['-p','-qq',z,n],{maxBuffer:cap,stdio:['ignore','pipe','ignore']});
  const manifest=extract(names[0],20_000), envelope=extract(names[1],20_000);
  assert.equal(H(manifest),manifestSha,'Manifest digest');assert.equal(H(envelope),envelopeSha,'Envelope digest');
  const e=JSON.parse(envelope);
  assert.equal(e.aadSha,manifestSha);
  assert.deepEqual(e.parts.map(x=>x.name),names.slice(2));
  const parts=e.parts.map(p=>{
   assert.ok(Number.isSafeInteger(p.bytes)&&p.bytes>0&&p.bytes<=12_000_000);
   const b=extract(p.name,12_001_000);assert.equal(b.length,p.bytes);assert.equal(H(b),p.sha);return b;
  });
  mkdirSync(out,{recursive:true,mode:0o700});assert.equal(readdirSync(out).length,0);
  for(const [i,b] of [manifest,envelope,...parts].entries())writeFileSync(join(out,names[i]),b,{mode:0o600});
  console.log('MUSIC_PROTECTED_CIPHERTEXT_VERIFIED '+names.length+' assets; '+size+' bytes; no production write');
 }finally{rmSync(tmp,{recursive:true,force:true});}
}catch(e){
 const msg=String(e?.message??'Protected transfer failed');
 console.error(/https?:|oaiusercontent|secret/i.test(msg)?'Protected transfer verification failed':msg.slice(0,200));process.exitCode=1;
}
