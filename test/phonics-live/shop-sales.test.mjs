import {test} from 'node:test';
import assert from 'node:assert/strict';
import {countShopSales,publicCount} from '../../lib/phonics-live/shop-sales.mjs';
function paid(i, patch={}) {
  const pi='pi_payment'+i;
  return {id:'cs_live_session00000'+i, livemode:true,status:'complete',mode:'payment',
    payment_status:'paid',currency:'gbp',amount_total:224,metadata:{sku:'one'},
    payment_intent:{id:pi,livemode:true,status:'succeeded',currency:'gbp',amount_received:224,
       latest_charge:{payment_intent:pi,livemode:true,paid:true,captured:true,refunded:false,disputed:false,amount_refunded:0}},...patch};
}
const packs=[{sku:'one'},{sku:'bundle'}];
test('counts real direct orders once including bundles; ignores tests, pilot, refunds, disputes, unpaid and outsiders',async()=>{
  const a=paid(1), b=paid(2,{metadata:{sku:'bundle'}}), refund=paid(3), dispute=paid(4);
  refund.payment_intent.latest_charge.amount_refunded=224;
  dispute.payment_intent.latest_charge.disputed=true;
  const seen=[];
  const n=await countShopSales(async path=>{
    const q=new URLSearchParams(path.split('?')[1]); seen.push(q.get('starting_after'));
    assert.equal(q.get('expand[]'),'data.payment_intent.latest_charge');
    return q.has('starting_after') ? {has_more:false,data:[a,b,refund,dispute,paid(5,{payment_status:'unpaid'})]}:
      {has_more:true,data:[paid(6,{livemode:false}),paid(7,{metadata:{sku:'one',release_mode:'pilot'}}),paid(8,{metadata:{sku:'outsider'}}),paid(9,{payment_link:'plink_old'}),a]};
  },packs);
  assert.deepEqual(seen,[null,a.id]);assert.equal(n,2);
});
test('does not publish a partial total or unexpanded payment',async()=>{
  await assert.rejects(countShopSales(async()=>({has_more:true,data:[]}),packs));
  await assert.rejects(countShopSales(async()=>({has_more:false,data:[paid(1,{payment_intent:'pi_unexpanded'})]}),packs));
  await assert.rejects(countShopSales(async()=>{throw Error('Stripe down')},packs));
});
test('public projection exposes only a current aggregate',()=>{
  assert.deepEqual(publicCount({sold:2,checked:1,private:'never'},1000),{sold:2});
  assert.equal(publicCount({sold:2,checked:1},2700001),null);
  assert.equal(publicCount({sold:2,checked:1001},1000),null);
  assert.equal(publicCount({sold:-1,checked:1},1000),null);
});