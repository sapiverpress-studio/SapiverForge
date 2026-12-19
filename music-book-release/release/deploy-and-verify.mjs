import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync,lstatSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve,join,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {getStore} from '@netlify/blobs';
const site='47bda30e-4698-4cf5-bcd4-d59785e1f399',base='6b26555ee71c800430dd0b25',origin='https://suite.sapiverpress.co.uk';
const token=process.env.NETLIFY_AUTH_TOKEN,mode=process.argv[3]??'--preflight';
assert.equal(process.env.MUSIC_BASELINE,base);
assert.ok(token&&process.env.RUNNER_TEMP&&process.argv[2]&&['--preflight','--deploy'].includes(mode));
const items=JSON.parse(readFileSync(resolve(process.argv[2]),'utf8'));
assert.equal(items.length,8);
const H=x=>createHash('sha256').update(x).digest('hex');
const home='/shop/books/';
const preserved=['/','/shop/for-grown-ups/','/shop/accessories/','/shop/merch/library-bag/','/shop/phonics-packs/','/shop/activity-packs/','/shop/activity/dinosaur-dig/','/shop/activity/float-or-sink/','/shop/activity/woodland-tracks/','/shop/activity/robot-building/'];
async function api(p,method='GET'){
 const x=await fetch('https://api.netlify.com/api/v1'+p,{method,headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(35_000)});
 assert.ok(x.ok,'Netlify HTTP '+x.status);return x.json();
}
const state=async()=>(await api('/sites/'+site)).published_deploy?.id;
const req=(p,opts={})=>fetch(origin+p,{redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(60_000),...opts});
const get=async p=>{const r=await req(p);assert.equal(r.status,200,p);return Buffer.from(await r.arrayBuffer());};
const oldPacks=['first-sounds','dinosaur-dig','float-or-sink','woodland-tracks','robot-building'];
const stock=getStore({siteID:site,token,consistency:'strong',name:'private-phonics-downloads'});
const {DIRECT_PACKS}=await import(pathToFileURL(resolve('lib/phonics-live/pack-catalog.mjs')));
const P=await import(pathToFileURL(resolve('lib/phonics-live/seller-policy.mjs')));
const checkStatus=async slug=>assert.deepEqual(JSON.parse(await get('/api/phonics-live?action=status&pack='+slug)),{ready:true},slug);
const checkOld=async()=>{
 for(const slug of oldPacks)await checkStatus(slug);
 assert.deepEqual(JSON.parse(await get('/api/library-bag?action=status')),{result:'ready'});
};
const bundle=items.find(x=>x.slug==='music-house-bundle');
assert.ok(bundle&&bundle.bundle&&bundle.pence===2500&&bundle.files.length===7);
const singles=items.filter(x=>!x.bundle);
assert.equal(singles.length,7);assert.deepEqual(bundle.files,singles.map(x=>x.files[0]));
assert.equal(new Set(bundle.files.map(x=>x.key)).size,7);
assert.equal(DIRECT_PACKS.length,33);
assert.equal(new Set(DIRECT_PACKS.map(p=>p.productId)).size,33);
const fixed=DIRECT_PACKS.flatMap(p=>p.priceId?[p.priceId]:[]);
assert.equal(new Set(fixed).size,fixed.length);
const shelfLocal=readFileSync('public/'+home.slice(1)+'index.html');
const copies=new Map(),mediaCopies=new Map();
const M=JSON.parse(readFileSync(join(dirname(resolve(process.argv[2])),'public-manifest.json'),'utf8'));
assert.equal(Object.keys(M).length,40);
const bySlug=new Set(items.map(x=>x.slug));
for(const [path,file] of Object.entries(M)){
 assert.match(path,/^shop\/books\/(?:index\.html|music-books\.css|[a-z-]+\/(?:cover\.webp|excerpt-[12]\.webp|video\.mp4|index\.html))$/);
 const sections=path.split('/');
 if(sections.length===4)assert.ok(bySlug.has(sections[2]));
 const bytes=readFileSync(join(process.cwd(),'public',path));
 assert.equal(H(bytes),file.sha);assert.equal(bytes.length,file.size);
}
assert.equal(Object.keys(M).filter(path=>path.endsWith('/video.mp4')).length,8);
function inspectHtml(raw,name){
 const s=raw.toString('utf8');
 assert.ok(!/href\s*=\s*["'][^"']+\.(pdf|zip)(?=["'?])/i.test(s),'Direct PDF/ZIP path exposed in '+name);
 assert.ok(!/drive\.google\.com\/|shop\.netlify\.app\//i.test(s),'Unexpected customer file link in '+name);
 return s;
}
const shelf=inspectHtml(shelfLocal,home);
for(const item of items){
 assert.match(item.slug,/^[a-z0-9]+(?:-[a-z0-9]+)+$/);
 assert.equal(item.pence,item.bundle?2500:500);
 assert.ok(item.musicBook&&item.files.every(f=>f.kind==='pdf'&&f.size<20_000_000));
 const hit=DIRECT_PACKS.find(x=>x.slug===item.slug);assert.ok(hit);
 assert.deepEqual(hit.files,item.files);assert.equal(hit.pence,item.pence);assert.equal(hit.priceId,item.priceId);
 const url=home+item.slug+'/';assert.equal(P.packPage(hit),url);assert.ok(shelf.includes(url),item.slug+' shelf link');
 const dir=join(process.cwd(),'public',url);
 const markup=readFileSync(join(dir,'index.html')),s=inspectHtml(markup,url);
 assert.ok(s.includes('action=review&amp;pack='+item.slug)||s.includes('action=review&pack='+item.slug),url+' buy link');
 assert.ok(s.includes(item.bundle?'£25':'£5'),url+' price');
 assert.match(s,/<video\b/i,url+' video');
 assert.match(s,/\.mp4(?:["']|\?)/i,url+' MP4 source');
 copies.set(url,H(markup));
 for(const name of readdirSync(dir)){
  const file=join(dir,name), st=lstatSync(file);
  assert.ok(st.isFile()&&!st.isSymbolicLink()&&/\.(?:html|webp|png|jpg|mp4|vtt|css|woff2)$/.test(name));
  if(/\.(webp|png|jpg|mp4|vtt)$/.test(name))mediaCopies.set(url+name,H(readFileSync(file)));
 }
}
assert.equal(await state(),base,'Live site changed since verified production replay; refusing publication');
for(const f of bundle.files){
 const b=Buffer.from(await stock.get(f.key,{type:'arrayBuffer'}));
 assert.equal(b.length,f.size);assert.equal(H(b),f.sha);
 assert.equal(b.subarray(0,5).toString(),'%PDF-');
}
await checkOld();
console.log('MUSIC_PRE_DEPLOY_STOCK_AND_EIGHT_OFFERS_VERIFIED');
if(mode==='--preflight')process.exit(0);
assert.equal(process.env.ENABLE_APPROVED_MUSIC_RELEASE,'release-seven-music-books-500-2500');
const beforeMeta=await api('/deploys/'+base);
const before=await Promise.all(preserved.map(async p=>H(await get(p))));
const beforeBooks=await get(home);
assert.notEqual(H(beforeBooks),H(shelfLocal));
assert.equal(await state(),base);
const args=['--yes','netlify-cli@27.5.2','deploy','--prod','--no-build','--dir=public','--site='+site,'--json','--message=Seven interactive Music House books and bundle'];
const resp=execFileSync('npx',args,{encoding:'utf8',timeout:580000,stdio:['ignore','pipe','pipe']});
const next=JSON.parse(resp).deploy_id;assert.match(next,/^[a-f0-9]{24}$/);
console.log('MUSIC_DEPLOY_CREATED '+next);
try{
 assert.equal(await state(),next);
 assert.deepEqual((await api('/deploys/'+next)).available_functions.map(f=>f.n).sort(),beforeMeta.available_functions.map(f=>f.n).sort());
 assert.deepEqual(await Promise.all(preserved.map(async p=>H(await get(p)))),before);
 assert.equal(H(await get('/shop/')),H(readFileSync('public/shop/index.html')));
 for(const [path,file] of Object.entries(M)){
  if(path.endsWith('/index.html'))continue;
  const bytes=await get('/'+path);
  assert.equal(H(bytes),file.sha,path);assert.equal(bytes.length,file.size,path);
 }
 assert.equal(H(await get(home)),H(shelfLocal));
 for(const [url,sha] of copies)assert.equal(H(await get(url)),sha,url);

 for(const item of items){
  await checkStatus(item.slug);
  const hit=DIRECT_PACKS.find(x=>x.slug===item.slug);
  const review=(await get(P.packRoute(hit,'review'))).toString('utf8');
  assert.ok(review.includes(item.bundle?'£25.00 total':'£5.00 total'));
  assert.match(review,item.bundle?/seven interactive PDF books/i:/interactive PDF book/i);
  assert.ok(review.includes('instant_download'));
  // Bogus/absent session requests only; never submit checkout or create an Intent.
  const denied=await req(P.packRoute(hit,'download')+'&file='+(item.bundle?'7':'1')+'&session_id=cs_live_VerificationFake');
  assert.ok([400,403,404].includes(denied.status),item.slug+' unpaid access denial');
 }
 await checkOld();
 console.log('MUSIC_EIGHT_OFFERS_LIVE_VERIFIED '+next+' seven individual files from buyer stock; no charges or emails');
}catch(e){
 if(await state()===next){
  await api('/sites/'+site+'/deploys/'+base+'/restore','POST');assert.equal(await state(),base);
 }
 console.log('MUSIC_RELEASE_ROLLBACK '+base);
 throw e;
}
try{
 await getStore({siteID:site,token,consistency:'strong',name:'phonics-listen-correction-staging'}).delete('music-house-books-20261219-v1');
}catch{console.warn('One-use transfer ticket expires automatically');}
