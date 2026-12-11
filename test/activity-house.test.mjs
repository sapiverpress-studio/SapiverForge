import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createActivityHouseHandler,installHouseManifest} from '../lib/activity-house/route.mjs';
import {verifyHousePlan} from '../lib/activity-house/book-data.mjs';
import {syncHouseOne,verifyHousePublic} from '../scripts/sync-activity-house.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const raw=Buffer.from(JSON.stringify({title:'Test book',age:'5-6',pages:Array.from({length:35},(_,i)=>({page:i+1,area:'hand',variant:'trace',title:'Test '+i,words:['cat'],secret:'do not expose'})),endMatter:[36,37,38,39,40]}));
const manifestHash=sha(raw),interiorHash=sha('interior'),bookId='hb-'+sha('sapiver-book-v1\n'+manifestHash+'\n'+interiorHash).slice(0,32),url='https://suite.sapiverpress.co.uk/activity-books/'+bookId+'/',html=Buffer.from('<html>Legacy</html>');
const receipt={bookId,url,manifestHash,interiorHash,interactiveHash:sha(html),scriptHash:Buffer.from(sha('script'),'hex').toString('base64'),status:'published',publicApprovedAt:'2026-12-01T09:00:00Z',pages:{}};
const prefix='books/'+bookId+'/';
function store(record=receipt){const m=new Map([[prefix+'receipt',record],[prefix+'index.html',html]]);return {m,get:async k=>m.get(k)??null,set:async(k,v,o)=>{if(!o?.onlyIfNew||!m.has(k))m.set(k,v)}}}
test('book data matches exact edition and excludes unapproved fields',()=>{const b=verifyHousePlan(raw,receipt);assert.equal(b.activities.length,35);assert.equal(b.activities[0].art,'../pages/01.jpg');assert.equal(b.activities[0].secret,undefined);assert.throws(()=>verifyHousePlan(Buffer.from('{}'),receipt));assert.throws(()=>verifyHousePlan(raw,{...receipt,bookId:'hb-'+'f'.repeat(32)}))});
test('legacy URL unchanged; approved house assets and JSON are accessible only after installation',async()=>{const s=store(),h=createActivityHouseHandler(s);let r=await h(new Request(url));assert.equal(await r.text(),html.toString());assert.equal((await h(new Request(url+'house/'))).status,404);await installHouseManifest(s,raw,receipt);await installHouseManifest(s,raw,receipt);r=await h(new Request(url+'house/'));assert.equal(r.status,200);assert.match(await r.text(),/integrity="sha256-/);assert.match(r.headers.get('content-security-policy'),/sha256-/);r=await h(new Request(url+'house/book.json'));assert.equal(r.status,200);assert.equal((await r.json()).bookId,bookId);for(const name of ['keyboard','keyboard.js','style.css','app.js'])assert.equal((await h(new Request(url+'house/'+name))).status,200);assert.equal((await h(new Request(url+'house/secret.json'))).status,404);assert.equal((await h(new Request(url+'house/',{method:'POST'}))).status,405);assert.equal(await (await h(new Request(url+'house/book.json',{method:'HEAD'}))).text(),'');assert.equal((await h(new Request(url))).status,302);assert.equal((await h(new Request(url))).headers.get('location'),new URL(url).pathname+'house/');assert.equal(await (await h(new Request(url+'index.html'))).text(),html.toString())});
test('private, missing and tampered manifests cannot publish',async()=>{const s=store({...receipt,status:'pilot'});await assert.rejects(installHouseManifest(s,raw,{...receipt,status:'pilot'}));s.m.set(prefix+'house-v1/manifest',raw);assert.equal((await createActivityHouseHandler(s)(new Request(url+'house/book.json'))).status,404);s.m.set(prefix+'receipt',receipt);s.m.set(prefix+'house-v1/manifest',Buffer.from('{}'));assert.equal((await createActivityHouseHandler(s)(new Request(url+'house/book.json'))).status,503)});
test('unrequested revisions never write',async()=>{let writes=0;const s={get:async()=>null,set:async()=>writes++};assert.equal((await syncHouseOne({source:s,dest:s,revision:'r'.repeat(32)})).phase,'not_requested');assert.equal(writes,0)});

import {calculate,wordPool,buildMaze,mazePath} from '../lib/activity-house/learning-tools.mjs';
import {houseHtml,houseJs} from '../lib/activity-house/runtime.mjs';
test('learning tools preserve shared shell and safe arithmetic',()=>{assert.match(houseHtml,/#tools/);assert.doesNotThrow(()=>new Function(houseJs));assert.equal(calculate(12,'+',9),21);assert.equal(calculate(9,'−',12),-3);assert.equal(calculate(7,'×',6),42);assert.equal(calculate(12,'÷',4),3);assert.equal(calculate(1,'÷',0),null);assert.equal(calculate(1,'bad',2),null);assert.equal(calculate(Infinity,'+',1),null);assert.equal(calculate(1e12,'×',2),null)});
test('word detective uses deduplicated edition vocabulary only',()=>{const b={activities:[{area:'spell',words:['snow','PARADE','snow','!']},{area:'hand',words:['ice']},{area:'math',words:['wrong']}]};assert.deepEqual(wordPool(b,'easy'),['SNOW','ICE']);assert.deepEqual(wordPool(b,'hard'),['PARADE']);assert.deepEqual(wordPool({activities:[]},'all'),[])});
test('fresh mazes are connected trees, symmetrical and solvable at every difficulty',()=>{let seed=12345;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};for(const n of [5,7,10])for(let i=0;i<80;i++){const m=buildMaze(n,rnd),p=mazePath(m,0,n*n-1);assert.equal(p[0],0);assert.equal(p.at(-1),n*n-1);assert.equal(m.walls.flat().filter(x=>!x).length,2*(n*n-1));for(let a=0;a<n*n;a++){let r=Math.floor(a/n),c=a%n;for(const [d,dy,dx] of [[0,-1,0],[1,0,1],[2,1,0],[3,0,-1]]){let y=r+dy,x=c+dx;if(y<0||y>=n||x<0||x>=n)assert.equal(m.walls[a][d],1);else assert.equal(m.walls[a][d],m.walls[y*n+x][(d+2)%4])}}}assert.throws(()=>buildMaze(100))});

test('permanent QR root falls back to original companion for missing or corrupt data; private never promoted',async()=>{const s=store(),h=createActivityHouseHandler(s);assert.equal(await (await h(new Request(url))).text(),html.toString());await installHouseManifest(s,raw,receipt);for(const path of [url,url.slice(0,-1)]){const r=await h(new Request(path));assert.equal(r.status,302);assert.equal(r.headers.get('location'),new URL(url).pathname+'house/');}assert.equal((await h(new Request(url,{method:'HEAD'}))).status,302);assert.equal((await h(new Request(url,{method:'POST'}))).status,405);assert.equal(await (await h(new Request(url+'index.html'))).text(),html.toString());s.m.set(prefix+'house-v1/manifest',Buffer.from('{}'));assert.equal(await (await h(new Request(url))).text(),html.toString());s.m.set(prefix+'house-v1/manifest',raw);s.m.set(prefix+'receipt',{...receipt,status:'pilot'});assert.equal((await h(new Request(url))).status,401);});

test('house sync verification checks exact JSON and canonical route, and rejects legacy-only routing',async()=>{const s=store();await installHouseManifest(s,raw,receipt);const h=createActivityHouseHandler(s),request=async u=>h(new Request(u));assert.equal(await verifyHousePublic(receipt,raw,request),url);await assert.rejects(verifyHousePublic(receipt,raw,async u=>String(u)===url?new Response('legacy',{status:200}):request(u)),/Permanent QR URL/);await assert.rejects(verifyHousePublic(receipt,raw,async u=>String(u)===url+'house/book.json'?Response.json({bookId,activities:[]}):request(u)),/public data differs/);});

import {libraryHandler,listLibraryBooks,registerPaperback,paperbackAsin,paperbackKey,ASSOCIATE_TAG} from '../lib/activity-house/book-library.mjs';
function libraryFixture({title='Winter Canal Walk',status='published',age='5-6',cover=true,verified=true,corrupt=false}={}){
 const manifest=Buffer.from(JSON.stringify({title,age,pages:Array.from({length:35},(_,i)=>({page:i+1,area:'hand',variant:'trace',title:'Trace',words:['secretword']})),endMatter:[36,37,38,39,40]}));
 const manifestHash=sha(manifest),interiorHash=sha('interior'),sourceHash=sha('source'),id='hb-'+sha('sapiver-book-v1\n'+manifestHash+'\n'+interiorHash).slice(0,32),url='https://suite.sapiverpress.co.uk/activity-books/'+id+'/',prefix='books/'+id+'/';
 return {id,entries:[[prefix+'receipt',{bookId:id,url,status,manifestHash,interiorHash,sourceArchiveHash:sourceHash,interactiveHash:sha('html'),publicApprovedAt:'2026-12-01T09:00:00Z',pages:cover?{'pages/00.jpg':sha('cover')}:{} }],[prefix+'house-v1/manifest',corrupt?Buffer.from('{}'):manifest],['activity-house-sync/'+id.slice(3),{phase:verified?'verified':'pending',url,manifestHash,sourceHash}]]};
}
function libraryStore(fixtures){
 const data=new Map(fixtures.flatMap(f=>f.entries));
 return {get:async k=>data.get(k)??null,setJSON:async(k,v)=>data.set(k,v),list:async function*({prefix}){const keys=[...data.keys()].filter(k=>k.startsWith(prefix));yield {blobs:keys.slice(0,2).map(key=>({key}))};yield {blobs:keys.slice(2).map(key=>({key}))}}};
}
test('library includes only exact verified publicly approved editions',async()=>{
 const a=libraryFixture(),b=libraryFixture({title:'Woodland Adventure',age:'6-7'});
 const s=libraryStore([a,b,libraryFixture({title:'Private book',status:'pilot'}),libraryFixture({title:'Unverified book',verified:false}),libraryFixture({title:'Corrupt book',corrupt:true}),libraryFixture({title:'No cover',cover:false})]);
 const books=await listLibraryBooks(s);
 assert.equal(books.length,2);assert.equal(books.find(x=>x.bookId===a.id).counts.hand,35);
 assert.equal(books[0].pages,40);assert.equal(books[0].activities,35);
 assert.ok(!JSON.stringify(books).includes('secretword'));
 assert.equal(books[0].amazon,null);
 const base='https://suite.sapiverpress.co.uk/activity-books/';
 const response=await libraryHandler(new Request(base),s),html=await response.text();
 assert.equal(response.status,200);assert.match(html,/Winter Canal Walk/);assert.match(html,/Woodland Adventure/);
 assert.ok(html.includes('id="'+a.id+'"'));assert.ok(!html.includes('href="/"'));
 assert.ok(!/href="[^"]*(?:clearforge|daily-brief|newsletter|\/news\/)/i.test(html));
 assert.ok(!html.includes('secretword'));assert.ok(!html.includes('amazon.co.uk/s?'));assert.deepEqual([...html.matchAll(/href="(https:\/\/sapiverprints\.etsy\.com[^"]*)"/g)].map(m=>m[1]),['https://sapiverprints.etsy.com?coupon=WEB10']);assert.ok(!html.includes('Buy paperback on Amazon UK'));assert.ok(!html.includes('Private book'));
 assert.equal((await libraryHandler(new Request(base,{method:'POST'}),s)).status,405);
 assert.equal((await libraryHandler(new Request(base,{method:'HEAD'}),s)).status,200);
 const redir=await libraryHandler(new Request(base.slice(0,-1)+'?age=5-6'),s);
 assert.equal(redir.status,308);assert.equal(redir.headers.get('location'),'/activity-books/?age=5-6');
 const filtered=await (await libraryHandler(new Request(base+'?age=5-6'),s)).text();
 assert.match(filtered,/Winter Canal Walk/);assert.ok(!filtered.includes('Woodland Adventure'));
 const escaped=await (await libraryHandler(new Request(base+'?q=%3Cscript%3E'),s)).text();
 assert.ok(!escaped.includes('<script>'));assert.ok(escaped.includes('&lt;script&gt;'));
 await assert.rejects(registerPaperback(s,{bookId:a.id,title:'Wrong title',product:'B012345678',confirmed:true}));
 await assert.rejects(registerPaperback(s,{bookId:a.id,title:'Winter Canal Walk',product:'B012345678',confirmed:false}));
 await assert.rejects(registerPaperback(s,{bookId:a.id,title:'Winter Canal Walk',product:'https://evil.example/dp/B012345678',confirmed:true}));
 const record=await registerPaperback(s,{bookId:a.id,title:'Winter Canal Walk',product:'https://www.amazon.co.uk/dp/B012345678?tag='+ASSOCIATE_TAG,confirmed:true});
 assert.equal(record.amazon.url,'https://www.amazon.co.uk/dp/B012345678?tag='+ASSOCIATE_TAG);
 const mapped=await listLibraryBooks(s);
 assert.equal(mapped.length,2);
 assert.equal(mapped.find(x=>x.bookId===a.id).amazon.url,record.amazon.url);
 assert.equal(mapped.find(x=>x.bookId===b.id).amazon,null);
 const linked=await (await libraryHandler(new Request(base),s)).text();
 assert.match(linked,/Ad · Amazon affiliate link/);
 assert.match(linked,/As an Amazon Associate I earn from qualifying purchases/);
 assert.ok(linked.includes('rel="sponsored noopener noreferrer"'));
 await registerPaperback(s,{bookId:a.id,title:'Winter Canal Walk',operation:'remove',confirmed:true});
 assert.equal((await listLibraryBooks(s)).find(x=>x.bookId===a.id).amazon,null);
 assert.equal((await listLibraryBooks(s)).length,2);
});
test('paperback input rejects arbitrary URLs and foreign tags',()=>{
 assert.equal(paperbackAsin('B012345678'),'B012345678');
 assert.equal(paperbackAsin('https://amazon.co.uk/Title/dp/B012345678/ref=x?tag='+ASSOCIATE_TAG),'B012345678');
 for(const s of ['https://amazon.co.uk.evil.example/dp/B012345678','http://amazon.co.uk/dp/B012345678','https://amazon.co.uk/dp/B012345678?tag=wrong-21','https://amzn.to/short','https://amazon.co.uk/s?k=book','javascript:alert(1)'])assert.throws(()=>paperbackAsin(s));
});

import {approveLaunch,launchFeed} from '../lib/activity-house/book-launch.mjs';
import {bookLaunchHandler} from '../lib/activity-house/book-launch-route.mjs';
test('launch approval updates only exact existing library card and queues its library destination',async()=>{
 const a=libraryFixture(),b=libraryFixture({title:'Other book'}),s=libraryStore([a,b]),r=a.entries[0][1];
 const input={bookId:a.id,title:'Winter Canal Walk',manifestHash:r.manifestHash,interiorHash:r.interiorHash,product:'B012345678',confirmed:true};
 const base='https://suite.sapiverpress.co.uk';
 const request=(secret,origin=base)=>new Request(base+'/api/book-launch',{method:'POST',headers:{authorization:'Bearer '+secret,origin,'content-type':'application/json'},body:JSON.stringify(input)});
 assert.equal((await bookLaunchHandler(request('wrong'),s,{password:'secret'})).status,401);
 assert.equal((await bookLaunchHandler(request('secret','https://evil.example'),s,{password:'secret'})).status,403);
 assert.equal((await launchFeed(s)).items.length,0);
 await assert.rejects(approveLaunch(s,{...input,confirmed:false}));
 await assert.rejects(approveLaunch(s,{...input,manifestHash:'a'.repeat(64)}));
 const dispatchCalls=[];
 const result=await bookLaunchHandler(request('secret'),s,{password:'secret',pinToken:'test',fetchImpl:async(url,o)=>{assert.equal((await launchFeed(s)).items[0].bookId,a.id,'Approval must persist before dispatch');dispatchCalls.push(JSON.parse(o.body));return {status:204};}});
 assert.equal(result.status,202);
 const queued=await result.json();
 assert.equal(queued.pinTrigger.status,'requested');assert.deepEqual(dispatchCalls,[{ref:'main',inputs:{book_id:a.id}}]);
 const retried=await bookLaunchHandler(request('secret'),s,{password:'secret',pinToken:'test',fetchImpl:async()=>{throw Error('offline');}});
 assert.equal(retried.status,202);assert.equal((await retried.json()).pinTrigger.status,'fallback');assert.equal((await launchFeed(s)).items.length,1);
 assert.equal(queued.pin.link,base+'/activity-books/?book='+a.id);
 assert.equal((await launchFeed(s)).items.length,1);
 assert.deepEqual((await launchFeed(s)).items[0],queued.pin);
 const page=await (await libraryHandler(new Request(queued.pin.link),s)).text();
 assert.equal((page.match(/data-book-id="/g)||[]).length,1);assert.ok(page.includes(a.id));assert.ok(!page.includes(b.id));assert.ok(page.includes('B012345678?tag='+ASSOCIATE_TAG));assert.ok(!page.includes('href="/"'));
 assert.equal((await listLibraryBooks(s)).find(x=>x.bookId===b.id).amazon,null);
 assert.equal((await approveLaunch(s,input)).phase,'queued');
 await assert.rejects(approveLaunch(s,{...input,product:'B987654321'}));
 const posted=await bookLaunchHandler(new Request(base+'/api/book-launch?book_id='+a.id),s,{fetchImpl:async()=>new Response(JSON.stringify({byBookId:{[a.id]:{pinId:'123',link:queued.pin.link}}}),{status:200})});
 assert.equal((await posted.json()).phase,'posted');
 await registerPaperback(s,{bookId:a.id,title:'Winter Canal Walk',operation:'remove',confirmed:true});
 assert.equal((await launchFeed(s)).items.length,0);
});

test('Google sitemap follows confirmed paperback registrations, never companion-only or private editions',async()=>{
 const a=libraryFixture({title:'Snow & Ice'}),b=libraryFixture({title:'Companion only'}),p=libraryFixture({title:'Private',status:'pilot'});
 const s=libraryStore([a,b,p]),base='https://suite.sapiverpress.co.uk/activity-books/',mapUrl=base+'sitemap.xml',detail=base+'?book='+a.id;
 const read=async()=>{const r=await libraryHandler(new Request(mapUrl),s);assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/^application\/xml/);return r.text()};
 assert.equal(((await read()).match(/<loc>/g)||[]).length,1);
 await registerPaperback(s,{bookId:a.id,title:'Snow & Ice',product:'B012345678',confirmed:true});
 let xml=await read();assert.ok(xml.includes('<loc>'+detail+'</loc>'));assert.ok(!xml.includes(b.id));assert.ok(!xml.includes(p.id));assert.ok(!xml.includes('/house/'));
 const page=await libraryHandler(new Request(detail),s),html=await page.text();
 assert.equal(page.status,200);assert.ok(html.includes('<link rel="canonical" href="'+detail+'">'));assert.match(html,/<title>Snow &amp; Ice \| Activity book for ages 5-6/);assert.ok(!html.includes(b.id));
 assert.ok((await (await libraryHandler(new Request(base),s)).text()).includes('href="'+detail+'"'));
 assert.match(await (await libraryHandler(new Request(base+'?book='+b.id),s)).text(),/name="robots" content="noindex, follow"/);
 assert.equal((await libraryHandler(new Request(base+'?book='+p.id),s)).status,404);
 assert.equal((await libraryHandler(new Request(mapUrl,{method:'POST'}),s)).status,405);
 assert.equal(await (await libraryHandler(new Request(mapUrl,{method:'HEAD'}),s)).text(),'');
 await registerPaperback(s,{bookId:a.id,title:'Snow & Ice',operation:'remove',confirmed:true});
 assert.ok(!(await read()).includes(a.id));
 const broken={async *list(){throw Error('storage unavailable')}};
 assert.equal((await libraryHandler(new Request(mapUrl),broken)).status,503);
});
