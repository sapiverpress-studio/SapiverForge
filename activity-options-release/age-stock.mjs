import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const [pro,src,tmp,mode='--preflight']=process.argv.slice(2).map((x,i)=>i<3?resolve(x):x);
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const write=(p,d)=>fs.writeFileSync(p,JSON.stringify(d,null,2));
const H=x=>createHash('sha256').update(x).digest('hex');
const site='47bda30e-4698-4cf5-bcd4-d59785e1f399',base='6b26c14141e1536c6c74c19a',origin='https://suite.sapiverpress.co.uk';
const token=process.env.NETLIFY_AUTH_TOKEN, stripe=process.env.STRIPE_CATALOG_WRITE_KEY;
assert.ok(token);assert.ok(['--preflight','--stage'].includes(mode));
const build=path=>pathToFileURL(join(pro,path)).href;
const {DIRECT_PACKS}=await import(build('lib/phonics-live/pack-catalog.mjs'));
assert.equal(DIRECT_PACKS.length,33);
const map=new Map(DIRECT_PACKS.map(p=>[p.slug,p]));
const slugs=['allotment-day','catch-the-bus','float-or-sink','kitchen-band','make-it-again','pond-dipping-adventure','post-a-letter','railway-station-adventure','robot-building','winter-library-visit','woodland-tracks'];
const zipSlugs=['make-it-again','railway-station-adventure','robot-building','winter-library-visit'];
const ages=['4-5','5-6','6-7'];
const paths=async()=>{
 const r=await fetch('https://api.netlify.com/api/v1/sites/'+site,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(30000)});
 assert.ok(r.ok);
 assert.equal((await r.json()).published_deploy?.id,base,'Shop changed before release; no changes attempted');
};
await paths();
const {getStore}=await import(pathToFileURL(createRequire(join(pro,'package.json')).resolve('@netlify/blobs')).href);
const stock=getStore({siteID:site,token,consistency:'strong',name:'private-phonics-downloads'});
async function verify(file){
 assert.ok(file&&/^[a-z0-9._-]+$/i.test(file.key)&&Number.isInteger(file.size)&&file.size<20000000&&file.size>0);
 const v=await stock.get(file.key,{type:'arrayBuffer'});
 assert.ok(v,'Stock file missing');
 const bytes=Buffer.from(v);assert.equal(bytes.length,file.size);assert.equal(H(bytes),file.sha);
 return bytes;
}
if(mode==='--preflight'){
 fs.mkdirSync(tmp,{recursive:true});
 const legacy={};
 const direct={};
 for(const slug of slugs){
  const p=map.get(slug);
  assert.ok(p?.bundle&&p.slug===slug&&p.pence===359&&p.files?.length>=3);
  assert.equal(H(JSON.stringify(p.files)),p.sha);
  assert.equal(p.files.reduce((n,f)=>n+f.size,0),p.size);
  if(zipSlugs.includes(slug)){
   assert.ok(p.files.every(f=>f.kind==='zip'));
   legacy[slug]=[];
   for(const [i,f] of p.files.entries()){
    const name=slug+'-stock-'+(i+1)+'.zip';
    fs.writeFileSync(join(tmp,name),await verify(f));legacy[slug].push(name);
   }
  }else{
   direct[slug]={};
   for(const a of ages){
    const group=p.files.filter(f=>f.kind==='pdf'&&f.name.replaceAll('_',' ').match(/\bAges[ -]*([456]-[567])\b/i)?.[1]===a);
    const expect=['float-or-sink','woodland-tracks'].includes(slug)?2:1;
    assert.equal(group.length,expect,slug+' '+a);
    if(expect===2)assert.deepEqual(group.map(f=>f.name.match(/Part (\d+)\.pdf$/i)?.[1]),['1','2']);
    let pageCount=0;
    for(const f of group){
     const v=await verify(f);assert.ok(v.subarray(0,5).equals(Buffer.from('%PDF-')));
     const info=execFileSync('pdfinfo',['-'],{input:v,encoding:'utf8'});
     const pages=Number(info.match(/^Pages:\s+(\d+)$/m)?.[1]);
     assert.ok(pages>0&&pages<=41&&/^Page size:.*\(A4\)/m.test(info));pageCount+=pages;
    }
    assert.equal(pageCount,41,slug+' '+a);direct[slug][a]=group;
    console.log(slug,a,group.length,'existing PDF file(s), 41 pages');
   }
  }
 }
 write(join(tmp,'legacy-input.json'),legacy);
 execFileSync('python3',[join(src,'split-verified-legacy.py'),tmp],{stdio:'inherit'});
 const derived=read(join(tmp,'derived-stock.json'));
 const files={...derived,...direct};
 assert.deepEqual(Object.keys(files).sort(),slugs.slice().sort());
 for(const x of Object.values(files))assert.deepEqual(Object.keys(x),ages);
 write(join(tmp,'checked-age-files.json'),files);
 console.log('ACTIVITY_ALL_33_STOCK_MAPPINGS_PREFLIGHT_VERIFIED');
 process.exit(0);
}
assert.ok(stripe&&process.env.ENABLE_APPROVED_AGE_RELEASE==='individual-ages-199-keep-live-bundles');
const groups=read(join(tmp,'checked-age-files.json'));
const keys=new Set(DIRECT_PACKS.map(p=>p.sku));
async function api(p,values,id){
 assert.ok(/^products(?:\/prod_henbea_age_[0-9a-f]{24})?$/.test(p)||/^prices(?:\?product=prod_henbea_age_[0-9a-f]{24}&[a-z_=&0-9]+)?$/.test(p));
 const headers={Authorization:'Bearer '+stripe};
 if(values){headers['Content-Type']='application/x-www-form-urlencoded';headers['Idempotency-Key']=id;}
 const r=await fetch('https://api.stripe.com/v1/'+p,{method:values?'POST':'GET',body:values?new URLSearchParams(values):undefined,headers,redirect:'error',signal:AbortSignal.timeout(30000)});
 if(r.status===404&&!values&&p.startsWith('products/'))return null;
 assert.ok(r.ok,'Stripe age catalogue returned HTTP '+r.status);return r.json();
}
const offers=[],ui=[];
for(const slug of slugs){
 const b=map.get(slug);
 const editions=[];
 for(const age of ages){
  const files=groups[slug][age];assert.ok(files&&files.length>0&&files.length<=5);
  for(const f of files){
   if(zipSlugs.includes(slug)){
    const bytes=fs.readFileSync(join(tmp,f.key)); assert.equal(bytes.length,f.size);assert.equal(H(bytes),f.sha);
    const data=await stock.get(f.key,{type:'arrayBuffer'});
    if(data===null)await stock.set(f.key,bytes,{onlyIfNew:true,metadata:{sha256:f.sha,contentType:'application/pdf'}});
   }else assert.ok(b.files.some(x=>x.key===f.key&&x.sha===f.sha));
   await verify(f);
  }
  const offerSlug=slug+'-ages-'+age,sku='hen-bea-'+offerSlug+'-direct-v1';
  assert.ok(!keys.has(sku)&&!map.has(offerSlug));
  const productId='prod_henbea_age_'+H(sku).slice(0,24);
  const pence=199,name=b.name+' · Ages '+age.replace('-','–');
  const product=await api('products/'+productId)??await api('products',{id:productId,name,'metadata[sku]':sku},sku+'-product');
  assert.ok(product.active&&product.livemode&&product.id===productId&&product.metadata?.sku===sku&&product.name===name);
  const query=new URLSearchParams({product:productId,currency:'gbp',type:'one_time',active:'true',limit:'50'});
  const rs=await api('prices?'+query);assert.equal(rs.has_more,false);
  const valid=p=>p.product===productId&&p.active&&p.livemode&&p.unit_amount===pence&&p.currency==='gbp'&&p.type==='one_time'&&!p.recurring&&!p.custom_unit_amount;
  const existing=rs.data.filter(valid);assert.ok(existing.length<=1);
  const price=existing[0]??await api('prices',{product:productId,currency:'gbp',unit_amount:String(pence),'metadata[sku]':sku},sku+'-199');
  assert.ok(valid(price)&&/^price_[a-zA-Z0-9]+$/.test(price.id));
  const item={name,slug:offerSlug,productId,priceId:price.id,pence,sku,bundle:false,ageBand:age,baseActivitySlug:b.slug,legacy:[],legacyRoute:false,version:offerSlug+'-2026-12-20-v1',size:files.reduce((n,f)=>n+f.size,0),sha:H(JSON.stringify(files)),files};
  editions.push({slug:offerSlug,pence});offers.push(item);
 }
 ui.push({bundle:{slug,pence:b.pence},editions});
}
assert.equal(offers.length,33);
assert.equal(new Set(offers.map(x=>x.priceId)).size,33);
write(join(tmp,'activity-age-offers.json'),offers);
write(join(tmp,'activity-age-pages.json'),ui);
console.log('ACTIVITY_33_AGE_CATALOGUE_PRICES_AND_PRIVATE_STOCK_VERIFIED');
