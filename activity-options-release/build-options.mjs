import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const [publicDir,offersFile]=process.argv.slice(2);
const groups=JSON.parse(fs.readFileSync(offersFile,'utf8'));
const ages=['4-5','5-6','6-7'];
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const money=n=>'£'+(n/100).toFixed(2);
const css='<style id="hb-buy-options-style">.hb-buy-options{display:grid;gap:.55rem;max-width:34rem;margin:.65rem 0 1rem}.hb-buy-options h2{margin:.05rem 0;font-size:1.24rem}.hb-buy-options a{display:flex;justify-content:space-between;align-items:center;gap:.75rem;min-height:46px;padding:.48rem .7rem;border:1px solid #5b7b65;border-radius:.55rem;color:#214633;background:#fffdf4;text-decoration:none;font-weight:700}.hb-buy-options a:hover,.hb-buy-options a:focus-visible{outline:2px solid #8a5d2d;outline-offset:2px}.hb-buy-options a:first-of-type{background:#244f3b;color:#fff}.hb-buy-options strong{white-space:nowrap}</style>';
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
  patched=before.replace(new RegExp('<p>\\s*'+existing.source+'\\s*<\\/p>|'+existing.source),options);
  patched=patched.replace(/(<p class="price">)£[0-9]+\.[0-9]{2}(<\/p>)/, '$1From £1.99$2');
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
