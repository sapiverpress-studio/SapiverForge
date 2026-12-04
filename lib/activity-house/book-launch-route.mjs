import {authorised,approveLaunch,launchFeed} from './book-launch.mjs';
import {listLibraryBooks} from './book-library.mjs';
export async function resolvePaperbackProduct(product,fetchImpl=fetch){
 if(typeof product!=='string'||product.length>2048)throw Error('Enter a valid Amazon UK link or ASIN');
 let url;try{url=new URL(product.trim());}catch{return product;}
 if(!['link.amazon','amzn.to'].includes(url.hostname))return product;
 const shortHosts=['link.amazon','amzn.to'],ukHosts=['amazon.co.uk','www.amazon.co.uk'];
 if(!/^\/[A-Za-z0-9_-]{1,80}\/?$/.test(url.pathname)||url.search||url.hash)throw Error('Use the original Amazon-generated short link');
 for(let step=0;step<5;step++){
  if(url.protocol!=='https:'||url.username||url.password||url.port||![...shortHosts,...ukHosts].includes(url.hostname))throw Error('Short link did not lead to Amazon UK; paste the full UK URL instead');
  if(ukHosts.includes(url.hostname)&&/(?:^|\/)(?:dp|gp\/product)\/[A-Z0-9]{10}(?:\/|$)/.test(url.pathname))return url.href;
  let response;try{response=await fetchImpl(url.href,{method:'GET',redirect:'manual',signal:AbortSignal.timeout(6000),headers:{Accept:'text/html'}});}catch{throw Error('Amazon short link could not be resolved; paste the full UK product URL instead');}
  await response.body?.cancel().catch(()=>{});
  const next=response.headers.get('location');
  if(![301,302,303,307,308].includes(response.status)||!next)throw Error('Amazon short link could not be resolved; paste the full UK product URL instead');
  url=new URL(next,url);
 }
 throw Error('Amazon short link has too many redirects; paste the full UK product URL instead');
}

const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers});
const ORIGIN='https://suite.sapiverpress.co.uk';
const receiptUrl='https://raw.githubusercontent.com/sapiverpress-studio/SapiverPress_comic_public/main/social/hen-bea-books/pinterest-receipts.json';
// Request only the fixed paperback workflow, never an arbitrary repository or URL.
// The worker still checks the approved feed, exact library page and remote receipts.
export async function requestPaperbackPin(bookId,{token='',fetchImpl=fetch}={}){
 if(!/^hb-[a-f0-9]{32}$/.test(bookId||''))throw Error('Invalid paperback ID');
 if(typeof token!=='string'||!token.trim())return {status:'fallback',reason:'not_configured'};
 const endpoint='https://api.github.com/repos/sapiverpress-studio/SapiverPress_comic_public';
 const headers={Authorization:'Bearer '+token.trim(),Accept:'application/vnd.github+json','Content-Type':'application/json','X-GitHub-Api-Version':'2022-11-28'};
 const send=async(path,body)=>{
  const response=await fetchImpl(endpoint+path,{method:'POST',redirect:'error',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(4000)});
  return response.status;
 };
 try{
  const status=await send('/actions/workflows/hen-bea-books-pinterest.yml/dispatches',{ref:'main',inputs:{book_id:bookId}});
  if(status===204)return {status:'requested'};
  if(![403,404].includes(status))return {status:'fallback',reason:'dispatch_unconfirmed'};
  const second=await send('/dispatches',{event_type:'sapiver_hen_bea_book_launch',client_payload:{book_id:bookId}});
  return second===204?{status:'requested'}:{status:'fallback',reason:'dispatch_unconfirmed'};
 }catch{return {status:'fallback',reason:'dispatch_unconfirmed'};}
}
export async function bookLaunchHandler(request,store,{password='',fetchImpl=fetch,pinToken=''}={}){
 const url=new URL(request.url);
 if(request.method==='GET'){
  try{
   if(url.pathname==='/api/book-launch-feed')return json(await launchFeed(store));
   const id=url.searchParams.get('book_id');
   if(!/^hb-[a-f0-9]{32}$/.test(id||''))return json({error:'Book ID required'},400);
   const feed=await launchFeed(store),item=feed.items.find(x=>x.bookId===id);
   if(!item)return json({phase:'not_queued'});
   let saved;
   try{const r=await fetchImpl(receiptUrl,{cache:'no-store',signal:AbortSignal.timeout(5000)});if(r.ok)saved=(await r.json()).byBookId?.[id];}catch{}
   const book=(await listLibraryBooks(store)).find(b=>b.bookId===id),amazon=book?.amazon?.url;
   if(saved?.link===item.link&&/^\d+$/.test(saved.pinId||''))return json({phase:'posted',amazon,pinUrl:'https://www.pinterest.com/pin/'+saved.pinId+'/'});
   return json({phase:'queued',amazon});
  }catch{return json({error:'Launch status unavailable'},503);}
 }
 if(request.method!=='POST'||url.pathname!=='/api/book-launch')return json({error:'Method not allowed'},405);
 if(request.headers.get('origin')!==ORIGIN)return json({error:'Request origin denied'},403);
 if(!authorised(request.headers.get('authorization'),password))return json({error:'Incorrect publisher password'},401);
 try{
  if(Number(request.headers.get('content-length')||0)>12000)return json({error:'Request too large'},413);
  const raw=await request.text();
  if(raw.length>12000)return json({error:'Request too large'},413);
  const input=JSON.parse(raw);
  if(input?.confirmed!==true)throw Error('Explicit launch approval required');
  const product=await resolvePaperbackProduct(input.product,fetchImpl);
  const approved=await approveLaunch(store,{...input,product});
  const pinTrigger=await requestPaperbackPin(approved.bookId,{token:pinToken,fetchImpl});
  return json({...approved,pinTrigger},202);
 }catch(error){return json({error: String(error.message||'Launch not approved').slice(0,250)},409);}
}
