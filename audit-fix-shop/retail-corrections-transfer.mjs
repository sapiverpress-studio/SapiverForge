import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
const token=process.env.NETLIFY_AUTH_TOKEN;
const site='47bda30e-4698-4cf5-bcd4-d59785e1f399',acct='68fe379a6eae166922e06395',key='SHOP_AUDIT_RELEASE_TRANSFER_20261222';
const baseline=process.env.MUSIC_BASELINE;
assert.ok(token&&/^[a-f0-9]{24}$/.test(baseline)&&process.env.GITHUB_REF_NAME==='release/retail-audit-fixes-20261222');
const source=dirname(fileURLToPath(import.meta.url)),input=resolve(process.argv[2]);
const manifest=JSON.parse(fs.readFileSync(join(source,'retail-corrections-transfer.integrity.json')));
const H=b=>createHash('sha256').update(b).digest('hex');
const ep='accounts/'+acct+'/env/'+key+'?site_id='+site;
const get=async p=>{const r=await fetch('https://api.netlify.com/api/v1/'+p,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(30000)});assert.ok(r.ok,'Netlify GET '+r.status);return r.json();};
assert.equal((await get('sites/'+site)).published_deploy.id,baseline);
const entry=await get(ep);const value=entry.values?.find(row=>row.context==='dev')?.value;
assert.ok(value);
const urls=JSON.parse(value);
assert.ok(Array.isArray(urls)&&Array.isArray(manifest.parts)&&urls.length===manifest.parts.length&&urls.length===3);
const parts=await Promise.all(urls.map(async (url,i)=>{
 const u=new URL(url);assert.equal(u.protocol,'https:');assert.ok(/^sdmnt[a-z0-9]+\.oaiusercontent\.com$/.test(u.hostname));
 let part;
 try{const r=await fetch(u,{redirect:'follow',signal:AbortSignal.timeout(180000)});assert.ok(r.ok);part=Buffer.from(await r.arrayBuffer());}
 catch{throw Error('Private transfer part unavailable');}
 assert.equal(part.length,manifest.parts[i].size);assert.equal(H(part),manifest.parts[i].sha);return part;
}));
const b=Buffer.concat(parts);
assert.equal(b.length,manifest.size);assert.equal(H(b),manifest.sha);
fs.mkdirSync(input,{recursive:true,mode:0o700});
const z=join(input,'transfer.zip');fs.writeFileSync(z,b,{mode:0o600});
const names=execFileSync('unzip',['-Z1',z],{encoding:'utf8'}).trim().split('\n').sort();
assert.deepEqual(names,Object.keys(manifest.files).sort());
assert.ok(names.every(n=>/^(?:[a-z0-9-]+\.(?:pdf|webp|json)|daily-overlay\/shop\/activity\/[a-z0-9-]+\/(?:[a-z0-9_-]+\/)*[a-z0-9_.-]+\.(?:html|webp|png|jpe?g)|daily-corrections\/(?:daily-corrections\.json|[a-f0-9]{64}\.pdf))$/.test(n)&&!n.split('/').some(x=>x==='..'||x==='.')));
execFileSync('unzip',['-q',z,'-d',input]);
for(const n of names){const bytes=fs.readFileSync(join(input,n));assert.equal(bytes.length,manifest.files[n].size);assert.equal(H(bytes),manifest.files[n].sha);}
fs.unlinkSync(z); // root will remove one-use private transfer env after successful run; no unrelated configuration writes
console.log('AUDIT_REPLACEMENT_TRANSFER_VERIFIED',names.length);
