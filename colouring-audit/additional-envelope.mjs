import {createHash,randomBytes,createCipheriv,publicEncrypt,constants} from 'node:crypto';
import {readdirSync,readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const pub=readFileSync('colouring-audit/recipient.pem');
const ledger=JSON.parse(readFileSync('work/ledger.json','utf8'));
const data=[];
for(const n of readdirSync('work').filter(s=>/^[a-z0-9-]+\.zip$/.test(s)))data.push({n,p:'work/'+n});
for(const item of ledger.filter(x=>/^(winter-star-hunt|winter-music-parade|woodland-adventure|christmas-adventure)$/.test(x.slug)))data.push({n:'original-'+item.fname,p:'work/verified/'+item.fname});
mkdirSync('work/encrypted',{recursive:true});
for(const {n,p} of data){
 const b=readFileSync(p);assert.ok(b.length>0&&b.length<24_000_000);
 const key=randomBytes(32),iv=randomBytes(12),sha=createHash('sha256').update(b).digest('hex'),aad=n+':'+sha;
 const c=createCipheriv('aes-256-gcm',key,iv);c.setAAD(Buffer.from(aad));
 const body=Buffer.concat([c.update(b),c.final(),c.getAuthTag()]);
 const entry={name:n,sha,iv:iv.toString('base64'),wrapped:publicEncrypt({key:pub,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},key).toString('base64')};
 writeFileSync('work/encrypted/'+n+'.json',JSON.stringify(entry));
 writeFileSync('work/encrypted/'+n+'.bin',body);
}
assert.ok(data.length>0);
console.log('Encrypted review exports:',data.length);
