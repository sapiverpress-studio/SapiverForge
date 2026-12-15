import {createHash,verify} from 'node:crypto';
const ROUTE='/api/phonics-direct-stock-import';
const CHUNK=2_000_000;
const sum=b=>createHash('sha256').update(b).digest('hex');
const reply=(result,status=200)=>new Response(JSON.stringify({result}),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'}});
export function stockImport({env,store,manifest,publicKey,expires,now=Date.now}){
 return async req=>{
  const u=new URL(req.url);
  if(u.origin!=='https://suite.sapiverpress.co.uk'||u.pathname!==ROUTE||req.method!=='POST'||env('CONTEXT')!=='production'||now()>expires)return reply('not-found',404);
  const slug=u.searchParams.get('pack'), op=u.searchParams.get('part'), item=Object.hasOwn(manifest,slug??'')?manifest[slug]:null;
  const stamp=req.headers.get('x-stock-time')??'', signed=req.headers.get('x-stock-signature')??'', postedHash=req.headers.get('x-stock-sha256')??'';
  const seconds=Math.floor(now()/1000);
  if(!item||!/^\d{10}$/.test(stamp)||Math.abs(Number(stamp)-seconds)>180||
     !/^[A-Za-z0-9_-]{86}$/.test(signed)||!/^[a-f0-9]{64}$/.test(postedHash))return reply('not-found',404);
  let verified=false;try{verified=verify(null,Buffer.from(['sapiver-stock-v1',slug,op,stamp,postedHash,item.sha256].join('\n')),publicKey,Buffer.from(signed,'base64url'));}catch{}
  if(!verified)return reply('not-found',404);
  const n=Math.ceil(item.size/CHUNK), base='stock-seed/'+item.sha256+'/', key=slug+'-'+item.sha256+'.pdf';
  try{
   if(op==='commit'){
    if(postedHash!==sum(Buffer.alloc(0))||(await req.arrayBuffer()).byteLength)return reply('invalid',400);
    const already=await store.getFinal(key);
    if(already)return reply(already.byteLength===item.size&&sum(Buffer.from(already))===item.sha256?'verified-existing':'conflict',already.byteLength===item.size&&sum(Buffer.from(already))===item.sha256?200:409);
    const chunks=[];
    for(let i=0;i<n;i++){
     const chunk=await store.getPart(base+i);
     if(!chunk||chunk.byteLength!==Math.min(CHUNK,item.size-i*CHUNK))return reply('missing-part',409);
     chunks.push(Buffer.from(chunk));
    }
    const all=Buffer.concat(chunks,item.size);
    if(sum(all)!==item.sha256||all.subarray(0,5).toString()!=='%PDF-')return reply('integrity',409);
    await store.setFinal(key,all);
    const backed=await store.getFinal(key);
    if(!backed||backed.byteLength!==item.size||sum(Buffer.from(backed))!==item.sha256)return reply('verification-failed',503);
    return reply('verified');
   }
   if(!/^(0|[1-9]\d?)$/.test(op??'')||Number(op)>=n)return reply('invalid-part',400);
   const size=Math.min(CHUNK,item.size-Number(op)*CHUNK);
   if(Number(req.headers.get('content-length'))!==size)return reply('part-size',400);
   const chunk=Buffer.from(await req.arrayBuffer());
   if(chunk.byteLength!==size||sum(chunk)!==postedHash)return reply('part-integrity',400);
   await store.setPart(base+op,chunk);
   return reply('part-stored');
  }catch{return reply('store-unavailable',503);}
 };
}
