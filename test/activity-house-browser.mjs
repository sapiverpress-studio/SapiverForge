import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {createActivityHouseHandler,installHouseManifest} from '../lib/activity-house/route.mjs';
const {chromium}=await import(pathToFileURL(process.env.HOUSE_PLAYWRIGHT_ENTRY).href);
const sha=b=>createHash('sha256').update(b).digest('hex');
const pages=Array.from({length:35},(_,i)=>({page:i+1,title:'Trace '+(i+1),area:'hand',variant:'trace',words:['snow','parade']}));
pages[0]={page:1,area:'math',title:'Counting',variant:'count',questions:[{text:'2 + 3',answer:5}]};
pages[1]={page:2,area:'spell',title:'Spelling',variant:'initial',words:['snow','parade']};
pages[2]={page:3,area:'bsl',title:'BSL Alphabet',variant:'alphabet'};
pages[3]={page:4,area:'color',title:'Colouring',variant:'colour'};
pages[4]={page:5,area:'music',title:'Music',variant:'reference'};
const raw=Buffer.from(JSON.stringify({title:'Test activity book',age:'5-6',pages,endMatter:[36,37,38,39,40]}));
const manifestHash=sha(raw),interiorHash=sha('interior'),bookId='hb-'+sha('sapiver-book-v1\n'+manifestHash+'\n'+interiorHash).slice(0,32);
const base='/activity-books/'+bookId+'/',prefix='books/'+bookId+'/',legacy=Buffer.from('Legacy page');
const receipt={bookId,url:'https://suite.sapiverpress.co.uk'+base,manifestHash,interiorHash,interactiveHash:sha(legacy),scriptHash:Buffer.from(sha('script'),'hex').toString('base64'),status:'published',publicApprovedAt:'2026-12-01T09:00:00Z',pages:{}};
const storage=new Map([[prefix+'receipt',receipt],[prefix+'index.html',legacy]]);
const store={get:async k=>storage.get(k)??null,set:async(k,v,o)=>{if(!o?.onlyIfNew||!storage.has(k))storage.set(k,v)}};
await installHouseManifest(store,raw,receipt);
const handler=createActivityHouseHandler(store);
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2uoAAAAASUVORK5CYII=','base64');
const server=createServer(async(req,res)=>{if(/^\/activity-books\/hb-[a-f0-9]{32}\/pages\/\d{2}\.jpg$/.test(req.url)){res.writeHead(200,{'content-type':'image/png'});return res.end(png)}try{const r=await handler(new Request('http://127.0.0.1:'+server.address().port+req.url,{method:req.method}));res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()))}catch{res.writeHead(500);res.end()}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,acceptDownloads:true});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'&&/Content Security Policy|integrity/.test(m.text()))errors.push(m.text())});
 await p.goto('http://127.0.0.1:'+server.address().port+base+'house/');
 await p.getByRole('heading',{name:'Test activity book',exact:true}).waitFor();
 assert.equal(await p.getByRole('link',{name:'Explore our Etsy shop ↗'}).getAttribute('href'),'https://sapiverprints.etsy.com');
 await p.getByRole('link',{name:'Learning tools',exact:true}).click();
 await p.getByRole('heading',{name:'Learning tools',exact:true}).waitFor();
 assert.equal(await p.getByRole('button',{name:'Open tool',exact:true}).count(),7);
 async function open(name){await p.locator('article').filter({has:p.getByRole('heading',{name,exact:true})}).getByRole('button',{name:'Open tool'}).click();await p.locator('main h1').filter({hasText:name}).waitFor();await p.locator('.permanent-tool').waitFor();}
 async function back(){await p.getByRole('button',{name:'← All learning tools'}).click();await p.getByRole('heading',{name:'Learning tools',exact:true}).waitFor()}
 await open('Calculator & number lab');for(const k of ['7','×','6','='])await p.getByRole('button',{name:k,exact:true}).click();assert.equal(await p.locator('.calc-display').textContent(),'42');await back();
 await open('Word Detective');await p.getByLabel('Word length').selectOption('easy');await p.getByRole('button',{name:'First-letter clue'}).click();assert.match(await p.locator('.word-mask').textContent(),/^S/);for(const k of ['N','O','W'])await p.getByRole('button',{name:k,exact:true}).click();assert.match(await p.locator('.feedback').textContent(),/found the word/);await back();
 await open('Art Easel');const canvas=p.locator('canvas');await canvas.waitFor();await canvas.scrollIntoViewIfNeeded();const first=await canvas.evaluate(c=>c.getContext('2d').getImageData(420,300,1,1).data.join());const box=await canvas.boundingBox();await p.mouse.move(box.x+box.width*.5,box.y+box.height*.5);await p.mouse.down();await p.mouse.move(box.x+box.width*.6,box.y+box.height*.6);await p.mouse.up();assert.notEqual(await canvas.evaluate(c=>c.getContext('2d').getImageData(420,300,1,1).data.join()),first);await p.getByRole('button',{name:'Undo'}).click();assert.equal(await canvas.evaluate(c=>c.getContext('2d').getImageData(420,300,1,1).data.join()),first);const download=p.waitForEvent('download');await p.getByRole('button',{name:'Save PNG'}).click();assert.equal((await download).suggestedFilename(),'hen-bea-artwork.png');await back();
 await open('Writing Board');await p.getByLabel('Trace a letter or word').fill('cat');await p.getByRole('button',{name:'Show tracing guide'}).click();assert.equal(await p.locator('canvas').count(),1);await back();
 await open('Fingerspelling Explorer');await p.getByRole('button',{name:'B',exact:true}).click();assert.match(await p.locator('.word-mask').first().textContent(),/Find B/);await back();
 await open('Maze Challenge');await p.locator('.house-cell').first().waitFor();assert.equal(await p.locator('.house-cell').count(),25);await p.getByRole('button',{name:'Show next step'}).click();assert.equal(await p.locator('.hint-cell').count(),1);await p.locator('.hint-cell').click();await p.getByLabel('Maze size').selectOption('10');assert.equal(await p.locator('.house-cell').count(),100);await back();
 await open('Music Studio');await p.locator('.music-maker-grid select').first().waitFor();assert.equal(await p.locator('.music-maker-grid select').count(),8);await p.getByRole('button',{name:'▶ Play melody'}).click();await p.getByRole('button',{name:'Stop',exact:true}).click();await p.getByRole('link',{name:'Open the full Music House piano'}).click();await p.locator('#interactiveKeyboard .piano-key, #interactiveKeyboard button').first().waitFor();assert.equal(errors.length,0,errors.join('\n'));console.log('Seven mobile tools, canvas download, original piano, no script errors');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
