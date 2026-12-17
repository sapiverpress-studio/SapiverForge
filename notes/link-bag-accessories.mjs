import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
const [bagPage,accessoriesPage]=process.argv.slice(2);
assert.ok(bagPage&&accessoriesPage,'Provide the two staged storefront HTML paths');
let bag=readFileSync(bagPage,'utf8');
let accessories=readFileSync(accessoriesPage,'utf8');
const unique=(s,a,b)=>{assert.equal(s.split(a).length,2);return s.replace(a,b)};
assert.ok(!bag.includes('#colouring-pens')&&!accessories.includes('id="colouring-pens"'));
bag=unique(bag,'<dt>In the parcel</dt><dd>One bag. Colouring pens not included.</dd></dl>',
 '<dt>In the parcel</dt><dd>One bag. Colouring pens not included.</dd></dl><p><a href="/shop/for-grown-ups/#colouring-pens">See pens and colouring accessories</a></p>');
accessories=unique(accessories,'<li class="pick pen">','<li class="pick pen" id="colouring-pens">');
accessories=accessories.replaceAll('Crayola SuperTips washable felt tips','Crayola SuperTips felt tips');
accessories=unique(accessories,'<h2>Crayola SuperTips felt tips</h2>','<h2>Crayola SuperTips felt tips</h2><p><strong>Ad · Amazon affiliate links.</strong> These picks are for paper colouring. For fabric, check the pen label and the bag’s care instructions.</p>');
writeFileSync(bagPage,bag);
writeFileSync(accessoriesPage,accessories);
