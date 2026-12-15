import {getStore} from '@netlify/blobs';
import assert from 'node:assert/strict';
import {createHash,randomBytes,createCipheriv,publicEncrypt,constants} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const {AUDIT_SLUG:slug,AUDIT_PUB:publicKeyBase64,NETLIFY_AUTH_TOKEN:token,REPO_ROOT}=process.env;
const {findPack}=await import(pathToFileURL(REPO_ROOT+'/lib/phonics-live/pack-catalog.mjs'));
const pack=findPack(slug);assert.ok(pack&&!pack.phonicsBundle&&pack.files?.length);
const store=getStore({siteID:'47bda30e-4698-4cf5-bcd4-d59785e1f399',name:'private-phonics-downloads',token,consistency:'strong'});
const manifest=[];
const key=randomBytes(32);const wrapped=publicEncrypt({key:Buffer.from(publicKeyBase64,'base64'),format:'der',type:'spki',padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},key);
for(const [i,file] of pack.files.entries()){
 const b=Buffer.from(await store.get(file.key,{type:'arrayBuffer'}));
 const sha=createHash('sha256').update(b).digest('hex');assert.equal(sha,file.sha);assert.equal(b.length,file.size);
 const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);const n='asset-'+String(i+1).padStart(2,'0')+'.bin';const aad=slug+':'+n+':'+sha;
 c.setAAD(Buffer.from(aad));
 writeFileSync('phonics-audit/'+n,Buffer.concat([c.update(b),c.final(),c.getAuthTag()]));
 manifest.push({name:file.name,kind:file.kind,sha,size:b.length,n,iv:iv.toString('base64'),aad});
}
writeFileSync('phonics-audit/manifest.json',JSON.stringify({slug,wrapped:wrapped.toString('base64'),manifest}));
console.log('AUDIT_EXPORT_VERIFIED '+slug+' '+manifest.length);
