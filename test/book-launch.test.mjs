import test from 'node:test';
import assert from 'node:assert/strict';
import {authorised,pinForBook,approveLaunch,launchFeed} from '../lib/activity-house/book-launch.mjs';
import {zipDirectory,inspectCompleteBook} from '../public/book-launch/zip.mjs';
const id='hb-'+'a'.repeat(32);
test('owner auth and canonical book-specific Pin destination',()=>{
 assert.equal(authorised('Bearer abc','abc'),true);assert.equal(authorised('Bearer abc','different'),false);assert.equal(authorised('abc','abc'),false);
 const pin=pinForBook({bookId:id,title:'Book',age:'5-6',counts:{math:2},amazon:{confirmed:true}});
 assert.equal(pin.link,'https://suite.sapiverpress.co.uk/activity-books/?book='+id);assert.ok(pin.description.startsWith('Ad'));assert.ok(!pin.link.includes('amazon'));assert.equal(pin.image,'https://suite.sapiverpress.co.uk/activity-books/'+id+'/pages/00.jpg');
 assert.throws(()=>pinForBook({bookId:id,title:'Book',counts:{math:2}}));
});
test('invalid identities and unapproved launch do not reach storage',async()=>{
 const noAccess=new Proxy({},{get(){throw Error('Unexpected storage access');}});
 await assert.rejects(approveLaunch(noAccess,{bookId:id,confirmed:false}),/approval/);
 await assert.rejects(approveLaunch(noAccess,{bookId:id,manifestHash:'b'.repeat(64),interiorHash:'c'.repeat(64),confirmed:true}),/identity/);
 assert.throws(()=>zipDirectory(new Uint8Array(40)));
});
test('empty library returns no launchable books',async()=>{
 const store={async *list(){yield {blobs:[]};},async get(){throw Error('Unexpected storage access');}};
 const feed=await launchFeed(store);assert.equal(feed.schemaVersion,1);assert.deepEqual(feed.items,[]);
});

test('real deflated ZIP with original manifest and interior produces the same edition identity',async()=>{
 const {createHash}=await import('node:crypto'),{deflateRawSync,crc32}=await import('node:zlib');
 const hash=b=>createHash('sha256').update(b).digest('hex');
 const manifest=Buffer.from(JSON.stringify({title:'Winter Activity Book',age:'5-6',pages:Array.from({length:35},(_,i)=>({page:i+1,area:'hand',title:'Trace',variant:'trace'})),endMatter:[36,37,38,39,40]})),interior=Buffer.from('%PDF-1.7\noriginal interior bytes\n%%EOF');
 const parts=[],central=[];let offset=0;
 for(const [name,raw] of [['BOOK_PLAN.json',manifest],['KDP/KDP_40_Page_Interior_A4.pdf',interior]]){
  const n=Buffer.from(name),z=deflateRawSync(raw),local=Buffer.alloc(30),cd=Buffer.alloc(46);
  local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(8,8);local.writeUInt32LE(crc32(raw),14);local.writeUInt32LE(z.length,18);local.writeUInt32LE(raw.length,22);local.writeUInt16LE(n.length,26);
  cd.writeUInt32LE(0x02014b50);cd.writeUInt16LE(20,4);cd.writeUInt16LE(20,6);cd.writeUInt16LE(8,10);cd.writeUInt32LE(crc32(raw),16);cd.writeUInt32LE(z.length,20);cd.writeUInt32LE(raw.length,24);cd.writeUInt16LE(n.length,28);cd.writeUInt32LE(offset,42);
  parts.push(local,n,z);central.push(cd,n);offset+=local.length+n.length+z.length;
 }
 const cd=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(2,8);end.writeUInt16LE(2,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(offset,16);
 const out=await inspectCompleteBook(Buffer.concat([...parts,cd,end]));
 assert.equal(out.manifestHash,hash(manifest));assert.equal(out.interiorHash,hash(interior));assert.equal(out.bookId,'hb-'+hash('sapiver-book-v1\n'+hash(manifest)+'\n'+hash(interior)).slice(0,32));
});

import {guideHtml,chooseSamples} from '../public/book-launch/guide.mjs';
import {resolvePaperbackProduct} from '../lib/activity-house/book-launch-route.mjs';
test('offline guide contains exact ASIN, numbered downloads, escaped text, and copy controls',()=>{
 const plan={title:'<script>unsafe</script>',age:'5-6',pages:[{page:1,area:'math'},{page:2,area:'spell'},{page:3,area:'music'}]};
 const images=chooseSamples(plan).map(p=>({...p,dataUrl:'data:image/jpeg;base64,abcd'}));
 const html=guideHtml({plan,bookId:id,asin:'B012345678',images});
 assert.ok(html.includes('&lt;script&gt;unsafe&lt;/script&gt;'));assert.ok(!html.includes('<script>unsafe</script>'));
 assert.ok(html.includes('B012345678'));assert.equal((html.match(/download="Aplus-/g)||[]).length,3);assert.ok(html.includes('Copy Headline'));assert.ok(html.includes('Standard Three Images and Text'));
 assert.throws(()=>guideHtml({plan,bookId:id,asin:'bad',images}));
});
test('only approved Amazon short redirects are resolved and foreign hosts never fetched',async()=>{
 const calls=[],fetchImpl=async url=>{calls.push(url);return new Response(null,{status:302,headers:{location:'https://www.amazon.co.uk/dp/B012345678?tag=sapiverpres03-21'}});};
 assert.equal(await resolvePaperbackProduct('https://link.amazon/abc',fetchImpl),'https://www.amazon.co.uk/dp/B012345678?tag=sapiverpres03-21');assert.equal(calls.length,1);
 await assert.rejects(resolvePaperbackProduct('https://link.amazon/abc',async()=>new Response(null,{status:302,headers:{location:'https://evil.test/dp/B012345678'}})),/Amazon UK/);
 assert.equal(await resolvePaperbackProduct('B012345678',fetchImpl),'B012345678');
});
