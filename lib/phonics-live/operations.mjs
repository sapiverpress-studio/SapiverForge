import {createHash,createHmac} from 'node:crypto';
import {PRICE_ID,PRODUCT_ID,PDF_SHA256,TOTAL_PENCE,ORIGIN} from './seller-policy.mjs';
import {SKU} from './fulfillment.mjs';
import {noticeKey} from './order-outbox.mjs';

export async function checkOperations({env,store,fetcher=fetch,now=Date.now}){
 const key=env('STRIPE_PHONICS_LIVE_KEY'), sigKey=env('STRIPE_PHONICS_LIVE_WEBHOOK_SECRET');
 const result={price:false,pdf:false,signature:false,fulfilled:0,needsAttention:0,complete:false};
 if(!/^(?:sk|rk)_live_[a-zA-Z0-9]{16,240}$/.test(key??'')||!/^whsec_[a-zA-Z0-9]{16,240}$/.test(sigKey??''))return result;
 const read=async path=>{
  const res=await fetcher('https://api.stripe.com/v1/'+path,{method:'GET',headers:{Authorization:'Bearer '+key,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(7000)});
  if(!res.ok)throw Error('stripe-read-failed');
  return res.json();
 };
 const time=Math.floor(now()/1000), raw=JSON.stringify({type:'sapiver.operations.check',livemode:true});
 const mac=createHmac('sha256',sigKey).update(time+'.'+raw).digest('hex');
 const inspectPrice=async()=>{
  const p=await read('prices/'+PRICE_ID);
  result.price=p?.id===PRICE_ID&&p.product===PRODUCT_ID&&p.livemode===true&&p.active===true&&p.currency==='gbp'&&p.unit_amount===TOTAL_PENCE&&p.type==='one_time';
 };
 const inspectPdf=async()=>{
  const got=await store.pdf('first-sounds-'+PDF_SHA256+'.pdf');
  if(!got)return;
  const bytes=Buffer.from(got);
  result.pdf=bytes.length===6226826&&createHash('sha256').update(bytes).digest('hex')===PDF_SHA256;
 };
 const inspectSignature=async()=>{
  const res=await fetcher(ORIGIN+'/api/phonics-live?action=webhook',{method:'POST',headers:{'stripe-signature':'t='+time+',v1='+mac,'content-type':'application/json'},body:raw,redirect:'error',signal:AbortSignal.timeout(7000)});
  result.signature=res.ok&&(await res.json()).result==='not-ours';
 };
 const reconcile=async()=>{
  const q=new URLSearchParams({status:'complete','created[gte]':String(time-86400),limit:'100'});
  for(let page=0;page<3;page++){
   const res=await read('checkout/sessions?'+q);
   if(!Array.isArray(res.data)||typeof res.has_more!=='boolean')return;
   const ours=res.data.filter(s=>s.livemode===true&&/^cs_live_[A-Za-z0-9]{12,160}$/.test(s.id??'')&&s.metadata?.sku===SKU&&s.currency==='gbp'&&s.amount_total===TOTAL_PENCE&&s.status==='complete'&&s.payment_status==='paid');
   const groups=[];
   for(let n=0;n<ours.length;n+=15)groups.push(ours.slice(n,n+15));
   for(const group of groups)await Promise.all(group.map(async s=>{
    const receipt=await store.notice(noticeKey(s.id));
    if(receipt?.state==='accepted')result.fulfilled++;
    else result.needsAttention++;
   }));
   if(!res.has_more){result.complete=true;return;}
   if(!res.data.at(-1)?.id)return;
   q.set('starting_after',res.data.at(-1).id);
  }
 };
 await Promise.allSettled([inspectPrice(),inspectPdf(),inspectSignature(),reconcile()]);
 return result;
}
