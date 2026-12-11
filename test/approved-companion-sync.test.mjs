import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {authorisedRevision,publishExact,syncOne,stageArchive,verifyPublic} from '../scripts/approved-companion-sync.mjs';
// Tests use isolated in-memory stores and synthetic bytes, or an explicitly supplied
// local real book. Never read or write Netlify production data.
const sha=b=>createHash('sha256').update(b).digest('hex'),revision='r'.repeat(32),productId='p'.repeat(32),at=1795784400000;
const pages=[...Array.from({length:36},(_,i)=>'pages/'+String(i).padStart(2,'0')+'.jpg'),'pages/39.jpg','pages/40.jpg'];
const archive=process.env.SAPIVER_TEST_BOOK?readFileSync(process.env.SAPIVER_TEST_BOOK):Buffer.from('synthetic test archive');
const sourceHash=sha(archive),plan={sourceHash},approvalHash=sha(JSON.stringify(plan));
const request={revision,sourceHash,approvalHash},claim={approvalHash,at,publicCompanionApproved:true},state={phase:'published',type:'digital',metadata:{kind:'activity-book'},sourceKind:'activity-book',productId,approvalHash,sourceHash,plan,archiveKey:'uploads/'+revision+'/original.zip',listingId:123,publishedAt:at+1000},product={currentRevision:revision,etsyListingId:123},revisionRecord={id:revision,phase:'published',listingId:123};
function fixture(){const assets=Object.fromEntries(['index.html',...pages].map(n=>[n,Buffer.from('test '+n)]));const manifestHash=sha('manifest'),interiorHash=sha('interior'),bookId='hb-'+sha('sapiver-book-v1\n'+manifestHash+'\n'+interiorHash).slice(0,32),url='https://suite.sapiverpress.co.uk/activity-books/'+bookId+'/';return {assets,receipt:{manifestHash,interiorHash,bookId,url,interactiveHash:sha(assets['index.html']),pages:Object.fromEntries(pages.map(n=>[n,sha(assets[n])])),scriptHash:Buffer.from(sha('script'),'hex').toString('base64'),sourceArchiveHash:sourceHash}};}
const realFixture=process.env.SAPIVER_TEST_BOOK?stageArchive(archive,sourceHash):fixture();
class Store{m=new Map();writes=0;async get(k){return this.m.get(k)?.data??null;}async getWithMetadata(k){return this.m.get(k)||null;}async set(k,data,o={}){const x=this.m.get(k);if((o.onlyIfNew&&x)||(o.onlyIfMatch&&x?.etag!==o.onlyIfMatch))return {modified:false};this.m.set(k,{data,etag:String(++this.writes)});return {modified:true};}async setJSON(k,v,o){return this.set(k,v,o);}}
async function source(){const s=new Store();for(const [key,v] of [['companion-requests/'+revision,request],['claims/'+revision+'/publish',claim],['uploads/'+revision+'/state',state],['products/'+productId+'/record',product],['products/'+productId+'/revisions/'+revision,revisionRecord],[state.archiveKey,archive]])await s.set(key,v);return s;}
const pack=()=>realFixture;
const mockPublic=async (r,dest)=>{const prefix='books/'+r.bookId+'/';const record=await dest.get(prefix+'receipt');return async input=>{const rel=String(input).slice(r.url.length),n=rel||'index.html';if(record?.status!=='published')return new Response('Not found',{status:404});if(n==='publication.json')return Response.json(record);const data=await dest.get(prefix+n);return data?new Response(data,{headers:{'content-type':n==='index.html'?'text/html':'image/jpeg'}}):new Response('Not found',{status:404});};};
test('approval gate excludes stale, unapproved, pending, tampered and unrelated records',()=>{const valid={revision,request,claim,state,product,revisionRecord};assert.equal(authorisedRevision(valid),true);for(const changed of [{claim:{...claim,publicCompanionApproved:false}},{state:{...state,phase:'publishing'}},{state:{...state,sourceKind:'seller-kit'}},{state:{...state,plan:{sourceHash:'f'.repeat(64)}}},{revisionRecord:{...revisionRecord,phase:'ready_for_approval'}},{product:{...product,etsyListingId:456}}])assert.equal(authorisedRevision({...valid,...changed}),false);assert.equal(authorisedRevision({...valid,product:{...product,currentRevision:'z'.repeat(32)}}),true);});
test('unapproved and unpublished source writes no destination files',async()=>{const s=await source(),d=new Store();await s.setJSON('claims/'+revision+'/publish',{...claim,publicCompanionApproved:false});const r=await syncOne({source:s,dest:d,revision,packageArchive:pack});assert.equal(r.phase,'pending_or_unapproved');assert.equal(d.writes,0);});
test('exact publication is verified and retry never overwrites existing content',async()=>{const s=await source(),d=new Store();const verify=async r=>verifyPublic(r,await mockPublic(r,d));const r=await syncOne({source:s,dest:d,revision,packageArchive:pack,verify});assert.equal(r.phase,'verified');assert.equal(r.url,realFixture.receipt.url);const writes=d.writes;assert.equal((await syncOne({source:s,dest:d,revision,packageArchive:pack,verify})).phase,'already_verified');assert.equal(d.writes,writes);assert.equal(d.m.size,41);});
test('asset mismatch or prior collision cannot approve QR',async()=>{const {receipt,assets}=realFixture,d=new Store();await assert.rejects(publishExact({dest:d,receipt,assets:{...assets,'index.html':Buffer.from('changed')},approvedAt:at}));assert.equal(d.writes,0);await d.set('books/'+receipt.bookId+'/index.html',Buffer.from('collision'));await assert.rejects(publishExact({dest:d,receipt,assets,approvedAt:at}));assert.equal(await d.get('books/'+receipt.bookId+'/receipt'),null);});
test('exact protected pilot can be promoted but public receipt is not overwritten',async()=>{const {receipt,assets}=realFixture,d=new Store(),key='books/'+receipt.bookId+'/receipt';await d.setJSON(key,{...receipt,status:'pilot',previewHash:sha('test')});const live=await publishExact({dest:d,receipt,assets,approvedAt:at});assert.equal(live.status,'published');assert.equal(live.publicApprovedAt,new Date(at).toISOString());const writes=d.writes;await publishExact({dest:d,receipt,assets,approvedAt:at+999});assert.equal(d.writes,writes);assert.equal((await d.get(key)).publicApprovedAt,live.publicApprovedAt);});
test('public checker rejects changed page or non-published receipt',async()=>{const {receipt,assets}=realFixture,d=new Store();await publishExact({dest:d,receipt,assets,approvedAt:at});const f=await mockPublic(receipt,d);await assert.rejects(verifyPublic(receipt,async u=>String(u).endsWith('pages/00.jpg')?new Response('wrong',{headers:{'content-type':'image/jpeg'}}):f(u)));await assert.rejects(verifyPublic(receipt,async u=>String(u).endsWith('publication.json')?Response.json({...receipt,status:'pilot'}):f(u)));});
test('failed public verification leaves merchant state intact and retry checks the same receipt',async()=>{const s=await source(),d=new Store();await assert.rejects(syncOne({source:s,dest:d,revision,packageArchive:pack,verify:async()=>{throw Error('HTTP failure');}}));assert.equal(await d.get('companion-sync/'+revision),null);assert.equal((await s.get('uploads/'+revision+'/state')).phase,'published');const r=await syncOne({source:s,dest:d,revision,packageArchive:pack,verify:async r=>verifyPublic(r,await mockPublic(r,d))});assert.equal(r.phase,'verified');});
if(process.env.SAPIVER_TEST_BOOK&&process.env.SAPIVER_ROUTE_SOURCE)test('exact original pack works with copied real suite handler, which blocks private files',async()=>{const {createCompanionHandler}=await import(process.env.SAPIVER_ROUTE_SOURCE);const {receipt,assets}=realFixture,d=new Store();const handler=createCompanionHandler(d);const req=path=>handler(new Request(path));assert.equal((await req(receipt.url+'publication.json')).status,404);await publishExact({dest:d,receipt,assets,approvedAt:at});assert.equal(await verifyPublic(receipt,req),receipt.url);for(const n of ['BOOK_PLAN.json','KDP/KDP_40_Page_Interior_A4.pdf','pages/36.jpg','pages/37.jpg','pages/38.jpg'])assert.equal((await req(receipt.url+n)).status,404);});

