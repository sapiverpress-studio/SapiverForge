import {verifyHousePlan} from './book-data.mjs';
const ORIGIN='https://suite.sapiverpress.co.uk',ROOT='/activity-books/',BOOK=/^hb-[a-f0-9]{32}$/,HASH=/^[a-f0-9]{64}$/;
const GET={type:'json',consistency:'strong'},BIN={type:'arrayBuffer',consistency:'strong'};
const subjects={math:'Maths',spell:'Spelling',music:'Music',bsl:'British Sign Language',hand:'Handwriting',maze:'Mazes',color:'Colouring'};
const order=['math','music','bsl','spell','hand','maze','color'];
// Register an exact, owner-confirmed live UK paperback ASIN per edition here.
// No guessed ASINs, automatic affiliate tagging or Amazon catalogue scraping.
export const paperbacks=Object.freeze({
 'hb-ea561103a16d3258a942360548866675':{title:'Winter Canal Walk',format:'paperback',status:'in_review'},
 'hb-15ed22b4be729d22510939e09f96d719':{title:'Winter Music Parade',format:'paperback',status:'in_review'}
});
const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const validHash=x=>typeof x==='string'&&HASH.test(x);
const normalTitle=t=>String(t??'').normalize('NFKC').replace(/^Hen\s*(?:&|and)\s*Bea[’']?s\s*/i,'').trim().toLowerCase();
function amazonLink(book,mapping){
 const entry=Object.hasOwn(mapping,book.bookId)?mapping[book.bookId]:null;
 if(entry?.format!=='paperback'||normalTitle(entry.title)!==normalTitle(book.title))return null;
 if(entry.status==='in_review')return {url:null,label:'Paperback coming soon',confirmed:false};
 if(entry.status==='live'&&/^[A-Z0-9]{10}$/.test(entry.asin)&&typeof entry.verifiedAt==='string'&&Number.isFinite(Date.parse(entry.verifiedAt)))
  return {url:'https://www.amazon.co.uk/dp/'+entry.asin,label:'View paperback on Amazon UK',confirmed:true};
 return null;
}
export async function listLibraryBooks(store,{mapping=paperbacks}={}){
 const records=new Map();
 // Existing sync receipts are the index. The publication receipt is checked
 // again on every catalogue read, so withdrawn/private books are never listed.
 for await(const page of store.list({prefix:'activity-house-sync/',paginate:true})){
  if(!Array.isArray(page.blobs))throw Error('Invalid catalogue index');
  for(const blob of page.blobs){
   if(!/^activity-house-sync\/[A-Za-z0-9_-]{32}$/.test(blob.key))continue;
   const ready=await store.get(blob.key,GET);
   if(ready?.phase!=='verified'||!validHash(ready.manifestHash)||!validHash(ready.sourceHash))continue;
   const m=/^https:\/\/suite\.sapiverpress\.co\.uk\/activity-books\/(hb-[a-f0-9]{32})\/$/.exec(ready.url);
   if(!m||records.has(m[1]))continue;
   const id=m[1],prefix='books/'+id+'/',r=await store.get(prefix+'receipt',GET);
   if(r?.bookId!==id||r.url!==ready.url||r.status!=='published'||typeof r.publicApprovedAt!=='string'||!Number.isFinite(Date.parse(r.publicApprovedAt))||r.manifestHash!==ready.manifestHash||r.sourceArchiveHash!==ready.sourceHash||!validHash(r.interiorHash)||!validHash(r.interactiveHash)||!validHash(r.pages?.['pages/00.jpg']))continue;
   const raw=await store.get(prefix+'house-v1/manifest',BIN);
   if(raw===null)continue;
   let data;
   try{data=verifyHousePlan(Buffer.from(raw),r)}catch{continue}
   const counts=Object.fromEntries(order.map(k=>[k,data.activities.filter(a=>a.area===k).length]).filter(([,n])=>n));
   const title=data.title,theme=title.replace(/^Hen\s*&\s*Bea[’']?s\s*/i,'').trim()||title;
   const b={bookId:id,title,theme,age:data.age.replace('–','-'),counts,activities:data.activities.length,pages:data.activities.length+data.endMatter.length,cover:ROOT+id+'/pages/00.jpg',companion:ROOT+id+'/',publishedAt:r.publicApprovedAt};
   b.amazon=amazonLink(b,mapping);
   if(b.amazon)records.set(id,b);
  }
 }
 return [...records.values()].sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)||a.title.localeCompare(b.title)||a.bookId.localeCompare(b.bookId));
}
const css=":root{color-scheme:light;--ink:#253c38;--muted:#5a6b65;--teal:#286c65;--paper:#f6f1e5;--line:#ddd9cc}*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.55 system-ui,sans-serif}a{color:var(--teal)}header{background:#fffdf7;border-bottom:1px solid var(--line)}.nav,main,footer{max-width:1160px;margin:auto;padding:20px 24px}.nav{display:flex;align-items:center;justify-content:space-between;gap:15px;flex-wrap:wrap}.brand{font-weight:800;color:var(--ink);text-decoration:none}.nav a:focus-visible,a:focus-visible,button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #b98143;outline-offset:3px}.hero{padding:28px 0 24px;max-width:820px}.eyebrow{text-transform:uppercase;letter-spacing:.13em;font-weight:800;font-size:.75rem;color:var(--teal)}h1,h2,h3{line-height:1.17;font-family:Georgia,serif}h1{font-size:clamp(2.3rem,6vw,4.5rem);margin:10px 0 16px}h2{font-size:1.65rem}h3{font-size:1.5rem;margin:.4rem 0}.hero p{font-size:1.12rem;color:var(--muted)}.filters{display:flex;flex-wrap:wrap;align-items:end;gap:12px;background:#fffdf8;padding:16px;border:1px solid var(--line);border-radius:16px}.filters label{display:flex;flex-direction:column;gap:5px;font-size:.85rem;font-weight:700;flex:1 1 155px}.filters input,.filters select{width:100%;min-height:44px;border:1px solid #b7c6be;border-radius:8px;padding:8px;font:inherit;background:white}.button,button{display:inline-flex;align-items:center;justify-content:center;padding:12px 16px;min-height:44px;border-radius:9px;border:1px solid var(--teal);background:var(--teal);color:#fff;text-decoration:none;font:700 .92rem/1.3 system-ui,sans-serif;text-align:center;cursor:pointer}.secondary{background:#fffdf8;color:var(--teal)}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,310px),1fr));gap:22px}.book{background:#fffdf8;border:1px solid var(--line);border-radius:20px;overflow:hidden;box-shadow:0 5px 18px #263c3810;display:flex;flex-direction:column}.art{padding:20px;background:#e9ede5;text-align:center}.art img{width:100%;height:290px;object-fit:contain;display:block;filter:drop-shadow(0 4px 6px #263c3820)}.details{padding:20px;flex:1;display:flex;flex-direction:column}.meta{font-size:.84rem;color:var(--teal);font-weight:800}.chips{display:flex;gap:6px;flex-wrap:wrap;list-style:none;padding:0;margin:10px 0 20px}.chips li{font-size:.78rem;background:#e9f0e8;color:#2b514a;border-radius:6px;padding:5px 8px}.actions{display:grid;gap:9px;margin-top:auto}.note{font-size:.84rem;color:var(--muted);margin:6px 0 0}.help{margin:28px 0;background:#fffdf8;border:1px solid var(--line);border-radius:16px;padding:22px}.result{margin:22px 0 10px}.empty{padding:30px;border:1px dashed var(--line);border-radius:16px}footer{border-top:1px solid var(--line);color:var(--muted);font-size:.88rem}nav a{margin-left:14px}@media(max-width:500px){.nav,main,footer{padding:16px}.nav nav a{margin-left:0;margin-right:12px}.art img{height:250px}.filters label{flex-basis:100%}.filters button{flex:1}.hero{padding-top:15px}}";
function render(books,params){
 const q=(params.get('q')||'').trim().slice(0,100),age=(params.get('age')||'').slice(0,8),subject=(params.get('subject')||'').slice(0,12);
 const ages=[...new Set(books.map(b=>b.age))].sort((a,b)=>parseInt(a)-parseInt(b));
 const selected=books.filter(b=>(!q||(b.title+' '+b.theme+' '+Object.keys(b.counts).map(k=>subjects[k]).join(' ')).toLowerCase().includes(q.toLowerCase()))&&(!ages.includes(age)||b.age===age)&&(!Object.hasOwn(subjects,subject)||b.counts[subject]));
 const opt=(value,label,active)=>'<option value="'+e(value)+'"'+(active?' selected':'')+'>'+e(label)+'</option>';
 const cards=selected.map(b=>'<article class="book" id="' + e(b.bookId) + '" data-book-id="'+e(b.bookId)+'"><a class="art" href="'+e(b.companion)+'" aria-label="Open '+e(b.title)+' online companion"><img src="'+e(b.cover)+'" alt="'+e(b.title)+' front cover" loading="lazy" width="600" height="850"></a><div class="details"><div class="meta">AGES '+e(b.age.replace('-','–'))+' · '+b.pages+' PAGES</div><h3>'+e(b.title)+'</h3><p>Theme: '+e(b.theme)+'. '+b.activities+' activity and reference pages, with solutions and a matching interactive website.</p><ul class="chips" aria-label="Book content">'+Object.entries(b.counts).map(([k,n])=>'<li>'+e(subjects[k])+' · '+n+'</li>').join('')+'</ul><div class="actions"><a class="button" href="'+e(b.companion)+'">Open Activity House</a>'+(b.amazon.confirmed?'<a class="button secondary" href="'+e(b.amazon.url)+'" rel="noopener noreferrer">'+e(b.amazon.label)+'</a>':'<p class="note">Paperback coming soon — currently in KDP review.</p>')+'</div></div></article>').join('');
 return '<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="Find Hen &amp; Bea activity books by age, theme and subject. Explore the companion learning websites and find paperback editions."><link rel="canonical" href="'+ORIGIN+ROOT+'"><title>Hen &amp; Bea’s Book Library | Sapiver Press</title><style>'+css+'</style></head><body><header><div class="nav"><a href="'+ROOT+'" class="brand">✳ Hen &amp; Bea’s Book Library</a><nav aria-label="Main navigation"><a href="/activity-books/">All books</a></nav></div></header><main><section class="hero"><div class="eyebrow">For parents, carers and teachers</div><h1>Find your next learning adventure.</h1><p>Browse our illustrated paperback activity books. Each edition has its own interactive Activity House, with learning games, music, drawing and more. Find the book you have at home or discover a new theme.</p></section><form class="filters" action="'+ROOT+'" method="get"><label>Search by theme or subject<input type="search" name="q" maxlength="100" value="'+e(q)+'" placeholder="Winter, music, woodland…"></label><label>Age range<select name="age">'+opt('','All ages',!ages.includes(age))+ages.map(a=>opt(a,'Ages '+a.replace('-','–'),a===age)).join('')+'</select></label><label>Subject<select name="subject">'+opt('','All subjects',!Object.hasOwn(subjects,subject))+order.map(k=>opt(k,subjects[k],k===subject)).join('')+'</select></label><button type="submit">Find books</button><a href="'+ROOT+'" class="button secondary">Clear</a></form><h2 class="result">'+selected.length+' '+(selected.length===1?'book':'books')+'</h2><div class="grid">'+(cards||'<p class="empty">No matching books. Try clearing the filters.</p>')+'</div><section class="help"><h2>Learning continues beyond the page</h2><p>Every registered edition connects to Activity House. Use the original QR code on your book, or open the companion above. Children can practise with a grown-up at their own pace.</p></section></main><footer>Published by Sapiver Press · Book library for grown-ups. Paperback links appear after the Amazon listing is confirmed. No child accounts or tracking.</footer></body></html>';
}
const headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'strict-origin-when-cross-origin','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'"};
export async function libraryHandler(req,store,options={}){
 if(!['GET','HEAD'].includes(req.method))return new Response('Method not allowed',{status:405,headers:{...headers,Allow:'GET, HEAD'}});
 const url=new URL(req.url);
 if(url.pathname==='/activity-books')return new Response(null,{status:308,headers:{...headers,Location:ROOT+url.search}});
 if(url.pathname!==ROOT)return new Response('Not found',{status:404,headers});
 try{
  const books=await listLibraryBooks(store,options);
  return new Response(req.method==='HEAD'?null:render(books,url.searchParams),{status:200,headers});
 }catch{return new Response(req.method==='HEAD'?null:'Book library temporarily unavailable. Please use your original book QR code.',{status:503,headers:{...headers,'Content-Type':'text/plain; charset=utf-8'}})}
}
