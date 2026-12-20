#!/usr/bin/env node
// Apply after restoring the current public deployment. Accepts the unpacked
// preview assets folder, not a folder of the full paid PDFs.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const [publicDir, stagingDir] = process.argv.slice(2);
assert.ok(publicDir && stagingDir, 'Usage: node apply-activity-previews.mjs PUBLIC_DIR PREVIEW_ASSETS_DIR');
const manifest = JSON.parse(fs.readFileSync(path.join(stagingDir, 'gallery-manifest.json'), 'utf8'));
const css = '<style id="hb-preview-style">.hb-preview{margin:1.6rem 0}.hb-preview h2{margin-bottom:.25rem}.hb-preview-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.7rem;margin:.65rem 0 1rem}.hb-preview figure{margin:0;min-width:0;border:1px solid #dac6a4;padding:.4rem;background:#fffaf1;border-radius:8px}.hb-preview figure img{width:100%;height:auto;aspect-ratio:4/5;object-fit:contain;background:#f4ecdd;display:block}.hb-preview figure a{display:block}.hb-preview figcaption{color:#274b3c;font-weight:700;text-align:left;padding:.35rem .15rem}.hb-preview a:focus-visible,.hb-preview summary:focus-visible{outline:3px solid #926230;outline-offset:2px}.hb-preview summary{cursor:pointer;padding:.65rem 0;color:#174f42;font-weight:700}@media(max-width:550px){.hb-preview-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.hb-preview figcaption{font-size:.92rem}}</style>';
const galleryRE=/<section class="hb-preview"[\s\S]*?<\/section>/;
const legacyDino=/<section aria-labelledby="inside">[\s\S]*?<\/section>/;
const legacyOther=/<h2 style="margin-top:24px">Look inside<\/h2><div class="product">[\s\S]*?<\/div>/;
const checkoutURLs=s=>[...s.matchAll(/href="([^"]*action=review[^"]+)"/g)].map(m=>m[1]);
const esc=s=>s.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const actions = [];
for (const [slug, entries] of Object.entries(manifest)) {
  assert.match(slug,/^[a-z0-9-]+$/);
  const dir=path.join(publicDir,'shop','activity',slug);
  const file=path.join(dir,'index.html');
  const before=fs.readFileSync(file,'utf8');
  assert.equal(entries.length,16);
  assert.equal(new Set(entries.map(e=>e.key)).size,entries.length);
  const assets=[];
  const figures=entries.map(e=>{
    assert.match(e.key,/^[a-z0-9-]+$/);
    assert.ok(Number.isInteger(e.width)&&Number.isInteger(e.height));
    const data=fs.readFileSync(path.join(stagingDir,'assets',slug,'samples',e.key+'.webp'));
    assert.equal(createHash('sha256').update(data).digest('hex'),e.sha256);
    const rel='/shop/activity/'+slug+'/samples/'+e.key+'.webp';
    assets.push({key:e.key,data});
    return '<figure><a href="'+rel+'" aria-label="Open '+esc(e.label)+' sample"><img src="'+rel+'" width="'+e.width+'" height="'+e.height+'" loading="lazy" alt="'+esc(e.label)+' worksheet sample"></a><figcaption>'+esc(e.label)+'</figcaption></figure>';
  });
  const grid=a=>'<div class="hb-preview-grid">'+a.join('')+'</div>';
  const gallery='<section class="hb-preview" aria-labelledby="inside"><h2 id="inside">Look inside</h2><p>Sample pages from the ages 5–6 edition. Tap any image to enlarge it.</p>'+grid(figures.slice(0,6))+'<details><summary>See 10 more activity types</summary>'+grid(figures.slice(6))+'</details></section>';
  const locator=before.includes('class="hb-preview"')?galleryRE:slug==='dinosaur-dig'?legacyDino:legacyOther;
  assert.ok(locator.test(before),'Gallery anchor not found at '+slug);
  let after=before.replace(locator,gallery);
  if(!after.includes('id="hb-preview-style"')) after=after.replace('</head>',css+'</head>');
  assert.deepEqual(checkoutURLs(after),checkoutURLs(before));
  assert.ok(checkoutURLs(after).length>0);
  assert.equal((after.match(/<h2 id="inside">/g)??[]).length,1);
  actions.push({file,dir,after,assets});
}
for (const {file,dir,after,assets} of actions) {
  fs.mkdirSync(path.join(dir,'samples'),{recursive:true});
  for (const a of assets) fs.writeFileSync(path.join(dir,'samples',a.key+'.webp'),a.data);
  fs.writeFileSync(file,after,'utf8');
}
console.log('Checked and placed 16 real activity previews on each of '+actions.length+' product pages; checkout links unchanged.');