async function bundleSource(realDir){
 const s=new Store(),ages=['4-5','5-6','6-7'],members=[],prepared=new Map(),rawBundle=Buffer.from('private printable-only archive');
 for(const age of ages){
  const raw=realDir?readFileSync(realDir+'/ages-'+age+'.zip'):Buffer.from('exact private edition '+age+' '.repeat(40));
  const hash=sha(raw),printable=[{name:'Etsy/Activity_Book_A4.pdf',sha256:sha('pdf '+age)}];
  let staged;
  if(realDir)staged=stageArchive(raw,hash,true);
  else{
   const manifest=Buffer.from(JSON.stringify({title:'Robots',age,pages:Array.from({length:35},(_,i)=>({page:i+1,title:'Colouring',area:'color',variant:'colouring'})),endMatter:[36,37,38,39,40]}));
   const manifestHash=sha(manifest),interiorHash=sha('interior '+age),bookId='hb-'+sha('sapiver-book-v1\n'+manifestHash+'\n'+interiorHash).slice(0,32);
   staged={...fixture(),manifest,printable};
   Object.assign(staged.receipt,{manifestHash,interiorHash,bookId,url:'https://suite.sapiverpress.co.uk/activity-books/'+bookId+'/',sourceArchiveHash:hash});
  }
  prepared.set(hash,staged);
  members.push({age,bytes:raw.length,sha256:hash,storageRevision:revision,manifestHash:staged.receipt.manifestHash,printable:staged.printable});
  for(let i=0;i<Math.ceil(raw.length/2_000_000);i++)await s.set('uploads/'+revision+'/bundle-companions/'+age+'/'+i,raw.subarray(i*2_000_000,(i+1)*2_000_000));
 }
 const bundlePlan={sourceHash:sha(rawBundle),bundleCompanions:members},bundleApproval=sha(JSON.stringify(bundlePlan));
 const bundle={...state,sourceKind:'activity-book-bundle',metadata:{kind:'activity-book-bundle'},sourceHash:bundlePlan.sourceHash,plan:bundlePlan,approvalHash:bundleApproval};
 for(const [key,v] of [['companion-requests/'+revision,{revision,sourceHash:bundle.sourceHash,approvalHash:bundleApproval}],['claims/'+revision+'/publish',{...claim,approvalHash:bundleApproval}],['uploads/'+revision+'/state',bundle],['products/'+productId+'/record',product],['products/'+productId+'/revisions/'+revision,revisionRecord],[bundle.archiveKey,rawBundle]])await s.set(key,v);
 return {s,bundle,prepared};
}

