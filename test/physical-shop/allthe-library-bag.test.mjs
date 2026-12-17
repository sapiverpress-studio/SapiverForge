import test from 'node:test';
import assert from 'node:assert/strict';
import { BAG, paidBagRequest, alltheBagClient } from '../../lib/physical-shop/allthe-library-bag.mjs';
const priceId = 'price_example';
const fixture = () => ({
 id: 'cs_live_12345678abcdef', livemode: true, mode: 'payment', status: 'complete',
 payment_status: 'paid', amount_total: 1999, currency: 'gbp', metadata: {sku: BAG.sku},
 line_items: {has_more: false, data: [{quantity: 1, amount_total: 1999, price: {id: priceId}}]},
 collected_information: {shipping_details: {name: 'Example Tester', address: {
   line1: '1 Example Road', city: 'London', postal_code: 'EC1V 2NX', country: 'GB',
 }}},
});
const valid = {session: fixture(), priceId};
const fake = (rows, calls = []) => alltheBagClient({token:'pat_live_fixture',liveOrders:true,costCapPence:1500,
 fetcher: async (url, options) => {
  assert.ok(url.startsWith('https://developer.allthe.com/api/v1/'));
  calls.push([new URL(url).pathname, options.body ? JSON.parse(options.body) : null]);
  assert.ok(rows.length, 'unexpected request');
  const [status, data] = rows.shift();
  return Response.json(data,{status});
 }});
const quote = [200,{estimate:true,currency:'GBP',shipping_service:'Royal Mail 48',total:14.67}];
test('paid single bag maps saved design and exact service without sharing billing/email', () => {
 const request = paidBagRequest(fixture(), priceId);
 assert.equal(request.items[0].variant_sku, 'W101SNATU');
 assert.deepEqual(request.items[0].print_jobs, [{area:'Front',method:'DTF'}]);
 assert.equal(request.shipping_address.country_code, 'GB');
 assert.equal(request.external_reference, paidBagRequest(fixture(), priceId).external_reference);
 assert.ok(!('billing_address' in request) && !('email' in request.shipping_address));
});
test('unpaid, altered price, digital, wrong currency, overquantity, foreign and Northern Ireland rejected', () => {
 for (const change of [{payment_status:'unpaid'}, {amount_total:1}, {currency:'usd'}, {metadata:{sku:'digital'}}, {livemode:false}])
  assert.equal(paidBagRequest({...fixture(),...change},priceId),null);
 for (const edit of [a=>a.country='IE',a=>a.postal_code='BT1 1AA',a=>delete a.line1]) {
  const s = fixture(); edit(s.collected_information.shipping_details.address);
  assert.equal(paidBagRequest(s,priceId),null);
 }
 const s=fixture(); s.line_items.data[0].quantity=2;
 assert.equal(paidBagRequest(s,priceId),null);
 assert.equal(paidBagRequest(fixture(),'price_other'),null);
});
test('disabled by default: no estimate or purchase',async () => {
 const c=alltheBagClient({token:'pat_live_fixture',fetcher:async()=>assert.fail('no call')});
 assert.deepEqual(await c.handlePaid(valid),{state:'disabled'});
});
test('order creation needs a bounded estimate and reuses the quoted payload',async () => {
 const calls=[];
 const c=fake([[404,{}],quote,[201,{id:'supplier_123',status:'pending'}]],calls);
 assert.deepEqual(await c.handlePaid(valid),{state:'submitted',supplierId:'supplier_123'});
 assert.deepEqual(calls.map(([p])=>p.replace(/henbea-bag-.+$/,'ref')),['/api/v1/orders/ref','/api/v1/orders/estimate','/api/v1/orders']);
 assert.deepEqual(calls[1][1],calls[2][1]);
});
test('expensive or unconfirmed quote cannot place order',async () => {
 for(const q of [[200,{...quote[1],total:17}],[409,{}],[200,{...quote[1],total:null}],[200,{...quote[1],shipping_service:'Royal Mail 24'}]])
  assert.deepEqual(await fake([[404,{}],q]).handlePaid(valid),{state:'manual-check'});
});
test('re-delivery, conflicting simultaneous order and cancelled existing order',async () => {
 const found=[200,{id:'supplier_123',status:'pending'}];
 assert.deepEqual(await fake([found]).handlePaid(valid),{state:'submitted',supplierId:'supplier_123'});
 assert.deepEqual(await fake([[404,{}],quote,[409,{}],found]).handlePaid(valid),{state:'submitted',supplierId:'supplier_123'});
 assert.deepEqual(await fake([[200,{...found[1],status:'cancelled'}]]).handlePaid(valid),{state:'manual-check',supplierId:'supplier_123'});
});
test('missing funding and unknown submit outcome are distinct',async () => {
 assert.deepEqual(await fake([[404,{}],quote,[402,{}]]).handlePaid(valid),{state:'wallet-funding-required'});
 await assert.rejects(fake([[404,{}],quote,[503,{}]]).handlePaid(valid),/not confirmed/);
});

import { createHmac } from 'node:crypto';
import { bagPaymentEvent } from '../../lib/physical-shop/bag-payment-event.mjs';
test('webhook requires Stripe signature and a fresh paid checkout; digital orders bypass bag handler', async () => {
 const secret='whsec_locallyGeneratedMockSecret1234', now=Date.parse('2026-12-17T10:26:00Z');
 const session={...fixture(),object:'checkout.session'};
 const event={type:'checkout.session.completed',livemode:true,data:{object:session}};
 const sign=raw=>{const s=String(now/1000);return 't='+s+',v1='+createHmac('sha256',secret).update(s+'.'+raw).digest('hex');};
 let retr=0, send=0;
 const request=(event, extra={})=>{
  const raw=JSON.stringify(event);
  return bagPaymentEvent({raw,signature:sign(raw),secret,now,priceId,
    retrieveSession:async()=>{retr++;return session;},
    handlePaid:async(o)=>{send++;assert.equal(o.session.id,session.id);return {state:'submitted',supplierId:'supplier_123'};},...extra});
 };
 assert.equal((await request(event,{signature:null})).status,400);
 assert.equal((await request({...event,data:{object:{...session,metadata:{sku:'digital'}}}})).state,'ignored');
 assert.equal((await request({...event,data:{object:{...session,payment_status:'unpaid'}}})).state,'waiting-for-payment');
 assert.equal((await request(event,{retrieveSession:async()=>({...session,payment_status:'unpaid'})})).status,503);
 assert.deepEqual([retr,send],[0,0]);
 assert.equal((await request(event)).state,'submitted');
 assert.deepEqual([retr,send],[1,1]);
});
