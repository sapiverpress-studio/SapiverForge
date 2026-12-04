import {inspectCompleteBook,zipEntry,hex} from './zip.mjs';
import {guideHtml,chooseSamples,containRect,SAMPLE_SIZE} from './guide.mjs';
const $=id=>document.getElementById(id),labels={math:'Maths',music:'Music notation',bsl:'British Sign Language',spell:'Spelling',hand:'Handwriting',maze:'Mazes',color:'Colouring'};
let book=null,approvedAsin='',busy=false;
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const show=(id,v)=>$(id).hidden=!v;
const notice=(id,text)=>$(id).textContent=text;
function dl(blob,name){const a=el('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);}
function asin(value){const s=value.trim();if(/^[A-Z0-9]{10}$/.test(s))return s;try{const u=new URL(s);if(u.protocol==='https:'&&['amazon.co.uk','www.amazon.co.uk'].includes(u.hostname)&&!u.username&&!u.password&&!u.port){const m=u.pathname.match(/(?:^|\/)(?:dp|gp\/product)\/([A-Z0-9]{10})(?:\/|$)/);if(m&&(!u.searchParams.has('tag')||u.searchParams.get('tag')==='sapiverpres03-21'))return m[1];}}catch{}return null;}
function shortLink(value){try{const u=new URL(value.trim());if(u.protocol==='https:'&&['link.amazon','amzn.to'].includes(u.hostname)&&!u.username&&!u.password&&!u.port&&/^\/[A-Za-z0-9_-]{1,80}\/?$/.test(u.pathname)&&!u.search&&!u.hash)return u.href;}catch{}return null;}
function validProduct(value){return !!(asin(value)||shortLink(value));}
function reset(){book=null;approvedAsin='';for(const id of ['details','aplus','publish','pinLink'])show(id,false);$('confirmed').checked=false;notice('guideStatus','');notice('launchResult','');}
async function square(blob){
 const img=await createImageBitmap(blob);
 try{
  const c=el('canvas');c.width=c.height=SAMPLE_SIZE;const cx=c.getContext('2d'),rect=containRect(img.width,img.height);
  cx.fillStyle='#fff';cx.fillRect(0,0,SAMPLE_SIZE,SAMPLE_SIZE);cx.imageSmoothingEnabled=true;cx.imageSmoothingQuality='high';
  cx.drawImage(img,rect.x,rect.y,rect.w,rect.h);
  const result=await new Promise(res=>c.toBlob(res,'image/jpeg',.94));if(!result||result.size>=2_000_000)throw Error('A+ image exceeds safe file size');return result;
 }finally{img.close();}
}
async function prepare(){
 reset();$('inspect').disabled=true;
 try{
  const f=$('zip').files[0];if(!f||f.size>100_000_000)throw Error('Select the original complete ZIP, at most 100 MB.');
  notice('inspection','Reading the book identity and checking its live companion…');
  const bytes=new Uint8Array(await f.arrayBuffer()),data=await inspectCompleteBook(bytes),root='/activity-books/'+data.bookId+'/';
  const receiptResponse=await fetch(root+'publication.json',{cache:'no-store'});if(!receiptResponse.ok)throw Error('Companion website is not verified. Publish it before launching.');
  const receipt=await receiptResponse.json();
  if(receipt.status!=='published'||receipt.bookId!==data.bookId||receipt.manifestHash!==data.manifestHash||receipt.interiorHash!==data.interiorHash)throw Error('This ZIP does not match the live book.');
  const h=await fetch(root+'house/book.json',{cache:'no-store'});if(!h.ok||(await h.json()).bookId!==data.bookId)throw Error('Activity House is unavailable.');
  const plan=data.plan;book={...data,bytes,receipt};
  $('cover').src=root+'pages/00.jpg';$('cover').alt=plan.title+' front cover';
  const unique=['math','music','bsl','spell','hand','maze','color'].filter(k=>plan.pages.some(p=>p.area===k)),subjects=unique.map(k=>labels[k]).join(', ');
  notice('identity',plan.title+' · Ages '+plan.age+' · 40 interior pages · '+data.bookId);
  notice('pinTitle',(plan.title+' | Ages '+plan.age.replace('–','-')).slice(0,100));
  notice('pinDescription',('Ad — '+plan.title+' is a paperback activity book for ages '+plan.age.replace('–','-')+'. Explore '+unique.map(k=>({math:'maths',music:'music',bsl:'British Sign Language',spell:'spelling',hand:'handwriting',maze:'mazes',color:'colouring'})[k]).join(', ')+' and the matching interactive learning activities. Visit our book library for the paperback and online companion. The library contains an Amazon affiliate link.').slice(0,490));
  $('libraryLink').href='/activity-books/?book='+data.bookId;
  show('details',true);
  show('publish',true);notice('inspection','Exact ZIP and live companion verified. Add your Amazon link to launch the book.');
 }catch(e){notice('inspection',String(e.message||e));reset();}finally{$('inspect').disabled=false;}
}
$('inspect').addEventListener('click',prepare);$('zip').addEventListener('change',()=>{reset();notice('inspection','');});
$('product').addEventListener('input',()=>{const a=asin($('product').value),short=shortLink($('product').value);show('amazonCheck',!!(a||short));if(a||short)$('amazonCheck').href=a?'https://www.amazon.co.uk/dp/'+a:short;$('confirmed').checked=false;});
$('downloadGuide').addEventListener('click',async()=>{
 if(!book||!approvedAsin)return;
 const current=book,edition=approvedAsin;busy=true;$('zip').disabled=true;$('inspect').disabled=true;$('downloadGuide').disabled=true;
 try{
  notice('guideStatus','Creating your offline HTML guide…');
  const images=[];
  for(const p of chooseSamples(current.plan)){
   const name='pages/'+String(p.page).padStart(2,'0')+'.jpg',raw=await zipEntry(current.bytes,current.dir,'Interactive/'+name);
   if(await hex(raw)!==current.receipt.pages?.[name])throw Error('Sample image differs from approved edition: '+name);
   const image=await square(new Blob([raw],{type:'image/jpeg'}));
   const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Cannot read sample'));reader.readAsDataURL(image);});
   images.push({page:p.page,area:p.area,dataUrl});
  }
  const html=guideHtml({plan:current.plan,bookId:current.bookId,asin:edition,images});
  dl(new Blob([html],{type:'text/html;charset=utf-8'}),'Aplus-'+current.bookId+'.html');
  notice('guideStatus','HTML guide created. Open it in your browser. Images and copy fields work offline.');
 }catch(e){notice('guideStatus',e.message+' — your approved library link and Pin queue are unchanged.');}finally{busy=false;$('zip').disabled=false;$('inspect').disabled=false;$('downloadGuide').disabled=false;}
});
$('launch').addEventListener('click',async()=>{if(!book||!validProduct($('product').value)||!$('confirmed').checked||!$('password').value){notice('launchResult','Check the live Amazon UK product, confirm approval and enter your publisher password.');return;}$('launch').disabled=true;$('zip').disabled=true;$('inspect').disabled=true;$('product').disabled=true;try{const response=await fetch('/api/book-launch',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+$('password').value},body:JSON.stringify({bookId:book.bookId,title:book.plan.title,manifestHash:book.manifestHash,interiorHash:book.interiorHash,product:$('product').value,confirmed:true})});const r=await response.json();if(!response.ok)throw Error(r.error||'Launch not approved');approvedAsin=asin(r.amazon||'');if(!approvedAsin)throw Error('Library registered but canonical paperback ASIN missing; check status before retrying.');show('aplus',true);$('password').value='';notice('launchResult',r.pinTrigger?.status==='requested'?'Amazon link registered. Pinterest workflow requested immediately. Use Check Pin status to confirm publication.':'Amazon link registered. Immediate Pin trigger not confirmed; your approved Pin remains queued for the scheduled backup.');}catch(e){notice('launchResult',String(e.message||e));}finally{$('launch').disabled=false;$('zip').disabled=false;$('inspect').disabled=false;$('product').disabled=false;}});
$('status').addEventListener('click',async()=>{if(!book)return;try{const r=await fetch('/api/book-launch?book_id='+book.bookId,{cache:'no-store'}),v=await r.json();if(!r.ok)throw Error(v.error);if(['posted','queued'].includes(v.phase)&&asin(v.amazon||'')){approvedAsin=asin(v.amazon);show('aplus',true);}show('pinLink',v.phase==='posted');if(v.phase==='posted')$('pinLink').href=v.pinUrl;notice('launchResult',v.phase==='posted'?'Pinterest Pin confirmed posted.':v.phase==='queued'?'Pin approved and queued; not yet confirmed posted.':'No approved launch found.');}catch(e){notice('launchResult',String(e.message||e));}});
