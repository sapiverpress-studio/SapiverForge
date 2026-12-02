import {inspectCompleteBook,zipEntry,hex} from './zip.mjs';
const $=id=>document.getElementById(id),labels={math:'Maths',music:'Music notation',bsl:'British Sign Language',spell:'Spelling',hand:'Handwriting',maze:'Mazes',color:'Colouring'};
let book=null,guide='',approved=false;
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const show=(id,v)=>$(id).hidden=!v;
const notice=(id,text)=>$(id).textContent=text;
function dl(blob,name){const a=el('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);}
function asin(value){const s=value.trim();if(/^[A-Z0-9]{10}$/.test(s))return s;try{const u=new URL(s);if(u.protocol==='https:'&&['amazon.co.uk','www.amazon.co.uk'].includes(u.hostname)&&!u.username&&!u.password&&!u.port){const m=u.pathname.match(/(?:^|\/)(?:dp|gp\/product)\/([A-Z0-9]{10})(?:\/|$)/);if(m&&(!u.searchParams.has('tag')||u.searchParams.get('tag')==='sapiverpres03-21'))return m[1];}}catch{}return null;}
function reset(){book=null;guide='';approved=false;for(const id of ['details','aplus','publish','pinLink'])show(id,false);$('confirmed').checked=false;$('assets').replaceChildren();$('instructions').replaceChildren();notice('launchResult','');}
function copyField(parent,label,value){const wrap=el('div'),p=el('pre',value),b=el('button','Copy '+label);b.type='button';b.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(value);b.textContent='Copied';}catch{const range=document.createRange();range.selectNodeContents(p);getSelection().removeAllRanges();getSelection().addRange(range);b.textContent='Text selected — copy it';}});wrap.append(el('h4',label),p,b);parent.append(wrap);}
function section(heading,fields){const a=el('article');a.append(el('h3',heading));guide+='\n'+heading+'\n';for(const [label,value] of fields){copyField(a,label,value);guide+=label+':\n'+value+'\n\n';}$('instructions').append(a);}
async function square(blob){const img=await createImageBitmap(blob);try{const c=el('canvas');c.width=600;c.height=600;const cx=c.getContext('2d');cx.fillStyle='#fff';cx.fillRect(0,0,600,600);const side=Math.min(img.width,img.height);const y=Math.min(Math.max(0,(img.height-side)*.30),img.height-side);cx.drawImage(img,(img.width-side)/2,y,side,side,0,0,600,600);const result=await new Promise(res=>c.toBlob(res,'image/jpeg',.92));if(!result||result.size>=2_000_000)throw Error('A+ image exceeds safe file size');return result;}finally{img.close();}}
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
  const plan=data.plan;book=data;
  $('cover').src=root+'pages/00.jpg';$('cover').alt=plan.title+' front cover';
  const unique=['math','music','bsl','spell','hand','maze','color'].filter(k=>plan.pages.some(p=>p.area===k)),subjects=unique.map(k=>labels[k]).join(', ');
  notice('identity',plan.title+' · Ages '+plan.age+' · 40 interior pages · '+data.bookId);
  notice('pinTitle',(plan.title+' | Ages '+plan.age.replace('–','-')).slice(0,100));
  notice('pinDescription',('Ad — '+plan.title+' is a paperback activity book for ages '+plan.age.replace('–','-')+'. Explore '+unique.map(k=>({math:'maths',music:'music',bsl:'British Sign Language',spell:'spelling',hand:'handwriting',maze:'mazes',color:'colouring'})[k]).join(', ')+' and the matching interactive learning activities. Visit our book library for the paperback and online companion. The library contains an Amazon affiliate link.').slice(0,490));
  $('libraryLink').href='/activity-books/?book='+data.bookId;
  show('details',true);
  guide='AMAZON UK A+ CONTENT — '+plan.title+'\nBook ID: '+data.bookId+'\nPaperback ASIN: enter the live edition ASIN below.\n';
  section('Step 1 — Open A+ Content Manager',[['Instructions','In KDP, open Marketing. Scroll to A+ Content, select Amazon.co.uk, then Manage A+ Content. Start creating A+ content. Set language to English.'],['Content name',plan.title+' — UK paperback']]);
  section('Step 2 — Add Standard Product Description Text',[['Instructions','Click Add module and choose Standard Product Description Text. Paste the following copy into its text field.'],['Body','An illustrated activity book for ages '+plan.age+'. Across 40 interior pages, children can explore '+subjects.toLowerCase().replace('british sign language','British Sign Language')+'. The book includes activity and reference pages, with solutions at the end.']]);
  const picks=[];
  for(const k of ['math','spell','music','bsl','maze','hand','color']){const p=plan.pages.find(x=>x.area===k);if(p)picks.push(p);if(picks.length===3)break;}
  if(picks.length<3)for(const p of plan.pages)if(!picks.includes(p)){picks.push(p);if(picks.length===3)break;}
  section('Step 3 — Add Standard Three Images and Text',[['Instructions','Click Add module and choose Standard Three Images and Text. Upload the three numbered JPG samples below into the matching image slots. Copy the corresponding headline, body and image alt text. Inspect the mobile preview for legibility.']]);
  for(let i=0;i<picks.length;i++){
   const p=picks[i],name='pages/'+String(p.page).padStart(2,'0')+'.jpg',raw=await zipEntry(bytes,data.dir,'Interactive/'+name);
   if(await hex(raw)!==receipt.pages?.[name])throw Error('Preview image does not match approved edition: '+name);
   const image=await square(new Blob([raw],{type:'image/jpeg'})),filename='Aplus-'+(i+1)+'-page-'+p.page+'.jpg',box=el('article'),img=el('img');img.src=URL.createObjectURL(image);img.alt='Sample detail from page '+p.page;const button=el('button','Download image '+(i+1));button.addEventListener('click',()=>dl(image,filename));box.append(el('h3','Image '+(i+1)),img,el('p',filename+' • 600 × 600 px'),button);$('assets').append(box);
   section('Image '+(i+1)+' — '+filename,[['Headline',labels[p.area]],['Body','A sample from the '+labels[p.area].toLowerCase().replace('british sign language','British Sign Language')+' activities.'],['Alt text','Illustrated detail from the '+labels[p.area].toLowerCase().replace('british sign language','British Sign Language')+' activity on page '+p.page+'.']]);
  }
  section('Step 4 — Apply the ASIN and submit',[['Instructions','Click Next: Apply ASINs. Search for the exact live paperback ASIN, select the correct book, then Apply ASINs. Click Next: Review and Submit. Check desktop and mobile previews. Confirm the samples contain no QR codes, web links, promotional claims, pricing, customer reviews, time-sensitive or holiday promotional wording, watermarks or unreadable text. Submit for approval. Amazon reviews the content; a green launch status does not mean A+ is approved.']]);
  show('aplus',true);show('publish',true);notice('inspection','Exact ZIP and live companion verified. Preview materials are ready; no files have been uploaded.');
 }catch(e){notice('inspection',String(e.message||e));reset();}finally{$('inspect').disabled=false;}
}
$('inspect').addEventListener('click',prepare);$('zip').addEventListener('change',()=>{reset();notice('inspection','');});
$('product').addEventListener('input',()=>{const a=asin($('product').value);show('amazonCheck',!!a);if(a)$('amazonCheck').href='https://www.amazon.co.uk/dp/'+a;$('confirmed').checked=false;});
$('downloadGuide').addEventListener('click',()=>{const a=asin($('product').value);dl(new Blob([guide.replace('enter the live edition ASIN below.',a||'enter the live paperback ASIN')],{type:'text/plain;charset=utf-8'}),'Aplus-'+book.bookId+'.txt');});
$('launch').addEventListener('click',async()=>{if(!book||!asin($('product').value)||!$('confirmed').checked||!$('password').value){notice('launchResult','Check the live Amazon UK product, confirm approval and enter your publisher password.');return;}$('launch').disabled=true;try{const response=await fetch('/api/book-launch',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+$('password').value},body:JSON.stringify({bookId:book.bookId,title:book.plan.title,manifestHash:book.manifestHash,interiorHash:book.interiorHash,product:$('product').value,confirmed:true})});const r=await response.json();if(!response.ok)throw Error(r.error||'Launch not approved');approved=true;$('password').value='';notice('launchResult','Amazon link registered on your library page. Pin queued for the automatic Pinterest worker. Not yet confirmed posted.');}catch(e){notice('launchResult',String(e.message||e));}finally{$('launch').disabled=false;}});
$('status').addEventListener('click',async()=>{if(!book)return;try{const r=await fetch('/api/book-launch?book_id='+book.bookId,{cache:'no-store'}),v=await r.json();if(!r.ok)throw Error(v.error);show('pinLink',v.phase==='posted');if(v.phase==='posted')$('pinLink').href=v.pinUrl;notice('launchResult',v.phase==='posted'?'Pinterest Pin confirmed posted.':v.phase==='queued'?'Pin approved and queued; not yet confirmed posted.':'No approved launch found.');}catch(e){notice('launchResult',String(e.message||e));}});
