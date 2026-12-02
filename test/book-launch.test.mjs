import test from 'node:test';
import assert from 'node:assert/strict';
import {authorised,pinForBook,approveLaunch,launchFeed} from '../lib/book-launch.mjs';
import {zipDirectory} from '../public/book-launch/zip.mjs';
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
