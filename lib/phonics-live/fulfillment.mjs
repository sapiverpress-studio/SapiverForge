import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {PRICE_ID,PRODUCT_ID,PDF_SHA256,isFirstSoundsPdf,TOTAL_PENCE,ORIGIN,TERMS_VERSION,CONSENT,SUPPORT,FIRST_PRODUCT,validPackHash,packRoute,money,matchesPackPrice} from './seller-policy.mjs';
import {deliverVerifiedOrder} from './order-outbox.mjs';

export const SKU='hen-bea-first-sounds-a4-v1';
const S=/^cs_live_[a-zA-Z0-9]{12,160}$/;
const I=/^pi_[a-zA-Z0-9]{8,160}$/;
const E=/^[^\s@<>]{1,64}@[^\s@<>]{1,180}\.[A-Za-z]{2,63}$/;
const D=/^[a-f0-9]{64}$/;
const WEEK=7*86400;
const mac=(key,value)=>createHmac('sha256',key).update(value).digest('hex');
const eq=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const sha=value=>createHash('sha256').update(value).digest('hex');

export function checkSignature(raw,header,key,now=Date.now()){
 if(!/^whsec_[a-zA-Z0-9]{16,240}$/.test(key??'')||typeof raw!=='string'||Buffer.byteLength(raw)>256000)return false;
 const fields=(header??'').split(',');
 const dates=fields.filter(s=>/^t=/.test(s));
 if(dates.length!==1||!/^t=\d{10}$/.test(dates[0]))return false;
 const ts=dates[0].slice(2);
 if(Math.abs(Math.floor(now/1000)-Number(ts))>300)return false;
 const expected=mac(key,ts+'.'+raw);
 return fields.some(s=>/^v1=[a-f0-9]{64}$/.test(s)&&eq(s.slice(3),expected));
}

export function priceBinding(key,pack,priceId,m){
 if(!D.test(key??'')||!/^price_[a-zA-Z0-9]{8,160}$/.test(priceId??'')||!D.test(m?.browser_hash??'')||!D.test(m?.terms_digest??'')||!validPackHash(pack,m?.asset_sha256))return '';
 return mac(key,JSON.stringify(['shop-price-v1',pack.sku,pack.productId,pack.pence,priceId,m.browser_hash,m.terms_digest,m.asset_sha256]));
}

export function checkoutMatches(s,pi,terms,pack=FIRST_PRODUCT,key){
 const m=s?.metadata;
 const l=s?.line_items?.data;
 const price=l?.[0]?.price;
 const validPrice=pack.priceId?price?.id===pack.priceId&&price.product===pack.productId:
  matchesPackPrice(price,pack)&&l[0].amount_total===pack.pence&&l[0].currency==='gbp'&&D.test(m?.price_binding??'')&&eq(m.price_binding,priceBinding(key,pack,price.id,m));
 if(s?.livemode!==true||!S.test(s.id??'')||s.mode!=='payment'||s.status!=='complete'||
  s.currency!=='gbp'||s.amount_total!==pack.pence||!E.test(s.customer_details?.email??'')||
  m?.sku!==pack.sku||!validPackHash(pack,m?.asset_sha256)||m?.terms_version!==pack.version||m?.instant_download!=='yes'||
  !Number.isFinite(Date.parse(m?.instant_download_at))||!D.test(m?.browser_hash??'')||m?.terms_digest!==sha(terms??'')||
  l?.length!==1||s.line_items.has_more!==false||l[0].quantity!==1||!validPrice||
  !I.test(pi?.id??'')||pi.id!==s.payment_intent||pi.livemode!==true||pi.amount!==pack.pence||pi.currency!=='gbp'||
  pi.capture_method!=='manual'||pi.latest_charge?.payment_method_details?.type!=='card')return false;
 return true;
}

export function captureDecision(s,pi,terms,pack=FIRST_PRODUCT,key){
 if(!checkoutMatches(s,pi,terms,pack,key))return 'ignore';
 const charge=pi.latest_charge;
 if(s.customer_details.address?.country!=='GB'||charge.billing_details?.address?.country!=='GB'){
  return pi.status==='requires_capture'?'cancel-unsupported':'ignore';
 }
 if(pi.status==='requires_capture'&&pi.amount_capturable===pack.pence&&charge.disputed===false&&charge.amount_refunded===0)return 'capture';
 if(pi.status==='succeeded'&&s.payment_status==='paid'&&pi.amount_received===pack.pence&&
    charge.paid===true&&charge.captured===true&&charge.amount_refunded===0&&charge.disputed===false)return 'deliver';
 return 'wait';
}

export function recoveryLink(id,key,now=Date.now(),pack=FIRST_PRODUCT){
 if(!S.test(id??'')||!D.test(key??''))return null;
 const exp=Math.floor(now/1000)+WEEK;
 const claim=id+'.'+exp;
 return ORIGIN+packRoute(pack,'recover')+'#'+claim+'.'+mac(key,'live:'+pack.sku+':'+claim);
}

