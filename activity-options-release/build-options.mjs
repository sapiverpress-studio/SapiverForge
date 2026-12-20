import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const [publicDir,offersFile]=process.argv.slice(2);
const groups=JSON.parse(fs.readFileSync(offersFile,'utf8'));
const ages=['4-5','5-6','6-7'];
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const money=n=>'£'+(n/100).toFixed(2);
const css='<style id="hb-buy-options-style">.hb-buy-options{display:grid;gap:.55rem;max-width:34rem;margin:.65rem 0 1rem}.hb-buy-options h2{margin:.05rem 0;font-size:1.24rem}.hb-buy-options a{display:flex;justify-content:space-between;align-items:center;gap:.75rem;min-height:46px;padding:.48rem .7rem;border:1px solid #5b7b65;border-radius:.55rem;color:#214633;background:#fffdf4;text-decoration:none;font-weight:700}.hb-buy-options a:hover,.hb-buy-options a:focus-visible{outline:2px solid #8a5d2d;outline-offset:2px}.hb-buy-options a:first-of-type{background:#244f3b;color:#fff}.hb-buy-options strong{white-space:nowrap}.hb-age-product{align-items:start;grid-template-columns:minmax(135px,.8fr) minmax(0,1.2fr)}.hb-age-product .hb-buy-options,.hb-age-product .hb-age-details{grid-column:1/-1}.hb-age-product .hb-buy-options{width:100%;max-width:none}.hb-age-product .hb-age-details{padding-bottom:.4rem}@media(max-width:690px){.product.hb-age-product{grid-template-columns:minmax(0,1fr) minmax(100px,34%);gap:8px 12px}.hb-age-product>.cover{grid-column:2;grid-row:1}.hb-age-product>.copy{grid-column:1;grid-row:1;min-width:0}.hb-age-product>.cover img{width:100%;max-height:160px;object-fit:contain}.hb-age-product>.cover figcaption{display:none}.hb-age-product .copy p{font-size:.92rem;line-height:1.32}.hb-age-product .copy .price{font-size:1.16rem}}</style>';
const cardHTML=(label,offer)=>'<a href="/api/phonics-live?action=review&amp;pack='+offer.slug+'"><span>'+label+'</span><strong>'+money(offer.pence)+'</strong></a>';
const staged=[];
for(const {bundle,editions} of groups){
 assert.match(bundle.slug,/^[a-z0-9-]+$/);
 assert.equal(editions.length,3);
 for(const [i,e] of editions.entries()){
  assert.equal(e.slug,bundle.slug+'-ages-'+ages[i]);assert.equal(e.pence,199);
 }
 const file=path.join(publicDir,'shop','activity',bundle.slug,'index.html');
 const before=fs.readFileSync(file,'utf8');
 const existing=new RegExp('<a\\b[^>]*href="/api/phonics-live\\?action=review(?:&amp;|&)pack='+bundle.slug+'"[^>]*>[\\s\\S]*?<\\/a>');
 const oldOptions=/<div class="hb-buy-options"[\s\S]*?<\/div>/;
 const options='<div class="hb-buy-options" aria-labelledby="buy-options"><h2 id="buy-options">Choose an edition</h2>'+cardHTML('All three ages · Bundle',bundle)+editions.map((e,i)=>cardHTML('Ages '+ages[i].replace('-','–'),e)).join('')+'</div>';
 let patched;
 if(oldOptions.test(before)) patched=before.replace(oldOptions,options);
 else {
  assert.ok(existing.test(before),'Expected existing bundle purchase link: '+bundle.slug);
  const product=/<div class="product">(<figure class="cover">[\s\S]*?<\/figure>)<section class="copy"[^>]*>([\s\S]*?)<\/section><\/div>/;
  assert.ok(product.test(before),'Product layout anchor missing: '+bundle.slug);
  patched=before.replace(product,(_match,cover,copy)=>{
   const oldBuy=new RegExp('<p>\\s*'+existing.source+'\\s*<\\/p>|'+existing.source).exec(copy);
   assert.ok(oldBuy, 'Bundle buy anchor missing: '+bundle.slug);
   const intro=copy.slice(0,oldBuy.index).replace(/(<p class="price">)£[0-9]+\.[0-9]{2}(<\/p>)/, '$1From £1.99$2');
   const details=copy.slice(oldBuy.index+oldBuy[0].length);
   return '<div class="product hb-age-product">'+cover+'<section class="copy" aria-label="About this pack">'+intro+'</section>'+options+'<section class="hb-age-details">'+details+'</section></div>';
  });
 }
 if(!patched.includes('id="hb-buy-options-style"'))patched=patched.replace('</head>',css+'</head>');
 for(const o of [bundle,...editions]) assert.equal(patched.split('action=review&amp;pack='+o.slug+'"').length,2);
 assert.equal(patched.split('id="buy-options"').length,2);
 staged.push([file,patched]);
}
const shelf=path.join(publicDir,'shop','activity-packs','index.html');
const before=fs.readFileSync(shelf,'utf8');
let after=before;
for(const {bundle} of groups){
 const href='href="/shop/activity/'+bundle.slug+'/"';
 const tag=after.indexOf(href);
 assert.ok(tag>=0 && after.indexOf(href,tag+1)===-1);
 const end=after.indexOf('</a>',tag);
 assert.ok(end>tag);
 const card=after.slice(tag,end);
 assert.match(card,/<strong>(?:£[0-9.]+|From £1\.99)<\/strong>/);
 const n=card.replace(/Ages 4–7 · 3 editions|Ages 4–7 · Single editions or bundle/,'Ages 4–7 · Single editions or bundle').replace(/<strong>(?:£[0-9.]+|From £1\.99)<\/strong>/,'<strong>From £1.99</strong>');
 after=after.slice(0,tag)+n+after.slice(end);
}
assert.deepEqual([...after.matchAll(/href="(\/shop\/activity\/[^"]+)"/g)].map(m=>m[1]),[...before.matchAll(/href="(\/shop\/activity\/[^"]+)"/g)].map(m=>m[1]));
for(const [file,p] of staged)fs.writeFileSync(file,p);
fs.writeFileSync(shelf,after);
console.log('Activity buying choices embedded on '+groups.length+' product pages, without extra shelf cards.');
