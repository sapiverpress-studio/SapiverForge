import assert from 'node:assert/strict';
const {SITE_ID:site,PREVIOUS:before,CANDIDATE:after,NETLIFY_AUTH_TOKEN:token,LIBRARY:library,COMPANION:companion}=process.env;
assert(site&&before&&after&&before!==after&&token);
const api=async (path,method='GET')=>{
 const r=await fetch('https://api.netlify.com/api/v1'+path,{method,headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(30000)});
 if(!r.ok)throw Error('Netlify '+r.status+' for '+method+' '+path);
 return r.json();
};
const get=async url=>{
 const r=await fetch(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)});
 assert.equal(r.status,200,url);return r.text();
};
const fingerprint=d=>{
 assert(Array.isArray(d.available_functions)&&d.available_functions.length>8,'Missing production function inventory');
 return d.available_functions.map(({n,d,ro,r,im})=>({n,ro,r,im,...(n==='companion-book'?{}:{d})})).sort((a,b)=>a.n.localeCompare(b.n));
};
const assertProduction=async id=>assert.equal((await api('/sites/'+site)).published_deploy?.id,id,'Production has moved; abort');
const live = process.env.WEB10_VERIFY_LIVE === '1';
if (!live) await assertProduction(before);
const old=await api('/deploys/'+before),draft=await api('/deploys/'+after);
assert.equal(draft.site_id,site);assert.equal(draft.state,'ready');
assert.deepEqual(fingerprint(draft),fingerprint(old),'Unrelated function checksum or route changed');
assert.deepEqual(draft.available_edge_functions??[],old.available_edge_functions??[],'Edge inventory changed');
const coupon = 'href="https://sapiverprints.etsy.com?coupon=WEB10"';
const check = await get(new URL('/activity-books/',draft.deploy_ssl_url).href);
assert(check.includes(companion)&&check.includes(coupon)&&check.includes('Open the SATPIN companions'));
if (live) {
 await assertProduction(after);
 assert((await get(library+'?release='+after)).includes(coupon));
} else {
 const oldHtml = await get(library);
 assert.equal(check.replace(/<p class="satpin-shop">.*?<\/p>/s,''),oldHtml,'Draft library differs by more than WEB10');
 await assertProduction(before);
}
console.log('Verified WEB10 on the '+(live?'live':'draft')+' Activity House without unrelated function or route changes.');
