import fs from 'node:fs';
import assert from 'node:assert/strict';
import {join} from 'node:path';

export function updatePackDescriptions(root, editions, guides) {
 const result=[];
 for (const [slug, ages] of Object.entries(editions)) {
  assert.match(slug,/^[a-z0-9-]+$/);
  const path=join(root,'shop/activity',slug,'index.html');
  let html=fs.readFileSync(path,'utf8');
  const count=Object.keys(ages).length;assert.ok(count===1||count===3);
  const sentence=count===3?'Download one complete A4 PDF per age. The all-ages bundle includes three activity PDFs'+(guides[slug]?' and the Start Here guide.':'.'):'Download one complete A4 PDF.';
  const old='Download all the files after checking out. If a file is a ZIP, extract it before opening the PDF.';
  if(html.includes(old)){
   assert.equal(html.split(old).length,2);
   html=html.replace(old,sentence);
   fs.writeFileSync(path,html);
   result.push(slug);
  } else if(!html.includes(sentence)) {
   // Earlier mobile revisions may already have no download advice. Do not change
   // layout or checkout links; add one line to the existing What you get section.
   const h=/(<h2[^>]*>What you get<\/h2>\s*<p[^>]*>)([^<]*)(<\/p>)/i;
   if(h.test(html)){
    const oldBody=html.match(h)[2];
    if(/\b(?:one|single|three)\b.{0,20}\bPDFs?\b/i.test(oldBody))continue;
    html=html.replace(h,(all,a,b,c)=>a+b.trim()+' '+sentence+c);
    fs.writeFileSync(path,html);result.push(slug);
   }
  }
 }
 return result;
}
