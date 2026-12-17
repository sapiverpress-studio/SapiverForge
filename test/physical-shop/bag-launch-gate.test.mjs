import test from 'node:test';
import assert from 'node:assert/strict';
import {ensureBagLaunch} from '../../lib/physical-shop/bag-launch-gate.mjs';
function make({value=1467,enabled=true}={}){
 let state=null,calls=0,version=0;
 const priceId='price_LibraryBagMock';
 const config={priceId,cap:1500,supplierOrdersEnabled:enabled,now:()=>1000,
 get:async()=>state,put:async(k,data,v)=>{if(v!==(state?.version??null))return false;state={data,version:String(++version)};return true;},
 readPrice:async()=>({id:priceId,product:'prod_hen_bea_library_bag_natural_v1',active:true,livemode:true,type:'one_time',currency:'gbp',unit_amount:1999}),
 quote:async()=>{calls++;return value;}};
 return {config,calls:()=>calls};
}
test('launch only after a good quote for the fixed live price and is cached',async()=>{
 const t=make();assert.equal(await ensureBagLaunch(t.config),true);assert.equal(await ensureBagLaunch(t.config),true);assert.equal(t.calls(),1);
});
test('bad quote, inactive supplier orders or wrong Stripe product fail closed',async()=>{
 const bad=make({value:1600});assert.equal(await ensureBagLaunch(bad.config),false);assert.equal(await ensureBagLaunch(bad.config),false);assert.equal(bad.calls(),1);
 const off=make({enabled:false});assert.equal(await ensureBagLaunch(off.config),false);assert.equal(off.calls(),0);
 const wrong=make();wrong.config.readPrice=async()=>({id:'wrong'});assert.equal(await ensureBagLaunch(wrong.config),false);
});
