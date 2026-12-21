import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const pro=resolve(process.argv[2]),work=resolve(process.argv[3]),siteID='47bda30e-4698-4cf5-bcd4-d59785e1f399';
const src=dirname(fileURLToPath(import.meta.url)), root=join(pro,'lib/phonics-live'),token=process.env.NETLIFY_AUTH_TOKEN;
assert.ok(token && process.env.GITHUB_REPOSITORY==='sapiverpress-studio/SapiverForge');
const req=createRequire(join(pro,'package.json'));
const {getStore}=await import(pathToFileURL(req.resolve('@netlify/blobs')).href);
const stock=getStore({siteID,token,consistency:'strong',name:'private-phonics-downloads'});
const audit=getStore({siteID,token,consistency:'strong',name:'shop-release-private'});
const H=x=>createHash('sha256').update(x).digest('hex');
const retry=async(fn)=>{for(let i=0;;i++){try{return await fn()}catch(e){if(i>=4||e instanceof assert.AssertionError)throw e;await new Promise(r=>setTimeout(r,700*2**i));}}};
const mapping={
 'the-lost-note':['notation-audit/lost.pdf','The Lost Note - Music Accuracy Corrected.pdf',28],
 'the-kite-that-kept-time':['notation-audit/kite.pdf','The Kite That Kept Time - Corrected.pdf',32],
 'four-ways-home':['maze-revision/backgrounds/home.pdf','Four Ways Home - Corrected.pdf',32],
 'the-chord-that-brought-them-home':['notation-audit/chord.pdf','The Chord That Brought Them Home - Corrected.pdf',36],
 'the-curtain-wont-wait':['notation-audit/curtain.pdf','The Curtain Won’t Wait - Corrected.pdf',36]
};
const current=(await import(pathToFileURL(join(root,'music-book-catalog.mjs')).href)).MUSIC_BOOKS;
const baseline=JSON.parse(fs.readFileSync(join(src,'../music-book-release/shop/verified-pdf-stock.json')));
assert.equal(current.length,8);
assert.deepEqual(current.at(-1).files,current.slice(0,7).map(o=>o.files[0]));
function local(p){return join(work,p)}
async function read(f){const x=await retry(()=>stock.get(f.key,{type:'arrayBuffer'}));assert.ok(x);const b=Buffer.from(x);assert.equal(b.length,f.size);assert.equal(H(b),f.sha);assert.equal(b.toString('latin1',0,5),'%PDF-');return b;}
for(const p of current.slice(0,7)){
 const original=baseline.find(x=>x.slug===p.slug), f=p.files[0];
 assert.ok(original&&p.musicBook===true&&p.pence===500&&f.sha===original.sha&&f.size===original.size);
 if(mapping[p.slug]){
  const file=local(mapping[p.slug][0]);fs.mkdirSync(dirname(file),{recursive:true,mode:0o700});fs.writeFileSync(file,await read(f),{mode:0o600});
 }
}
execFileSync('python',[join(src,'correct-pdfs.py')],{cwd:work,stdio:'inherit',timeout:120000});
const replacements={};
for(const [slug,[,dest,np]] of Object.entries(mapping)){
 const f=current.find(p=>p.slug===slug).files[0],b=fs.readFileSync(local('notation-audit/'+dest)),sha=H(b);
 const info=execFileSync('pdfinfo',[local('notation-audit/'+dest)],{encoding:'utf8'});
 assert.match(info,new RegExp('Pages:\\s+'+np+'\\b'));assert.match(info,/Page size:\s+621 x 630 pts/);
 assert.ok(b.length<20_000_000);assert.notEqual(sha,f.sha);
 const newF={...f,key:slug+'-'+sha+'.pdf',sha,size:b.length};
 await retry(async()=>{const has=await stock.get(newF.key,{type:'arrayBuffer'});if(!has) await stock.set(newF.key,new Uint8Array(b),{onlyIfNew:true,metadata:{sha256:sha,contentType:'application/pdf'}});});
 await read(newF);replacements[f.sha]=newF;
 console.log('MUSIC_CORRECTED_PDF_PRIVATE_READBACK '+slug+' '+np+' pages');
}
assert.equal(Object.keys(replacements).length,5);
const patched=current.map(p=>{
 const files=p.files.map(f=>replacements[f.sha]??f);
 if(files.every((f,i)=>f===p.files[i]))return p;
 return {...p,files,sha:H(JSON.stringify(files)),size:files.reduce((n,f)=>n+f.size,0),legacy:[...new Set([...(p.legacy??[]),p.sha])]};
});
assert.deepEqual(patched.at(-1).files,patched.slice(0,7).map(x=>x.files[0]));
for(let i=0;i<8;i++){
 const p=current[i],n=patched[i];
 for(const k of ['name','slug','sku','pence','priceId','productId','version','pages','bundle','musicBook']) assert.equal(n[k],p[k]);
 if(n!==p)assert.ok(n.legacy.includes(p.sha)); 
}
assert.equal(patched.filter((p,i)=>p!==current[i]).length,6);
fs.mkdirSync(local('fixture-pdf'),{recursive:true,mode:0o700});
for(const p of patched.slice(0,7))fs.writeFileSync(local('fixture-pdf/'+p.slug+'.pdf'),await read(p.files[0]),{mode:0o600});
fs.writeFileSync(join(root,'music-book-catalog.mjs'),'export const MUSIC_BOOKS=Object.freeze('+JSON.stringify(patched,null,2)+'.map(Object.freeze));\n');
fs.writeFileSync(local('before-music.json'),JSON.stringify(current),{mode:0o600});
fs.writeFileSync(local('after-music.json'),JSON.stringify(patched),{mode:0o600});
const manifest={base:'6b28da4b9ae1a7748eb41bef',replacementCount:5,offers:patched.filter((p,i)=>p!==current[i]).map(p=>[p.slug,p.sha,p.files.map(f=>f.sha)])};
await retry(()=>audit.setJSON('music-accuracy/2026-12-21/'+process.env.GITHUB_SHA+'.json',manifest));
console.log('MUSIC_REPLACEMENTS_STAGED_5_BOOKS_6_OFFERS');