test('one published bundle raises all three exact companion QR destinations without modifying merchant data',async()=>{
 const {s,prepared}=await bundleSource(process.env.SAPIVER_TEST_BUNDLE_DIR),d=new Store(),sourceWrites=s.writes,house=[];
 const {createActivityHouseHandler,installHouseManifest}=await import('../lib/activity-house/route.mjs');
 const {verifyHousePublic}=await import('../scripts/sync-activity-house.mjs');
 const handler=createActivityHouseHandler(d),request=(url,options)=>handler(new Request(url,options));
 const options={source:s,dest:d,revision,packageArchive:(_,hash)=>prepared.get(hash),
  verify:r=>verifyPublic(r,request),
  publishHouse:async({receipt,manifest})=>{
   await installHouseManifest(d,manifest,receipt);
   await verifyHousePublic(receipt,manifest,request);
   house.push(receipt.bookId);
  }};

 const actual=await syncOne(options);
 assert.equal(actual.phase,'verified');assert.equal(new Set(actual.urls).size,3);assert.equal(house.length,3);
 for(const staged of prepared.values()){
  const r=staged.receipt;
  if(!r.andika)continue;
  assert.equal(Object.keys(r.andika).length,4);
  assert.match((await request(r.url+'index.html')).headers.get('content-security-policy'),/font-src 'self'/);
  assert.match(await (await request(r.url+'house/style.css')).text(),/book-cover-font\.css/);
  assert.match((await request(r.url+'house/')).headers.get('content-security-policy'),/font-src 'self'/);
  for(const name of ['BOOK_PLAN.json','Etsy/Activity_Book_A4.pdf','pages/36.jpg','other.css'])
   assert.equal((await request(r.url+name)).status,404);
 }
 assert.equal(s.writes,sourceWrites);
 assert.equal([...d.m.keys()].filter(k=>k.startsWith('activity-house-sync/')).length,3);
 assert.equal([...d.m.keys()].filter(k=>/KDP\/|\.pdf$|BOOK_PLAN/.test(k)).length,0);
 const total=d.writes;
 assert.deepEqual(await syncOne(options),{phase:'already_verified',urls:actual.urls});
 assert.equal(d.writes,total);
});
test('bundle fails closed for a stale draft, absent approval or changed edition before any public write',async()=>{
 for(const kind of ['draft','unapproved','missing','tampered','wrong-printable']){
  const {s,bundle,prepared}=await bundleSource(),d=new Store();
  if(kind==='draft')await s.setJSON('uploads/'+revision+'/state',{...bundle,phase:'ready_for_approval'});
  if(kind==='unapproved')await s.setJSON('claims/'+revision+'/publish',{approvalHash:bundle.approvalHash,at,publicCompanionApproved:false});
  if(kind==='missing')await s.set('uploads/'+revision+'/bundle-companions/6-7/0',null);
  if(kind==='tampered'){
   const key='uploads/'+revision+'/bundle-companions/6-7/0';await s.set(key,Buffer.alloc((await s.get(key)).length,99));
  }
  if(kind==='wrong-printable')prepared.get(bundle.plan.bundleCompanions[2].sha256).printable=[{name:'Etsy/Activity_Book_A4.pdf',sha256:sha('different PDF')}];
  const run=()=>syncOne({source:s,dest:d,revision,packageArchive:(_,hash)=>prepared.get(hash)});
  if(['draft','unapproved'].includes(kind))assert.equal((await run()).phase,'pending_or_unapproved');
  else await assert.rejects(run(),/companion chunk|archive differs|printable edition/i);
  assert.equal(d.writes,0,kind);
 }
});

