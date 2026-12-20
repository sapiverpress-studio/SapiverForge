import fs from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const [src,dest]=process.argv.slice(2);
const books=JSON.parse(fs.readFileSync(join(src,'books.json')));
const stock=JSON.parse(fs.readFileSync(join(src,'verified-pdf-stock.json')));
const token=process.env.STRIPE_CATALOG_WRITE_KEY;
assert.ok(token);
const names=new Map(books.map(b=>[b.slug,b]));
const H=x=>createHash('sha256').update(x).digest('hex');
const files=stock.map(b=>({key:b.slug+'-'+b.sha+'.pdf',kind:'pdf',name:names.get(b.slug).title.replace(/[’']/g,'')+'.pdf',sha:b.sha,size:b.size}));
const existing=[...books.map((b,i)=>({...b,files:[files[i]],pence:500,bundle:false})),{slug:'music-house-bundle',title:'Hen & Bea’s Music House: All Seven Books',pages:212,files,pence:2500,bundle:true}];
async function get(p){
 const r=await fetch('https://api.stripe.com/v1/'+p,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(30000)});
 assert.ok(r.ok,'Could not recover Music checkout configuration: HTTP '+r.status);
 return r.json();
}
const manifest=[];
for(const {title:name,slug,pages,files,pence,bundle} of existing){
 const sku='hen-bea-music-'+slug+'-direct-v1',productId='prod_henbea_music_'+slug.replaceAll('-','_');
 const product=await get('products/'+productId);
 assert.ok(product.active&&product.livemode&&product.metadata?.sku===sku&&product.name===name);
 const qs=new URLSearchParams({product:productId,currency:'gbp',type:'one_time',active:'true',limit:'50'});
 const ps=await get('prices?'+qs);
 const hit=ps.data.filter(p=>p.product===productId&&p.active&&p.livemode&&p.currency==='gbp'&&p.type==='one_time'&&p.unit_amount===pence&&!p.recurring&&!p.custom_unit_amount);
 assert.equal(ps.has_more,false);assert.equal(hit.length,1);
 manifest.push({name,slug,pages,productId,priceId:hit[0].id,pence,sku,musicBook:true,bundle,legacy:[],legacyRoute:false,version:'music-books-2026-12-19-'+slug+'-v1',size:files.reduce((n,f)=>n+f.size,0),sha:H(JSON.stringify(files)),files});
}
fs.writeFileSync(resolve(dest),JSON.stringify(manifest));
console.log('Recovered all eight Music checkout records by read-only catalogue lookup.');
