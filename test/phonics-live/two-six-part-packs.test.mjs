import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {packFileLimit,packFileIndex,verifyStock} from '../../lib/phonics-live/seller-policy.mjs';
const digest=value=>createHash('sha256').update(value).digest('hex');
const bytes=Array.from({length:7},(_,i)=>Buffer.from('%PDF-check-only-part-'+i));
const inventory=count=>bytes.slice(0,count).map((b,i)=>({key:String(i),kind:'pdf',name:'Part '+String(i+1)+'.pdf',size:b.length,sha:digest(b)}));
const pack=(sku,count,bundle=true)=>{
 const files=inventory(count);
 return {sku,bundle,files,size:files.reduce((a,f)=>a+f.size,0),sha:digest(JSON.stringify(files))};
};
const read=async k=>bytes[Number(k)];
const request=n=>new URLSearchParams(n);
for(const slug of ['float-or-sink','woodland-tracks']){
 test(slug+' permits exactly its six verified private parts',async()=>{
  const p=pack('hen-bea-'+slug+'-direct-v1',6);
  assert.equal(packFileLimit(p),6);
  assert.deepEqual(await verifyStock(p,read),{size:p.size,sha256:p.sha});
  for(let i=1;i<=6;i++)assert.equal(packFileIndex(p,p.files,request('file='+i)),i-1);
  for(const q of ['file=7','file=0','file=06','file=6&file=1','file=-6','file=',''])assert.equal(packFileIndex(p,p.files,request(q)),-1);
  assert.equal(await verifyStock({...p,sha:'f'.repeat(64)},read),null);
  assert.equal(await verifyStock(p, async k=>k==='5'?Buffer.from('wrong'):read(k)),null);
  assert.equal(await verifyStock(pack(p.sku,7),read),null);
  assert.equal(await verifyStock(pack(p.sku,6,false),read),null);
 });
}
test('other packs retain the five-part stock and request cap',async()=>{
 const five=pack('hen-bea-existing-direct-v1',5),six=pack(five.sku,6);
 assert.equal(packFileLimit(five),5);
 assert.ok(await verifyStock(five,read));
 assert.equal(await verifyStock(six,read),null);
 assert.equal(packFileIndex(six,six.files,request('file=6')),-1);
 assert.equal(packFileIndex(five,five.files,request('file=6')),-1);
 assert.equal(packFileIndex({},[],request('')),0);
 assert.equal(packFileIndex({},[],request('file=1')),-1);
});
