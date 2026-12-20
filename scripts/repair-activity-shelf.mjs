#!/usr/bin/env node
// Run after reconciling the published public tree and before the next deploy.
// Usage: node scripts/repair-activity-shelf.mjs path/to/public/shop/activity-packs/index.html
import fs from 'node:fs';
import assert from 'node:assert/strict';

const file = process.argv[2] ?? 'public/shop/activity-packs/index.html';
const before = fs.readFileSync(file, 'utf8');
const product = /href="(\/shop\/activity\/[^"]+)"/g;
const card = '<li class="stock-card">';
const paths = text => [...text.matchAll(product)].map(m => m[1]);
const originalPaths = paths(before);
assert.ok(originalPaths.length > 10, 'Activity shelf missing from deployment input');
assert.equal(new Set(originalPaths).size, originalPaths.length, 'Duplicate Activity Pack links');

let after = before.replace(/<\/a>\s*(?=<a href="\/shop\/activity\/)/g, '</a></li>'+card);
for (const section of after.matchAll(/<ul class="stock-grid[^"]*">([\s\S]*?)<\/ul>/g)) {
  const sectionPaths = paths(section[1]);
  if (!sectionPaths.length) continue;
  const boxes = [...section[1].matchAll(/<li class="stock-card">([\s\S]*?)<\/li>/g)];
  assert.equal(boxes.length, sectionPaths.length, 'Each Activity Pack needs its own card');
  for (const [, body] of boxes) assert.equal(paths(body).length, 1, 'Each card needs one product link');
}
assert.deepEqual(paths(after), originalPaths, 'Do not reorder or drop any existing activity title');
assert.equal((after.match(/<\/a>\s*(?=<a href="\/shop\/activity\/)/g) ?? []).length, 0);
if (after !== before) fs.writeFileSync(file, after, 'utf8');
console.log('Activity shelf OK: ' + originalPaths.length + ' single-link product cards.');
