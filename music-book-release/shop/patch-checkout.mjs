/** Add the reviewed book offers without changing any existing product or price. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const root=resolve(process.argv[2]), manifest=resolve(process.argv[3]);
const H=x=>createHash('sha256').update(x).digest('hex');
const offers=JSON.parse(readFileSync(manifest,'utf8'));
const slugs=['musical-trip-to-the-zoo','the-penguins-missing-beat','the-lost-note','the-kite-that-kept-time','four-ways-home','the-chord-that-brought-them-home','the-curtain-wont-wait','music-house-bundle'];
assert.deepEqual(offers.map(o=>o.slug),slugs);
for(let i=0;i<8;i++){
 const o=offers[i]; assert.equal(o.musicBook,true);assert.equal(o.pence,i===7?2500:500);
 assert.equal(o.bundle,i===7);assert.equal(o.files.length,i===7?7:1);
 assert.equal(o.sha,H(JSON.stringify(o.files)));
 assert.equal(o.size,o.files.reduce((n,f)=>n+f.size,0));
 assert.equal(o.sku,'hen-bea-music-'+o.slug+'-direct-v1');assert.match(o.priceId,/^price_[A-Za-z0-9]{8,160}$/);
 assert.match(o.productId,/^prod_[A-Za-z0-9_]{8,160}$/);
 assert.ok(o.files.every(f=>f.kind==='pdf'&&Number.isSafeInteger(f.size)&&f.size>0&&f.size<20_000_000&&/^[a-z0-9-]+-[0-9a-f]{64}\.pdf$/.test(f.key)&&f.key.endsWith(f.sha+'.pdf')));
}
assert.deepEqual(offers[7].files,offers.slice(0,7).map(o=>o.files[0]));
const P='lib/phonics-live/';
const check=(src,old,next)=>{assert.equal(src.split(old).length,2,'Expected exactly one anchor: '+old.slice(0,100));return src.replace(old,()=>next);};
const read=file=>readFileSync(resolve(root,file),'utf8');
const write=(file,s)=>writeFileSync(resolve(root,file),s);
const before=(await import(pathToFileURL(resolve(root,P+'pack-catalog.mjs')).href)).DIRECT_PACKS;
const existing=before.length;
assert.ok(existing>=20 && existing<=40 && before.every(p=>!slugs.includes(p.slug)));
assert.ok(before.every(x=>offers.every(o=>o.productId!==x.productId&&o.priceId!==x.priceId&&o.sku!==x.sku)));
write(P+'music-book-catalog.mjs','export const MUSIC_BOOKS = Object.freeze('+JSON.stringify(offers,null,2)+'.map(Object.freeze));\n');
let catalog=read(P+'pack-catalog.mjs');
catalog=check(catalog,"import {PHONICS_BUNDLE} from './phonics-bundle.mjs';","import {PHONICS_BUNDLE} from './phonics-bundle.mjs';\nimport {MUSIC_BOOKS} from './music-book-catalog.mjs';");
catalog=check(catalog,'...ACTIVITY_PACKS,PHONICS_BUNDLE]);','...ACTIVITY_PACKS,PHONICS_BUNDLE,...MUSIC_BOOKS]);');
write(P+'pack-catalog.mjs',catalog);
let policy=read(P+'seller-policy.mjs');
policy=check(policy,'export const packPage=pack=>',"export const packPage=pack=>pack.musicBook===true?'/shop/books/'+pack.slug+'/':");
policy=check(policy,'export const packFormat=pack=>',"export const packFormat=pack=>pack.musicBook===true?(pack.bundle?'Seven interactive PDF books · separate downloads':pack.pages+'-page interactive PDF book'):");
policy=check(policy,'export const packFileLimit=pack=>',"const MUSIC_SEVEN_SKU='hen-bea-music-music-house-bundle-direct-v1';\nexport const packFileLimit=pack=>pack.musicBook===true&&pack.bundle===true&&pack.sku===MUSIC_SEVEN_SKU?7:");
policy=check(policy,"return /^[1-6]$/u.test(index??'')","return /^[1-7]$/u.test(index??'')&&Number(index)<=packFileLimit(pack)");
policy=check(policy,"  `Product: ${pack.files?","  ...(pack.musicBook===true?[\n   `Product: ${packFormat(pack)}. A digital download only; no item will be posted. A PDF reader is needed to read the book and an internet connection and a browser with JavaScript enabled to open the companion games. The companion website can also be used without a purchase.`,\n   `Total: ${money(pack)} for ${pack.bundle?'all seven books':'one book'}. Sapiver Press is not VAT registered, so no VAT is charged. There is no delivery charge and no subscription. Card payment is handled by Stripe. This checkout is for customers with a UK billing address. A temporary bank authorisation may appear while your payment is checked.`,\n   'After payment is confirmed, use the separate PDF link or links on the confirmation page. We also email your order confirmation and a private link that works for seven days.'\n  ]:[\n  `Product: ${pack.files?");
policy=check(policy,"  'No change-of-mind refunds","  ]),\n  'No change-of-mind refunds");
policy=check(policy,'After paying, you can download your pack straight away.',"After paying, you can download your ${pack.musicBook===true?(pack.bundle?'seven separate PDFs':'interactive PDF'):'pack'} straight away.");
write(P+'seller-policy.mjs',policy);
let live=read(P+'phonics-live.mjs');
live=check(live,"const links=parts.map((part,n)=>","const bookTitles=pack.musicBook===true;\n    const links=parts.map((part,n)=>");
live=check(live,"pack.files?'file '+(n+1)+' of '+parts.length+': '+part.name:pack.name+' (PDF)'","bookTitles?(parts.length>1?'Book '+(n+1)+' of '+parts.length+': ':'')+part.name.slice(0,-4)+' (PDF)':pack.files?'file '+(n+1)+' of '+parts.length+': '+part.name:pack.name+' (PDF)'");
live=check(live,"const tip=pack.files?","const tip=bookTitles?(pack.bundle?'<p>Save each book as a separate PDF. No ZIP to unpack.</p>':'<p>Save your interactive PDF. Tap the activity panel in the book to play online.</p>'):pack.files?");
write(P+'phonics-live.mjs',live);
let fulfillment=read(P+'fulfillment.mjs');
const label="pack.phonicsBundle?'four printable phonics PDFs':pack.files?'printable activity pack':pack.pages+'-page A4 PDF'";
assert.equal(fulfillment.split(label).length,3);
fulfillment=fulfillment.replaceAll(label,"pack.musicBook===true?(pack.bundle?'seven separate interactive PDFs':'interactive PDF'):("+label+")");
fulfillment=check(fulfillment,"+' is ready.</p><p><a","+(pack.musicBook===true&&pack.bundle?' are ready.':' is ready.')+'</p><p><a");
write(P+'fulfillment.mjs',fulfillment);
const fn='netlify/functions/phonics-live.mjs';let adapter=read(fn);
const count=/DIRECT_PACKS\.length===([0-9]+)/g;const hits=[...adapter.matchAll(count)];
assert.equal(hits.length,1);assert.equal(Number(hits[0][1]),existing);
adapter=adapter.replace(count,'DIRECT_PACKS.length==='+String(existing+8));write(fn,adapter);
// Do not silently reconfigure a scheduled checker if the prior release had it scoped to First Sounds.
const ops='netlify/functions/first-sounds-operations.mjs';
if(existsSync(resolve(root,ops))){
 const oldOps=read(ops), enabled='DIRECT_PACKS.length==='+existing;
 if(oldOps.includes(enabled))write(ops,check(oldOps,enabled,'DIRECT_PACKS.length==='+String(existing+8)));
}
console.log('MUSIC_BOOKS_CHECKOUT_PATCH '+existing+' existing + eight books and bundle offers');