export function recoverId(token,key,now=Date.now(),pack=FIRST_PRODUCT){
 if(typeof token!=='string'||!D.test(key??''))return null;
 const [id,ts,sig,rest]=token.split('.');
 if(rest!==undefined||!S.test(id??'')||!/^\d{10}$/.test(ts??'')||!D.test(sig??''))return null;
 const sec=Math.floor(now/1000);
 if(Number(ts)<=sec||Number(ts)>sec+WEEK)return null;
 return eq(sig,mac(key,'live:'+pack.sku+':'+id+'.'+ts))?id:null;
}

const escape=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function orderPayload({s,terms,link,pack=FIRST_PRODUCT}){
 const subject='Your Hen & Bea '+pack.name+' order';
 const details='Paid: '+money(pack)+'. Reference: '+s.id.slice(-12)+'.\n\nYou agreed to immediate delivery and acknowledged the loss of your right to cancel when downloading begins.\n'+CONSENT;
 const text='Thanks for ordering Hen & Bea: '+pack.name+'.\n\nDownload your '+(pack.phonicsBundle?'four printable phonics PDFs':pack.files?'printable activity pack':pack.pages+'-page A4 PDF')+': '+link+'\n\nYour private link lasts seven days.\n\n'+details+'\n\n'+terms;
 const html='<html lang="en"><body style="font-family:Arial,sans-serif;color:#252124;padding:20px"><h1>'+escape(pack.name)+'</h1><p>Thanks for your order. Your '+(pack.phonicsBundle?'four printable phonics PDFs':pack.files?'printable activity pack':pack.pages+'-page A4 PDF')+' is ready.</p><p><a style="display:inline-block;background:#315749;color:white;padding:14px 20px;border-radius:8px" href="'+escape(link)+'">Download '+escape(pack.name)+(pack.files?'':' (PDF)')+'</a></p><p>Your private link lasts seven days.</p><p>'+escape(details).replaceAll('\n','<br>')+'</p><h2>Purchase terms</h2><p>'+escape(terms).replaceAll('\n','<br>')+'</p></body></html>';
 return {from:{name:'Sapiver Press',email:SUPPORT},to:[{email:s.customer_details.email}],subject,text,html,settings:{track_clicks:false,track_opens:false,track_content:false}};
}

export async function sendOrder(payload,{key,fetcher=fetch}){
 const res=await fetcher('https://api.mailersend.com/v1/email',{method:'POST',headers:{Authorization:'Bearer '+key,Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(8000),redirect:'error'});
 if(res.status===429)return {kind:'explicit-rate-limit'};
 if(res.status>=400&&res.status<500)return {kind:'rejected'};
 const messageId=res.headers.get('x-message-id');
 return res.status===202&&messageId&&res.headers.get('x-send-paused')!=='true'&&!(await res.text()).trim()
  ? {kind:'accepted',messageId}:{kind:'unknown'};
}

export async function processSignedEvent({request,key,getPayment,loadTerms,capture,cancel,makeDelivery,validatePilot=()=>true,now=Date.now,priceKey,pack=FIRST_PRODUCT}){
 if(request.method!=='POST')return {status:405,result:'wrong-method'};
 const raw=await request.text();
 if(!checkSignature(raw,request.headers.get('stripe-signature'),key,now()))return {status:400,result:'invalid-signature'};
 let ev;try{ev=JSON.parse(raw);}catch{return {status:400,result:'invalid-event'};}
 const obj=ev?.data?.object;
 if(ev.livemode!==true||!['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(ev.type)||
    obj?.livemode!==true||!S.test(obj?.id??'')||obj.metadata?.sku!==pack.sku)return {status:200,result:'not-ours'};
 let {s,pi}=await getPayment(obj.id);
 if(s?.id!==obj.id)return {status:503,result:'stripe-not-ready'};
 if(obj.metadata?.release_mode!==s.metadata?.release_mode||!validatePilot(s))return {status:200,result:'not-eligible'};
 const terms=await loadTerms(s.metadata?.terms_digest);
 if(!terms)return {status:503,result:'terms-not-found'};
 let action=captureDecision(s,pi,terms,pack,priceKey);
 if(action==='cancel-unsupported'){
  await cancel(pi.id,'cancel-country-'+pi.id);
  return {status:200,result:'authorisation-released'};
 }
 if(action==='capture'){
  await capture(pi.id,pack.pence,'capture-'+pack.slug+'-'+pi.id);
  ({s,pi}=await getPayment(obj.id));
  if(s?.id!==obj.id||obj.metadata?.release_mode!==s.metadata?.release_mode||!validatePilot(s))return {status:503,result:'stripe-not-ready'};
  action=captureDecision(s,pi,terms,pack,priceKey);
 }
 if(action==='ignore')return {status:200,result:'not-eligible'};
 if(action!=='deliver')return {status:503,result:'awaiting-paid-order'};
 const delivery=await makeDelivery(s,terms);
 return {status:['accepted','already-accepted'].includes(delivery.result)?200:503,result:delivery.result};
}

export async function deliverOrder({s,terms,secret,emailKey,store,fetcher=fetch,now=Date.now,pack=FIRST_PRODUCT}){
 const link=recoveryLink(s.id,secret,now(),pack);
 if(!link)throw new Error('Download signing unavailable');
 const payload=orderPayload({s,terms,link,pack});
 return deliverVerifiedOrder({sessionId:s.id,store,now,send:()=>sendOrder(payload,{key:emailKey,fetcher})});
}
