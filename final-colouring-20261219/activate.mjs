import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {getStore} from '@netlify/blobs';
const folder=resolve(process.argv[2]), site='47bda30e-4698-4cf5-bcd4-d59785e1f399', origin='https://suite.sapiverpress.co.uk';
const token=process.env.NETLIFY_AUTH_TOKEN;assert.ok(token);
const H=x=>createHash('sha256').update(x).digest('hex'), m=JSON.parse(readFileSync(join(folder,'companion-revisions.json'),'utf8'));
const allow=new Map([
 ['hb-9ab2de05227d0e2cac85475e4b0d3082',new Set([7,10,17,22,31])],
 ['hb-ea561103a16d3258a942360548866675',new Set([10,23,27])],
 ['hb-15ed22b4be729d22510939e09f96d719',new Set([7,13,17,25,27])],
 ['hb-c19529fa3f09a61a3e9175d4801f6d92',new Set([7,12,17,25,27])],
 ['hb-678fd5f353cd6e9ad03f91847877b984',new Set([7,12,14,23,26])]
]);
assert.ok(m.length>0&&m.length<=23);
assert.equal(new Set(m.map(x=>x.id+':'+x.page)).size,m.length);
const state=getStore({siteID:site,token,consistency:'strong',name:'hen-bea-companion-books'});
const read={type:'json',consistency:'strong'},bin={type:'arrayBuffer',consistency:'strong'};
const changes=[], changed=[];
const paths=(id,n)=>({key:'books/'+id+'/receipt',name:'pages/'+String(n).padStart(2,'0')+'.jpg',url:origin+'/activity-books/'+id+'/pages/'+String(n).padStart(2,'0')+'.jpg'});
for(const id of new Set(m.map(x=>x.id))){
 const key=paths(id,1).key;const curr=await state.getWithMetadata(key,read);const r=curr?.data;
 assert.ok(curr?.etag&&r?.status==='published'&&r?.bookId===id&&r.url===origin+'/activity-books/'+id+'/');
 const next=structuredClone(r);next.revisedPageArt??={};
 for(const row of m.filter(x=>x.id===id)){
  const {name}=paths(id,row.page);
  assert.ok(allow.get(id)?.has(row.page));
  assert.equal(r.pages[name],row.old_sha);
  assert.ok(!r.revisedPageArt?.[name]||r.revisedPageArt[name]===row.new_sha);
  const prior=await state.get('books/'+id+'/'+name,bin);assert.equal(H(Buffer.from(prior)),row.old_sha);
  assert.match(row.local,/^[a-z0-9-]+\.jpg$/);
  const src=readFileSync(join(folder,row.local));assert.equal(H(src),row.new_sha);
  assert.equal(src.subarray(0,3).toString('hex'),'ffd8ff');
  assert.ok(src.length<2_000_000);
  const stage='books/'+id+'/page-art-revisions/'+row.new_sha+'.jpg';
  if(!await state.get(stage,bin))await state.set(stage,src,{onlyIfNew:true});
  assert.equal(H(Buffer.from(await state.get(stage,bin))),row.new_sha);
  next.revisedPageArt[name]=row.new_sha;
 }
 changes.push({id,key,previous:r,etag:curr.etag,next});
}
try{
 for(const c of changes){
  const x=await state.setJSON(c.key,c.next,{onlyIfMatch:c.etag});
  assert.ok(x.modified&&x.etag);changed.push({...c,newtag:x.etag});
 }
 for(const row of m){
  const {url,name}=paths(row.id,row.page);
  const v=await fetch(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(30_000)});
  assert.equal(v.status,200);assert.equal(H(Buffer.from(await v.arrayBuffer())),row.new_sha);
 }
 for(const c of changes){
  const base=origin+'/activity-books/'+c.id+'/';
  const req=await fetch(base+'publication.json',{cache:'no-store',signal:AbortSignal.timeout(30_000)});
  assert.ok(req.ok);
  const page=await req.json();assert.equal(page.interiorHash,c.previous.interiorHash);
  for(const x of m.filter(x=>x.id===c.id))assert.equal(page.pages[paths(c.id,x.page).name],x.new_sha);
  const house=await fetch(base+'house/book.json',{cache:'no-store',signal:AbortSignal.timeout(30_000)});
  assert.ok(house.ok);assert.equal((await house.json()).bookId,c.id);
 }
 console.log('COMPANION_COLOUR_ART_LIVE_VERIFIED '+changes.length+' books '+m.length+' images; printed QR URLs retained.');
}catch(e){
 for(const c of changed.reverse()){
  const u=await state.setJSON(c.key,c.previous,{onlyIfMatch:c.newtag});
  if(!u.modified)console.error('COMPANION_RECEIPT_REQUIRES_MANUAL_RECONCILIATION '+c.id);
 }
 throw e;
}
