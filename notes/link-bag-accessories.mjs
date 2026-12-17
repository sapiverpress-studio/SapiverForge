import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
const [bagPage,accessoriesPage]=process.argv.slice(2);
assert.ok(bagPage&&accessoriesPage,'Provide the two staged storefront HTML paths');
let bag=readFileSync(bagPage,'utf8');
let accessories=readFileSync(accessoriesPage,'utf8');
const unique=(s,a,b)=>{assert.equal(s.split(a).length,2);return s.replace(a,b)};
assert.ok(!bag.includes('#colouring-pens')&&!accessories.includes('id="colouring-pens"'));
bag=unique(bag,'<dt>In the parcel</dt><dd>One bag. Colouring pens not included.</dd></dl>',
 '<dt>In the parcel</dt><dd>One bag. Colouring pens not included.</dd></dl><p><a href="/shop/for-grown-ups/#colouring-pens">Explore the Colouring Corner</a></p>');
accessories=unique(accessories,'<li class="pick pen">','<li class="pick pen" id="colouring-pens">');
accessories=accessories.replaceAll('Crayola SuperTips washable felt tips','Crayola SuperTips felt tips');
accessories=unique(accessories,'<h2>Crayola SuperTips felt tips</h2>','<h2>Crayola SuperTips felt tips</h2><p><strong>Ad · Amazon affiliate links.</strong> These picks are for paper colouring. For fabric, check the pen label and the bag’s care instructions.</p>');
accessories=unique(accessories,'<title>You might like these | Hen &amp; Bea</title>','<title>Colouring Corner | Hen &amp; Bea</title>');
accessories=unique(accessories,'<h1>You might like these</h1><p>Colouring supplies and screen-free activities for the kitchen table, a rainy afternoon, or a quiet half hour together.</p>','<h1>Colouring Corner</h1><p>Pens, crayons and colouring books for the kitchen table, a rainy afternoon or a quiet half hour together.</p>');
accessories=unique(accessories,'<h2 id="other-picks">Screen-free picks</h2>','<h2 id="other-picks">Pens, crayons &amp; colouring books</h2>');
const home=process.argv[4];
if(home){
 let front=readFileSync(home,'utf8');
 front=unique(front,'For grown-ups: You might like these','For grown-ups: Colouring Corner');
 writeFileSync(home,front);
}
writeFileSync(bagPage,bag);
writeFileSync(accessoriesPage,accessories);
