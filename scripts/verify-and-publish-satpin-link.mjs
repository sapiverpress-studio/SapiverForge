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
await assertProduction(before);
const old=await api('/deploys/'+before),draft=await api('/deploys/'+after);
assert.equal(draft.site_id,site);assert.equal(draft.state,'ready');
assert.deepEqual(fingerprint(draft),fingerprint(old),'Unrelated function checksum or route changed');
assert.deepEqual(draft.available_edge_functions??[],old.available_edge_functions??[],'Edge inventory changed');
assert.equal(typeof draft.deploy_ssl_url,'string');
const oldHtml=await get(library);
const sample=await get(new URL('/activity-books/',draft.deploy_ssl_url).href);
assert(sample.includes(companion)&&sample.includes('Open the SATPIN companions'));
assert(sample.replace(/<section class="help" aria-labelledby="satpin-heading">.*?<\/section>/s,'')===oldHtml,'Draft library differs by more than the callout');
await assertProduction(before);
await api('/sites/'+site+'/deploys/'+after+'/restore','POST');
for(let i=0;i<10;i++){
 if((await api('/sites/'+site)).published_deploy?.id===after)break;
 await new Promise(r=>setTimeout(r,3500));
}
try{
 await assertProduction(after);
 assert((await get(library)).includes(companion),'New child site link not visible');
} catch (e){
 if((await api('/sites/'+site)).published_deploy?.id===after)await api('/sites/'+site+'/deploys/'+before+'/restore','POST');
 throw e;
}
console.log('Verified the SATPIN link on the live Activity House; other functions unchanged.');
