import assert from 'node:assert/strict';
const {SITE_ID:site,PREVIOUS:before,CANDIDATE:after,NETLIFY_AUTH_TOKEN:token,NEWS_INTELLIGENCE_DATE:date,DAILY_WEB_VERIFY_LIVE:live}=process.env;
assert(site&&before&&after&&before!==after&&token&&/^\d{4}-\d\d-\d\d$/.test(date));
const article='/daily-brief/intelligence/'+date+'/';
async function api(path){
 const r=await fetch('https://api.netlify.com/api/v1'+path,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(30000)});
 assert(r.ok,'Netlify status '+r.status);return r.json();
}
async function get(url){
 const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(25000)});
 assert.equal(r.status,200,url);return r.text();
}
function inventory(d){
 assert(d.available_functions?.length>8);
 return d.available_functions.map(({n,d,ro,r,im})=>({n,d,ro,r,im})).sort((a,b)=>a.n.localeCompare(b.n));
}
const [old,draft]=await Promise.all([api('/deploys/'+before),api('/deploys/'+after)]);
assert.equal(draft.site_id,site);assert.equal(draft.state,'ready');
assert.deepEqual(inventory(draft),inventory(old),'An unrelated function differs; refusing release');
assert.deepEqual(draft.available_edge_functions??[],old.available_edge_functions??[]);
await check(draft.deploy_ssl_url);
if(live==='1')await check('https://suite.sapiverpress.co.uk');
assert.equal((await api('/sites/'+site)).published_deploy?.id,live==='1'?after:before,'Production release unexpectedly changed');
async function check(base){
 const urls=[article,'/daily-brief/','/daily-brief/intelligence/','/daily-brief/intelligence/editions.json','/activity-books/'];
 const [page,hub,archive,editions,books]=await Promise.all(urls.map(p=>get(new URL(p+'?release='+after,base).href)));
 assert(page.includes('Verified Daily Intelligence')&&page.includes('Open the source for story 1')&&page.includes(article));
 assert(hub.includes(article)&&archive.includes(article));
 assert.equal(JSON.parse(editions)[0].url,article);
 assert(books.includes('href="https://sapiverprints.etsy.com?coupon=WEB10"'));
}
console.log('Daily Brief website verified; existing Activity House and functions unchanged.');
