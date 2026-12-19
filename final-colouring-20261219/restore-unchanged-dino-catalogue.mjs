import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
const root=resolve(process.argv[2]),read=p=>readFileSync(join(root,p));
const M=JSON.parse(read('stock.json')),previous=JSON.parse(read('old-stock.json'));
const H=b=>createHash('sha256').update(b).digest('hex');
const stripeKey=process.env.STRIPE_CATALOG_WRITE_KEY;
assert.ok(stripeKey);
const ages=['4-5','5-6','6-7'];
const slug='dinosaur-dig',title='Hen & Bea Go on a Dinosaur Dig',productPath='/shop/activity/'+slug+'/',assetDir='public'+productPath;
const variants=[{tag:'all',label:'All ages (4–7)',pence:399,files:M.files},...ages.map((a,i)=>({tag:a,label:'Ages '+a.replace('-','–'),pence:199,files:[M.files[i]]}))];
const products=[];
async function stripe(path, opts={}){
 const h={Authorization:'Bearer '+stripeKey};
 assert.equal(opts.body,undefined);
 const r=await fetch('https://api.stripe.com/v1/'+path,{method:'GET',headers:h,signal:AbortSignal.timeout(25000)});
 if(opts.allow404&&r.status===404)return null;
 assert.ok(r.ok,'Stripe catalogue '+r.status);return r.json();
}
for(const v of variants){
 const sku='hen-bea-dinosaur-dig-'+v.tag+'-direct-v1', pId='prod_henbea_dinosaur_dig_'+v.tag.replaceAll('-','_'), pname=title+' · '+v.label;
 const active=await stripe('products/'+pId);
 assert.equal(active.id,pId);assert.equal(active.livemode,true);assert.equal(active.active,true);assert.equal(active.name,pname);
 const qs=new URLSearchParams({product:pId,currency:'gbp',type:'one_time',active:'true',limit:'50'});
 const list=await stripe('prices?'+qs);
 assert.equal(list.has_more,false);
 const matched=list.data.filter(p=>p.unit_amount===v.pence);
 assert.equal(matched.length,1);
 const p=matched[0];
 assert.equal(p.livemode,true);assert.equal(p.product,pId);assert.equal(p.active,true);assert.equal(p.unit_amount,v.pence);assert.equal(p.currency,'gbp');assert.equal(p.type,'one_time');
 products.push({name:pname,slug:slug+(v.tag==='all'?'':'-ages-'+v.tag),productId:pId,pence:v.pence,priceId:p.id,sku,bundle:v.tag==='all',legacy:[H(JSON.stringify(v.tag==='all'?previous.files:[previous.files[ages.indexOf(v.tag)]]))],legacyRoute:false,version:'dino-2026-12-18-'+v.tag+'-v1',size:v.files.reduce((n,f)=>n+f.size,0),sha:H(JSON.stringify(v.files)),files:v.files,ageLabel:v.tag==='all'?null:v.label});
}
console.log('DINO_STRIPE_FOUR_CATALOGUE_PRICES_VERIFIED_199_399');
const cat='lib/phonics-live/activity-catalog.mjs';
let orig=readFileSync(cat,'utf8'),tail=orig.lastIndexOf('].map(p=>Object.freeze(');
assert.ok(tail>0&&products.every(p=>!orig.includes('"slug": "'+p.slug+'"')));
writeFileSync(cat,orig.slice(0,tail).trimEnd().replace(/,?$/,',')+'\n'+JSON.stringify(products,null,2).slice(1,-1)+'\n'+orig.slice(tail));
const core='lib/phonics-live/seller-policy.mjs';
let policy=readFileSync(core,'utf8');
assert.equal(policy.split("export const packPage=pack=>").length,2);
policy=policy.replace("export const packPage=pack=>","export const packPage=pack=>/^dinosaur-dig(?:-ages-(?:4-5|5-6|6-7))?$/.test(pack.slug)?'/shop/activity/dinosaur-dig/':").replace("'One age edition (ages 5–6)'","(pack.ageLabel?'One age edition ('+pack.ageLabel.toLowerCase()+')':'One age edition (ages 5–6)')");
writeFileSync(core,policy);
const fn='netlify/functions/phonics-live.mjs';let s=readFileSync(fn,'utf8');
assert.equal(s.split('DIRECT_PACKS.length===19').length,2);
writeFileSync(fn,s.replace('DIRECT_PACKS.length===19','DIRECT_PACKS.length===25'));
