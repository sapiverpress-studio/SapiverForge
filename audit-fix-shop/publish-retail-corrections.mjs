import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import {join} from 'node:path';
const [pro,qa,input]=process.argv.slice(2);
const BASE=process.env.MUSIC_BASELINE, TOKEN=process.env.NETLIFY_AUTH_TOKEN, site='47bda30e-4698-4cf5-bcd4-d59785e1f399',home='https://suite.sapiverpress.co.uk';
assert.ok(TOKEN&&process.env.GITHUB_REF_NAME==='release/retail-audit-fixes-20261222'&&process.env.RELEASE_INTENT==='retail-audit-corrections-20261222');
const manifest=JSON.parse(fs.readFileSync(join(qa,'manifest.json')));assert.ok(manifest.offers.length>=84);
const H=b=>createHash('sha256').update(b).digest('hex');
const api=async p=>{const r=await fetch('https://api.netlify.com/api/v1/'+p,{headers:{Authorization:'Bearer '+TOKEN},redirect:'error',signal:AbortSignal.timeout(35000)});assert.ok(r.ok,p);return r.json();};
const funcs=d=>(d.available_functions??[]).map(f=>f.n+':'+f.r).sort();
const before=funcs(await api('deploys/'+BASE));assert.ok(before.length>0);
assert.equal((await api('sites/'+site)).published_deploy.id,BASE,'Production moved; do not publish');
const verifyFileList=['/shop/','/shop/activity/float-or-sink/','/shop/activity/woodland-tracks/','/shop/merch/library-bag/'];
for(const offer of manifest.offers.filter(x=>x.slug.endsWith('-activity-pack')&&!x.slug.endsWith('-with-activity-pack')))verifyFileList.push('/shop/books/activity-packs/'+offer.slug.slice(0,-14)+'/');
const extraFiles=[];
const overlay=join(input,'daily-overlay');
if(fs.existsSync(overlay))for(const sub of fs.readdirSync(overlay,{recursive:true,withFileTypes:true})){if(sub.isFile()){const path=join(sub.parentPath??sub.path,sub.name).slice(overlay.length);extraFiles.push(path.endsWith('/index.html')?path.slice(0,-10):path);}}
for(const path of verifyFileList.filter(x=>x.includes('/activity-packs/')))for(const tag of ['cover','exercise','maze','colour','application','create','wordsearch'])extraFiles.push(path+tag+'.webp');
const verifyPaths=[...new Set([...verifyFileList,...extraFiles])];
const localPath=path=>join(pro,'public',path.slice(1),path.endsWith('/')?'index.html':'');
for(const path of verifyPaths)assert.ok(fs.existsSync(localPath(path)),path);
console.log('ONE_COMBINED_RETAIL_DEPLOY_STARTING');
const raw=execFileSync('npx',['--yes','netlify-cli@27.5.2','deploy','--prod','--no-build','--dir=public','--site='+site,'--json','--message=Hen and Bea independent audit corrections'],{cwd:pro,encoding:'utf8',maxBuffer:4_000_000,timeout:600_000});
const id=JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1)).deploy_id;assert.match(id,/^[a-f0-9]{24}$/);assert.notEqual(id,BASE);
console.log('RETAIL_DEPLOY_CREATED',id);
assert.equal((await api('sites/'+site)).published_deploy.id,id);
assert.deepEqual(funcs(await api('deploys/'+id)),before);
const get=async url=>{for(let i=0;;i++)try{return await fetch(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(35000)})}catch(e){if(i===3)throw e;await new Promise(r=>setTimeout(r,1000*(i+1)));}};
for(let i=0;i<verifyPaths.length;i+=4)await Promise.all(verifyPaths.slice(i,i+4).map(async path=>{const res=await get(home+path);assert.ok(res.ok,path);assert.equal(H(Buffer.from(await res.arrayBuffer())),H(fs.readFileSync(localPath(path))),path);}));
for(let i=0;i<manifest.offers.length;i+=3){
 await Promise.all(manifest.offers.slice(i,i+3).map(async o=>{
  const u=home+'/api/phonics-live?'+(o.slug==='first-sounds'?'':'pack='+encodeURIComponent(o.slug)+'&');
  const status=await get(u+'action=status');assert.ok(status.ok,o.slug);assert.deepEqual(await status.json(),{ready:true},o.slug);
  const review=await get(u+'action=review');assert.ok(review.ok,o.slug);const html=await review.text();assert.ok(html.includes('£'+(o.pence/100).toFixed(2))&&html.includes('instant_download'),o.slug);
  assert.equal((await get(u+'action=download&file=1')).status,403,o.slug);
 }));
}
console.log('ALL_LIVE_RETAIL_REVIEW_PATHS_VERIFIED',manifest.offers.length,id);
