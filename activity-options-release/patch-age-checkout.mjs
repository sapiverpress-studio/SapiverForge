import assert from 'node:assert/strict';
import fs from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const [root,offersPath]=process.argv.slice(2).map(p=>resolve(p));
const dir='lib/phonics-live/', read=p=>fs.readFileSync(join(root,p),'utf8'),write=(p,s)=>fs.writeFileSync(join(root,p),s);
const H=x=>createHash('sha256').update(x).digest('hex');
const existing=(await import(pathToFileURL(join(root,dir,'pack-catalog.mjs')))).DIRECT_PACKS;
const offers=JSON.parse(fs.readFileSync(offersPath,'utf8'));
assert.equal(existing.length,33);assert.equal(offers.length,33);
const check=(s,a,b)=>{assert.equal(s.split(a).length,2,'Cannot locate exact patch anchor '+a);return s.replace(a,()=>b);};
for(const use of ['slug','sku','productId','priceId']){
 const all=[...existing,...offers].map(x=>x[use]).filter(Boolean);assert.equal(new Set(all).size,all.length,use);
}
for(const p of offers){
 assert.ok(/^[a-z0-9-]+$/.test(p.baseActivitySlug)&&['4-5','5-6','6-7'].includes(p.ageBand));
 assert.equal(p.slug,p.baseActivitySlug+'-ages-'+p.ageBand);
 assert.equal(p.pence,199);assert.equal(p.bundle,false);assert.equal(p.legacyRoute,false);
 assert.equal(p.size,p.files.reduce((sum,f)=>sum+f.size,0));assert.equal(p.sha,H(JSON.stringify(p.files)));
 assert.ok(p.files.every(f=>f.kind==='pdf'&&f.size>0&&f.size<20000000&&f.key.endsWith(f.sha+'.pdf')));
}
write(dir+'activity-age-catalog.mjs','export const ACTIVITY_AGE_OFFERS=Object.freeze('+JSON.stringify(offers,null,2)+'.map(Object.freeze));\n');
let catalogue=read(dir+'pack-catalog.mjs');
catalogue=check(catalogue,"import {MUSIC_BOOKS} from './music-book-catalog.mjs';","import {MUSIC_BOOKS} from './music-book-catalog.mjs';\nimport {ACTIVITY_AGE_OFFERS} from './activity-age-catalog.mjs';");
catalogue=check(catalogue,'...MUSIC_BOOKS]);','...MUSIC_BOOKS,...ACTIVITY_AGE_OFFERS]);');
write(dir+'pack-catalog.mjs',catalogue);
let policy=read(dir+'seller-policy.mjs');
policy=check(policy,'export const packPage=pack=>','export const packPage=pack=>pack.baseActivitySlug?"/shop/activity/"+pack.baseActivitySlug+"/":');
policy=check(policy,'export const packFormat=pack=>','export const packFormat=pack=>pack.ageBand?"One edition (ages "+pack.ageBand.replace("-","–")+") · "+pack.files.length+(pack.files.length===1?" PDF":" PDFs"):');
write(dir+'seller-policy.mjs',policy);
let adapter=read('netlify/functions/phonics-live.mjs');
const matches=[...adapter.matchAll(/DIRECT_PACKS\.length===33/g)];assert.equal(matches.length,1);
adapter=adapter.replace(matches[0][0],'DIRECT_PACKS.length===66');
write('netlify/functions/phonics-live.mjs',adapter);
