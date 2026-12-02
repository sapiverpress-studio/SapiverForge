import {getStore} from '@netlify/blobs';
import {authorised,approveLaunch,launchFeed} from '../../lib/book-launch.mjs';
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers});
const ORIGIN='https://suite.sapiverpress.co.uk';
const receiptUrl='https://raw.githubusercontent.com/sapiverpress-studio/SapiverPress_comic_public/main/social/hen-bea-books/pinterest-receipts.json';
export default async request=>{
 const url=new URL(request.url);
 const store=getStore({name:'hen-bea-companion-books',consistency:'strong'});
 if(request.method==='GET'){
  try{
   if(url.pathname==='/api/book-launch-feed')return json(await launchFeed(store));
   const id=url.searchParams.get('book_id');
   if(!/^hb-[a-f0-9]{32}$/.test(id||''))return json({error:'Book ID required'},400);
   const feed=await launchFeed(store),item=feed.items.find(x=>x.bookId===id);
   if(!item)return json({phase:'not_queued'});
   let saved;
   try{const r=await fetch(receiptUrl,{cache:'no-store',signal:AbortSignal.timeout(5000)});if(r.ok)saved=(await r.json()).byBookId?.[id];}catch{}
   if(saved?.link===item.link&&/^\d+$/.test(saved.pinId||''))return json({phase:'posted',pinUrl:'https://www.pinterest.com/pin/'+saved.pinId+'/'});
   return json({phase:'queued'});
  }catch{return json({error:'Launch status unavailable'},503);}
 }
 if(request.method!=='POST'||url.pathname!=='/api/book-launch')return json({error:'Method not allowed'},405);
 if(request.headers.get('origin')!==ORIGIN)return json({error:'Request origin denied'},403);
 const password=Netlify.env.get('BOOK_LAUNCH_PASSWORD')||Netlify.env.get('VIDEO_UPLOAD_PASSWORD');
 if(!authorised(request.headers.get('authorization'),password))return json({error:'Incorrect publisher password'},401);
 try{
  if(Number(request.headers.get('content-length')||0)>12000)return json({error:'Request too large'},413);
  const raw=await request.text();
  if(raw.length>12000)return json({error:'Request too large'},413);
  const input=JSON.parse(raw);
  return json(await approveLaunch(store,input),202);
 }catch(error){return json({error: String(error.message||'Launch not approved').slice(0,250)},409);}
};
export const config={path:['/api/book-launch','/api/book-launch-feed']};
