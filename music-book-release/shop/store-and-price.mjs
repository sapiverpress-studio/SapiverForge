/** Run only in the authorised launch runner. This touches catalogue products/prices, never orders or payments. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const [staged, privateDir, out]=process.argv.slice(2).map(x=>resolve(x));
const read=x=>JSON.parse(readFileSync(x,'utf8'));
const books=read(join(staged,'books.json'));
assert.equal(books.length,7);assert.equal(new Set(books.map(x=>x.slug)).size,7);
const issue=read(join(staged,'verified-pdf-stock.json'));
assert.deepEqual(issue.map(o=>o.slug),books.map(b=>b.slug));
const H=b=>createHash('sha256').update(b).digest('hex');
const local=issue.map(o=>{
 assert.match(o.slug,/^[a-z0-9-]+$/);const b=readFileSync(join(privateDir,o.slug+'.pdf'));
 assert.ok(b.subarray(0,5).equals(Buffer.from('%PDF-'))&&b.length>100_000&&b.length<20_000_000);
 assert.equal(H(b),o.sha);assert.equal(b.length,o.size);
 return {b,file:{key:o.slug+'-'+o.sha+'.pdf',kind:'pdf',name:books.find(x=>x.slug===o.slug).title.replace(/[’']/g,'')+'.pdf',sha:o.sha,size:o.size}};
});
assert.ok(local.every(({file})=>/^[A-Za-z0-9][A-Za-z0-9._ -]{1,115}\.pdf$/.test(file.name)));
const candidates=[...books.map((x,i)=>({...x,files:[local[i].file],bundle:false,pence:500})),{title:'Hen & Bea’s Music House: All Seven Books',slug:'music-house-bundle',pages:212,files:local.map(x=>x.file),bundle:true,pence:2500}];
const {NETLIFY_AUTH_TOKEN:token, STRIPE_CATALOG_WRITE_KEY:stripeKey, ENABLE_APPROVED_MUSIC_RELEASE:approve,MUSIC_BASELINE:baseline}=process.env;
assert.equal(approve,'release-seven-music-books-500-2500');assert.ok(token&&stripeKey&&/^[a-f0-9]{24}$/.test(baseline));
const site='47bda30e-4698-4cf5-bcd4-d59785e1f399';
const netPaths=await fetch('https://api.netlify.com/api/v1/sites/'+site,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(25_000)});
assert.ok(netPaths.ok);assert.equal((await netPaths.json()).published_deploy?.id,baseline);
const require=createRequire(resolve('package.json'));
const {getStore}=await import(pathToFileURL(require.resolve('@netlify/blobs')).href);
const stock=getStore({siteID:site,token,consistency:'strong',name:'private-phonics-downloads'});
for(const {b,file} of local){
 const old=await stock.get(file.key,{type:'arrayBuffer'});
 if(old===null)await stock.set(file.key,b,{onlyIfNew:true,metadata:{sha256:file.sha,contentType:'application/pdf'}});
 const got=Buffer.from(await stock.get(file.key,{type:'arrayBuffer'}));
 assert.equal(got.length,file.size);assert.equal(H(got),file.sha);
}
console.log('MUSIC_BOOKS_PRIVATE_STOCK_VERIFIED seven PDFs');
async function stripe(path,{values,key,allow404}={}){
 const headers={Authorization:'Bearer '+stripeKey,Accept:'application/json'};
 if(values){headers['Content-Type']='application/x-www-form-urlencoded';headers['Idempotency-Key']=key;}
 assert.ok(/^products(?:\/prod_henbea_music_[a-z0-9_]+)?$/.test(path)||/^prices(?:\?product=prod_henbea_music_[a-z0-9_]+&[a-z_=&0-9]+)?$/.test(path),'Only catalogue requests allowed');
 const r=await fetch('https://api.stripe.com/v1/'+path,{method:values?'POST':'GET',headers,body:values?new URLSearchParams(values):undefined,redirect:'error',signal:AbortSignal.timeout(25_000)});
 if(allow404&&r.status===404)return null;
 assert.ok(r.ok,'Stripe catalogue HTTP '+r.status);return r.json();
}
const offers=[];
for(const {title,slug,pages,files,bundle,pence} of candidates){
 const sku='hen-bea-music-'+slug+'-direct-v1',productId='prod_henbea_music_'+slug.replaceAll('-','_');
 const name=title;
 const product=await stripe('products/'+productId,{allow404:true})??await stripe('products',{key:sku+'-product',values:{id:productId,name,'metadata[sku]':sku}});
 assert.equal(product.id,productId);assert.equal(product.name,name);assert.equal(product.livemode,true);assert.equal(product.active,true);assert.equal(product.metadata?.sku,sku);
 const query=new URLSearchParams({product:productId,currency:'gbp',type:'one_time',active:'true',limit:'50'});
 const list=await stripe('prices?'+query);assert.equal(list.has_more,false);assert.ok(Array.isArray(list.data));
 const found=list.data.filter(p=>p.unit_amount===pence);assert.ok(found.length<=1);
 const p=found[0]??await stripe('prices',{key:sku+'-price-'+pence,values:{product:productId,currency:'gbp',unit_amount:String(pence),'metadata[sku]':sku}});
 assert.match(p.id,/^price_[a-zA-Z0-9]{8,160}$/);assert.equal(p.product,productId);assert.equal(p.active,true);assert.equal(p.currency,'gbp');assert.equal(p.type,'one_time');assert.equal(p.unit_amount,pence);assert.equal(p.livemode,true);assert.equal(!p.recurring&&!p.custom_unit_amount,true);
 offers.push({name,slug,pages,productId,priceId:p.id,pence,sku,musicBook:true,bundle,legacy:[],legacyRoute:false,version:'music-books-2026-12-19-'+slug+'-v1',size:files.reduce((n,f)=>n+f.size,0),sha:H(JSON.stringify(files)),files});
}
assert.equal(new Set(offers.map(o=>o.priceId)).size,8);
writeFileSync(out,JSON.stringify(offers,null,2));
console.log('MUSIC_BOOKS_LIVE_CATALOGUE_VERIFIED seven 500 + one 2500; no orders or payments');
