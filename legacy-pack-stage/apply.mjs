import assert from 'node:assert/strict';
import fs from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
export const hash=x=>createHash('sha256').update(x).digest('hex');
export function replacements(all, editions, guides) {
 const changes={};
 for(const p of all) {
  const hit=/^(.*)-ages-([456]-[567])$/.exec(p.slug), base=hit?.[1]??p.slug;
  if(!editions[base])continue;
  const ages=hit?[hit[2]]:p.bundle?['4-5','5-6','6-7']:['5-6'];
  const files=ages.map(a=>editions[base][a]?.file);
  assert.ok(files.every(f=>f&&f.kind==='pdf'&&f.size<19_500_000),p.slug);
  if(p.bundle&&!hit&&guides[base])files.push(...guides[base]);
  if(files.length===p.files.length&&files.every((f,i)=>f.sha===p.files[i].sha))continue;
  const changed={files,size:files.reduce((n,f)=>n+f.size,0),sha:hash(JSON.stringify(files)),legacy:[],version:p.slug+'-2026-12-21-single-pdf-v1',singlePdfPerAge:true,previousDelivery:{sha:p.sha,size:p.size,version:p.version,files:p.files,legacy:p.legacy??[]}};
  changes[p.slug]=changed;
 }
 return changes;
}
export function apply(root, changes) {
 const lib=join(root,'lib/phonics-live');
 function edit(file,replacements) {
  const path=join(lib,file);
  let s=fs.readFileSync(path,'utf8');
  for(const [a,b] of replacements){assert.equal(s.split(a).length,2,file+': '+a.slice(0,80));s=s.replace(a,b);}
  fs.writeFileSync(path,s);
 }
 edit('pack-catalog.mjs',[
  ['export const DIRECT_PACKS=','import {DELIVERY_UPDATES} from "./single-pdf-catalog.mjs";\nconst ORIGINAL_PACKS='],
  ['export const findPack=', 'export const DIRECT_PACKS=Object.freeze(ORIGINAL_PACKS.map(p=>Object.hasOwn(DELIVERY_UPDATES,p.slug)?Object.freeze({...p,...DELIVERY_UPDATES[p.slug]}):p));\nexport const findPack=']
 ]);
 fs.writeFileSync(join(lib,'single-pdf-catalog.mjs'),'export const DELIVERY_UPDATES=Object.freeze('+JSON.stringify(changes,null,2)+');\n');
 edit('seller-policy.mjs',[
  ['export const validPackHash=', 'export function deliveryPackForOrder(pack, metadata){\n const p=pack.previousDelivery;\n if(!p||metadata?.terms_version!==p.version)return pack;\n if(metadata.asset_sha256!==p.sha&&!p.legacy.includes(metadata.asset_sha256))return pack;\n return {...pack,...p,previousDelivery:undefined,singlePdfPerAge:false};\n}\nexport const validPackHash='],
  ["export const packFormat=pack=>pack.phonicsBundle?", "export const packFormat=pack=>pack.singlePdfPerAge?(pack.bundle?'Three A4 PDFs, one per age (4–5, 5–6 and 6–7)'+(pack.files.length>3?' + Start Here guide':''):'One complete 41-page A4 PDF'):pack.phonicsBundle?"],
  ["pack.phonicsBundle?'':' (printable activities in PDF/ZIP format)'", "pack.phonicsBundle||pack.singlePdfPerAge?'':' (printable activities in PDF/ZIP format)'"],
  ["pack.files&&!pack.phonicsBundle?' Extract any ZIP", "pack.files&&!pack.phonicsBundle&&!pack.singlePdfPerAge?' Extract any ZIP"]
 ]);
 edit('fulfillment.mjs', [
  ['FIRST_PRODUCT,validPackHash,','FIRST_PRODUCT,deliveryPackForOrder,validPackHash,'],
  ['const m=s?.metadata;\n const l=', 'const m=s?.metadata;\n pack=deliveryPackForOrder(pack,m);\n const l=']
 ]);
 edit('phonics-live.mjs', [
  ['FIRST_PRODUCT,packRoute,','FIRST_PRODUCT,deliveryPackForOrder,packRoute,'],
  ["const parts=packFiles(pack,sha);","const deliveryPack=deliveryPackForOrder(pack,s.metadata);\n   const parts=packFiles(deliveryPack,sha);"],
  ["if(!validPackHash(pack,sha))return fail(403);\n   const deliveryPack=deliveryPackForOrder(pack,s.metadata);", "const deliveryPack=deliveryPackForOrder(pack,s.metadata);\n   if(!validPackHash(deliveryPack,sha))return fail(403);"],
  ['parts[packFileIndex(pack,parts,url.searchParams)]','parts[packFileIndex(deliveryPack,parts,url.searchParams)]'],
  ["pack.phonicsBundle?'<p>Save all four PDFs using the links below.</p>':'<p>Save every file", "pack.phonicsBundle?'<p>Save all four PDFs using the links below.</p>':deliveryPack.singlePdfPerAge?'':'<p>Save every file"]
 ]);
}
