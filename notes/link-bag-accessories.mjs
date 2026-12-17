import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
const [bagPage,accessoriesPage]=process.argv.slice(2);
assert.ok(bagPage&&accessoriesPage,'Provide the two staged storefront HTML paths');
let bag=readFileSync(bagPage,'utf8');
let accessories=readFileSync(accessoriesPage,'utf8');
const unique=(s,a,b)=>{assert.equal(s.split(a).length,2);return s.replace(a,b)};
assert.ok(!bag.includes('#colouring-pens')&&!accessories.includes('id="colouring-pens"'));
bag=unique(bag,'<dt>In the parcel</dt><dd>One bag. Colouring pens not included.</dd></dl>',
 '<dt>In the parcel</dt><dd>One bag. Colouring pens not included.</dd></dl><p><a href="/shop/for-grown-ups/#colouring-pens">See pens in the Craft Box</a></p>');
accessories=unique(accessories,'<li class="pick pen">','<li class="pick pen" id="colouring-pens">');
accessories=accessories.replaceAll('Crayola SuperTips washable felt tips','Crayola SuperTips felt tips');
accessories=unique(accessories,'<h2>Crayola SuperTips felt tips</h2>','<h2>Crayola SuperTips felt tips</h2><p><strong>Ad · Amazon affiliate links.</strong> These picks are for paper colouring. For fabric, check the pen label and the bag’s care instructions.</p>');
accessories=unique(accessories,'<title>You might like these | Hen &amp; Bea</title>','<title>Hen &amp; Bea’s Craft Box</title>');
accessories=unique(accessories,'<h1>You might like these</h1><p>Colouring supplies and screen-free activities for the kitchen table, a rainy afternoon, or a quiet half hour together.</p>','<h1>Hen &amp; Bea’s Craft Box</h1><p>Pens, crayons and colouring books for the kitchen table, a rainy afternoon or a quiet half hour together.</p>');
accessories=unique(accessories,'<h2 id="other-picks">Screen-free picks</h2>','<h2 id="other-picks">Pens, crayons &amp; colouring books</h2>');
const home=process.argv[4];
if(home){
 let front=readFileSync(home,'utf8');
 front=unique(front,'For grown-ups: You might like these','For grown-ups: Craft Box');
 writeFileSync(home,front);
}
const books='<section class="own-paperbacks" aria-labelledby="craft-own-books"><div class="section-head"><h2 id="craft-own-books">Books by Hen &amp; Bea</h2><p>Our own paperback activity books, available on Amazon UK.</p></div><div class="own-covers"><a href="/shop/books/#our-paperbacks"><img src="/shop/books/winter-canal-walk.webp" alt="Cover of Hen &amp; Bea’s Winter Canal Walk" width="570" height="806" loading="lazy"><span>Winter Canal Walk</span></a><a href="/shop/books/#our-paperbacks"><img src="/shop/books/winter-music-parade.webp" alt="Cover of Hen &amp; Bea’s Winter Music Parade" width="570" height="806" loading="lazy"><span>Winter Music Parade</span></a></div><p><a href="/shop/books/#our-paperbacks">Browse our paperbacks</a></p></section>';
const styles='.own-paperbacks{background:#fffdf6;border:1px solid #d7c3a5;border-radius:18px;padding:clamp(16px,3vw,28px);margin:24px 0}.own-covers{display:grid;grid-template-columns:repeat(2,minmax(0,155px));gap:14px}.own-covers a{display:grid;gap:5px;font-weight:700}.own-covers img{width:100%;height:auto;border-radius:6px;object-fit:contain}#colouring-pens{scroll-margin-top:20px}';
accessories=unique(accessories,'</style>',styles+'</style>');
accessories=unique(accessories,'<aside class="note" aria-label="Advertising disclosure">',books+'<aside class="note" aria-label="Advertising disclosure">');
writeFileSync(bagPage,bag);
writeFileSync(accessoriesPage,accessories);
