// Usage: node make-transfer.mjs public.pem retail-directory transfer-directory
// retail-directory contains pdf/, covers/, and video/.
import assert from 'node:assert/strict';
import {constants,createCipheriv,createHash,createPublicKey,publicEncrypt,randomBytes} from 'node:crypto';
import {mkdtempSync,readdirSync,lstatSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
const [pem,retail,target]=process.argv.slice(2).map(x=>resolve(x));
assert.ok(pem&&retail&&target);
const publicKey=createPublicKey(readFileSync(pem)); assert.equal(publicKey.asymmetricKeyType,'rsa'); assert.equal(publicKey.asymmetricKeyDetails.modulusLength,3072);
const H=b=>createHash('sha256').update(b).digest('hex');
const rules={pdf:/^[a-z0-9][a-z0-9-]+\.pdf$/,covers:/^[a-z0-9][a-z0-9-]+\.(webp|jpg|png)$/,video:/^[a-z0-9][a-z0-9-]+\.mp4$/};
const entries=[];
for(const [dir,regex] of Object.entries(rules)){
 const names=readdirSync(join(retail,dir)).sort();
 assert.equal(lstatSync(join(retail,dir)).isDirectory(),true);
 assert.equal(lstatSync(join(retail,dir)).isSymbolicLink(),false);
 for(const name of names){
  assert.match(name,regex);
  const path=join(retail,dir,name);
  const s=lstatSync(path); assert.ok(s.isFile()&&!s.isSymbolicLink()&&s.size>0&&s.size<20_000_000);
  const bytes=readFileSync(path);
  if(dir==='pdf')assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
  if(dir==='video')assert.equal(bytes.subarray(4,8).toString(),'ftyp');
  if(/\.webp$/.test(name))assert.equal(bytes.subarray(8,12).toString(),'WEBP');
  if(/\.png$/.test(name))assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  if(/\.jpg$/.test(name))assert.equal(bytes.subarray(0,3).toString('hex'),'ffd8ff');
  entries.push({path:dir+'/'+name,bytes:s.size,sha:H(bytes)});
 }
}
for(const [dir,count] of Object.entries({pdf:7,covers:8,video:8})) assert.equal(entries.filter(e=>e.path.startsWith(dir+'/')).length,count);
assert.ok(entries.some(e=>e.path==='video/music-house-bundle.mp4'));
const declared=entries.reduce((a,x)=>a+x.bytes,0); assert.ok(declared<155_000_000);
const manifest=Buffer.from(JSON.stringify({schema:'music-house-private-transfer-v1',keyId:'music-house-books-20261219-v1',entries})+'\n');
const temp=mkdtempSync(join(tmpdir(),'music-book-transfer-'));
try{
 const zPath=join(temp,'payload.zip');
 execFileSync('zip',['-q','-0','-X',zPath,...entries.map(e=>e.path)],{cwd:retail,stdio:'pipe'});
 const plain=readFileSync(zPath);
 assert.ok(plain.length>=declared&&plain.length<declared+200_000);
 const aes=randomBytes(32), iv=randomBytes(12), cipher=createCipheriv('aes-256-gcm',aes,iv);
 cipher.setAAD(manifest);
 const encrypted=Buffer.concat([cipher.update(plain),cipher.final(),cipher.getAuthTag()]);
 const envelope={schema:'music-house-private-envelope-v1',aadSha:H(manifest),key:publicEncrypt({key:publicKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},aes).toString('base64'),iv:iv.toString('base64'),parts:[]};
 mkdirSync(target,{recursive:true});assert.equal(readdirSync(target).length,0,'Transfer output must be empty to avoid stale files');
 // Keep each part well inside ordinary GitHub browser file-upload limits.
 const pieceBytes=12_000_000;
 for(let i=0;i*pieceBytes<encrypted.length;i++){
  const b=encrypted.subarray(i*pieceBytes,Math.min(encrypted.length,(i+1)*pieceBytes)),name='part-'+String(i).padStart(3,'0')+'.bin';
  writeFileSync(join(target,name),b,{mode:0o600});envelope.parts.push({name,bytes:b.length,sha:H(b)});
 }
 writeFileSync(join(target,'manifest.json'),manifest,{mode:0o600});
 writeFileSync(join(target,'envelope.json'),JSON.stringify(envelope,null,2)+'\n',{mode:0o600});
 console.log('MUSIC_TRANSFER_READY '+entries.length+' verified assets / '+envelope.parts.length+' encrypted upload parts');
}finally{rmSync(temp,{recursive:true,force:true});}
