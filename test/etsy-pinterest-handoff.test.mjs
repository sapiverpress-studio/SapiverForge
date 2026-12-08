import test from 'node:test';
import assert from 'node:assert/strict';
import {etsyPinterestSyncPlan} from '../lib/etsy-pinterest-sync.mjs';

const now=Date.parse('2026-10-20T04:00:00Z');
const feed=(ids,checked=now,items=ids.map(id=>({id,title:'Poster '+id,description:'An original print'})))=>
 ({shop:'SapiverPrints',generatedAt:new Date(checked).toISOString(),items});
const plan=(oldFeed,newFeed,oldIds)=>etsyPinterestSyncPlan({previousFeed:oldFeed,currentFeed:newFeed,previousIds:oldIds,now});

test('new active listing triggers immediate handoff after refreshed feed commit',()=>{
 const result=plan(feed([101,102]),feed([101,102,103]),[101,102]);
 assert.deepEqual(result.newIds,[103]);
 assert.equal(result.changed,true);
 assert.equal(result.needsRefresh,true);
 assert.equal(result.shouldDispatch,true);
});
test('ordinary half-hour poll does not cause a needless GitHub feed commit or dispatch',()=>{
 const result=plan(feed([101,102],now-30*60000),feed([101,102]),[101,102]);
 assert.equal(result.needsRefresh,false);
 assert.equal(result.shouldDispatch,false);
});
test('unchanged feed refreshes after one hour, with margin before Pinterest 5.5h expiry',()=>{
 const result=plan(feed([101],now-60*60000),feed([101]),[101]);
 assert.equal(result.needsRefresh,true);
 assert.equal(result.shouldDispatch,false);
});
test('image or description updates refresh catalogue but never duplicate existing Pinterest Pin',()=>{
 const old=feed([101]);
 const changed=feed([101]);changed.items[0].description='New approved description';
 const result=plan(old,changed,[101]);
 assert.equal(result.changed,true);
 assert.equal(result.needsRefresh,true);
 assert.equal(result.shouldDispatch,false);
});
test('removed listings update feed but cannot dispatch deactivated listings',()=>{
 const result=plan(feed([101,102]),feed([101]),[101,102]);
 assert.deepEqual(result.removedIds,[102]);
 assert.equal(result.shouldDispatch,false);
});
test('feed ordering alone cannot cause false positive new listing handoff',()=>{
 const result=plan(feed([101,102]),feed([102,101]),[101,102]);
 assert.equal(result.changed,false);
 assert.equal(result.needsRefresh,false);
 assert.equal(result.shouldDispatch,false);
});
test('wrong shop and duplicated active listing IDs fail closed',()=>{
 assert.throws(()=>plan(null,{...feed([101]),shop:'another'},[]),/Unexpected/);
 assert.throws(()=>plan(null,feed([101,101]),[]),/Bad live listing IDs/);
});
test('first valid catalogue includes active IDs and triggers handoff for any missing historical Pins',()=>{
 const result=plan(null,feed([101,102]),[]);
 assert.deepEqual(result.newIds,[101,102]);
 assert.equal(result.shouldDispatch,true);
});

test('unchanged feed still refreshes at 61 minutes but no unneeded Pinterest post is triggered',()=>{
 const old=feed([101],now-61*60000);
 const result=plan(old,feed([101]),[101]);
 assert.equal(result.needsRefresh,true);
 assert.equal(result.shouldDispatch,false);
});

import {loadSapiverPrints} from '../lib/etsy-prints.mjs';

function auditedSourceTest({count=205,wrongShop=false,duplicate=false,changed=false,missing=false}={}){
 const ids=Array.from({length:count},(_,i)=>4635000000+i);
 const requests=[], now=1800000000000;
 const endpoint='https://example.com/audited';
 const result=(data,status=200)=>Response.json(data,{status});
 const run=()=>loadSapiverPrints({keystring:'dummy',sharedSecret:'dummy',auditedListingIdsUrl:endpoint,now,
  fetchImpl:async(input,options)=>{
   const u=new URL(input);
   requests.push(u.pathname);
   if(input===endpoint){
    assert.equal(options.headers['x-api-key'],undefined);
    if(missing)return result({},503);
    return result({version:1,shop:'SapiverPrints',shopId:wrongShop?1:50893070,checkedAt:now-1,ids:duplicate?[...ids,ids[0]]:ids});
   }
   if(u.pathname.endsWith('/shops'))return result({results:[{shop_name:'SapiverPrints',shop_id:50893070}]});
   if(u.pathname.endsWith('/listings/active')){
    assert.ok(missing);
    return result({count:0,results:[]});
   }
   assert.ok(u.pathname.endsWith('/listings/batch'));
   const batch=u.searchParams.get('listing_ids').split(',').map(Number);
   assert.ok(batch.length<=100);
   return result({results:batch.map(id=>({listing_id:id,shop_id:50893070,state:changed&&id===ids[0]?'inactive':'active',title:'Poster',images:[{url_570xN:'https://i.etsystatic.com/f.jpg'}]}))});
  }});
 return {ids,requests,run};
}
test('uses complete seller audit for a 205-item shop without relying on public offset or sorting',async()=>{
 const a=auditedSourceTest();
 const result=await a.run();
 assert.deepEqual(result.activeListingIds,a.ids);
 assert.equal(result.items.length,205);
 assert.equal(a.requests.filter(p=>p.endsWith('/listings/batch')).length,3);
 assert.ok(!a.requests.some(p=>p.endsWith('/listings/active')));
});
test('rejects wrong-shop, duplicate audit IDs and no-longer-active listings before feed writes',async()=>{
 await assert.rejects(auditedSourceTest({wrongShop:true}).run(),/snapshot is invalid/);
 await assert.rejects(auditedSourceTest({duplicate:true}).run(),/snapshot is invalid/);
 await assert.rejects(auditedSourceTest({changed:true}).run(),/changed after the seller audit/);
});
test('existing public sync remains available when no fresh audit exists',async()=>{
 assert.deepEqual((await auditedSourceTest({missing:true}).run()).activeListingIds,[]);
});
