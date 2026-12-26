import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
const site='47bda30e-4698-4cf5-bcd4-d59785e1f399',account='68fe379a6eae166922e06395';
const baseline='6b2b992dc631008e3255b1e8',token=process.env.NETLIFY_AUTH_TOKEN;
const key='MUSIC_DISCOVERY_RELEASE_TRANSFER_20261226';
const input=process.argv[2];
const src=dirname(fileURLToPath(import.meta.url));
const manifest={size:16868802,sha:'6f70ff19321b16553be26174ec9c5378133fb08ea3fba91f3bd579af3f6668dc',files:JSON.parse(fs.readFileSync(join(input,'retail-release-integrity.json')))};
const hash=b=>createHash('sha256').update(b).digest('hex');
const ep='accounts/'+account+'/env/'+key+'?site_id='+site;
const call=async(p,method='GET')=>{
 const r=await fetch('https://api.netlify.com/api/v1/'+p,{method,headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(30_000)});
 assert.ok(r.ok,'Netlify transfer setup returned '+r.status);return method==='DELETE'?null:r.json();
};
assert.ok(token&&process.env.GITHUB_REPOSITORY==='sapiverpress-studio/SapiverForge');
assert.equal((await call('sites/'+site)).published_deploy.id,baseline,'Production changed; stop before stock');
const set=await call(ep);
const url=set.values?.find(row=>row.context==='dev')?.value;
assert.ok(url,'Private one-time transfer is unavailable');
const u=new URL(url);assert.equal(u.protocol,'https:');assert.ok(/^sdmnt[a-z0-9]+\.oaiusercontent\.com$/.test(u.hostname));
const b=await (async()=>{try{
 const r=await fetch(u,{redirect:'follow',signal:AbortSignal.timeout(160000)});
 assert.ok(r.ok);return Buffer.from(await r.arrayBuffer());
}catch{throw Error('Private one-time transfer unavailable');}})();
assert.equal(b.length,manifest.size);assert.equal(hash(b),manifest.sha);
await call(ep,'DELETE');
fs.mkdirSync(input,{recursive:true,mode:0o700});
const z=join(input,'transfer.zip');fs.writeFileSync(z,b,{mode:0o600});
const names=execFileSync('unzip',['-Z1',z],{encoding:'utf8'}).trim().split('\n').sort();
assert.deepEqual(names,Object.keys(manifest.files).sort());
assert.ok(names.every(n=>/^[A-Za-z0-9_-]+\.pdf$/.test(n)));
execFileSync('unzip',['-q',z,'-d',input]);
for(const n of names){const bits=fs.readFileSync(join(input,n));assert.equal(bits.length,manifest.files[n].size);assert.equal(hash(bits),manifest.files[n].sha);}
console.log('MUSIC_DISCOVERY_SECURE_TRANSFER_VERIFIED');