test('historical Robot repair requires a new explicit web approval and the exact published bundle',async()=>{
 const {authorisedRobotRepair}=await import('../scripts/approved-companion-sync.mjs');
 const {default:proof}=await import('../lib/activity-house/robot-bundle-repair-proof.json',{with:{type:'json'}});
 const id=proof.revision, p={sourceHash:proof.sourceHash}, h=sha(JSON.stringify(p)), i=proof.listingId;
 const s={...state,sourceKind:'activity-book-bundle',metadata:{kind:'activity-book-bundle'},listingId:i,sourceHash:p.sourceHash,plan:p,approvalHash:h,archiveKey:'uploads/'+id+'/original.zip'};
 const req={revision:id,approvalHash:h,sourceHash:p.sourceHash,requestedAt:at+2000,repair:'robot-building-4633521043',publicRepairApproved:true};
 const a={revision:id,request:req,claim:{approvalHash:h,at},state:s,product:{phase:'published',currentRevision:id,etsyListingId:i},revisionRecord:{id,phase:'published',listingId:i}};
 assert.equal(authorisedRobotRepair(a),true);
 for(const altered of [{request:{...req,publicRepairApproved:false}},{request:{...req,requestedAt:at}},{state:{...s,listingId:123}},{state:{...s,sourceHash:'a'.repeat(64)}},{product:{...a.product,pendingRevision:'x'.repeat(32)}},{claim:null}]){
  assert.equal(authorisedRobotRepair({...a,...altered}),false);
 }
});

test('font receipts cannot add arbitrary assets or incomplete font packs',async()=>{
 const {assets,receipt}=fixture(),d=new Store();
 for(const andika of [{'arbitrary.css':sha('bad')},{'book-cover-font.css':sha('bad')},{}])
  await assert.rejects(publishExact({dest:d,assets,receipt:{...receipt,andika},approvedAt:at}),/publication identity/);
 assert.equal(d.writes,0);
});
