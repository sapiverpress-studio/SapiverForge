import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {sellerDetails,saveableTerms,reviewMarkup,checkoutReady,consentMetadata,ORIGIN,SUPPORT,FIRST_PRODUCT,packRoute,packPage,packFiles,verifyStock,getPackPrice,validPackHash,money} from './seller-policy.mjs';
import {captureDecision,priceBinding,deliverOrder,recoverId,processSignedEvent} from './fulfillment.mjs';
import {noticeKey} from './order-outbox.mjs';

const FORM='__Host-phonics_live_form';
const BROWSER='__Host-phonics_live_order';
const PILOT='__Host-phonics_live_pilot';
const RECOVERY='__Host-phonics_live_recovery';
const VALID_ID=/^cs_live_[A-Za-z0-9]{12,160}$/;
const HEX=/^[a-f0-9]{64}$/;
const digest=v=>createHash('sha256').update(v).digest('hex');
const hdr={'Cache-Control':'private, no-store, no-transform','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
const cookie=(r,n)=>r.headers.get('cookie')?.split(/;\s*/).find(x=>x.startsWith(n+'='))?.slice(n.length+1);
const formKey=(secret,token,seconds,termsHash)=>createHmac('sha256',secret).update('checkout-form:'+token+':'+seconds+':'+termsHash).digest('hex');
const pilotTicket=(secret,key)=>createHmac('sha256',secret).update('first-sounds-pilot:'+key).digest('hex');
const matchHex=(actual,expected)=>HEX.test(actual??'')&&HEX.test(expected??'')&&timingSafeEqual(Buffer.from(actual),Buffer.from(expected));
const setCookie=(n,v,seconds)=>n+'='+v+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+seconds;
const response=(body,status,headers)=>new Response(body,{status,headers:{...hdr,...headers}});
const json=(body,status=200)=>response(JSON.stringify(body),status,{'Content-Type':'application/json; charset=utf-8'});
const page=(heading,body,status=200,nonce=null,extra={})=>response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+heading+' | Sapiver Press</title><link rel="stylesheet" href="/shop/phonics/checkout.css"><main>'+body+'</main>',status,{...extra,'Referrer-Policy':'same-origin','Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'self' https://hen-bea-satpin.netlify.app; font-src 'self' https://hen-bea-satpin.netlify.app; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://checkout.stripe.com"+(nonce?"; script-src 'nonce-"+nonce+"'":'')});
const fail=(status=503)=>page('Checkout unavailable','<h1>Checkout isn’t available yet</h1><p>If you have already paid, check your email or contact <a href="mailto:'+SUPPORT+'">'+SUPPORT+'</a>. Don’t pay again.</p>',status);
const html=v=>String(v).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const beforePayment=(pack,status=503,expired=false)=>page(expired?'Reopen checkout':'Couldn’t open payment',
 '<p>'+html(pack.name)+' · '+money(pack)+'</p><h1>'+ (expired?'Reopen checkout to continue':'We couldn’t open secure payment')+'</h1><p>No payment was taken on this attempt.</p><p><a class="button" href="'+html(packRoute(pack,'review'))+'">Try checkout again</a></p><p><a href="'+html(packPage(pack))+'">Back to '+html(pack.name)+'</a> · <a href="mailto:'+SUPPORT+'">Get help</a></p>',status);
const direct=(to,sessionCookie)=>response(null,303,{Location:to,...(sessionCookie?{'Set-Cookie':sessionCookie}:{})});

function download(req,bytes,{sha,name,kind}){
 const tag='"'+sha+'"';
 const v={'Content-Type':kind==='zip'?'application/zip':'application/pdf','Content-Disposition':'attachment; filename="'+name+'"','Accept-Ranges':'bytes',ETag:tag};
 let a=0,b=bytes.byteLength-1,code=200;
 const rg=req.headers.get('range'), ir=req.headers.get('if-range');
 if(req.method==='GET'&&rg&&(!ir||ir===tag)){
  const m=/^bytes=(\d*)-(\d*)$/.exec(rg);
  if(!m||(!m[1]&&!m[2]))return response(null,416,{...v,'Content-Range':'bytes */'+bytes.byteLength,'Content-Length':'0'});
  a=m[1]?Number(m[1]):Math.max(0,bytes.byteLength-Number(m[2]));
  if(m[1]&&m[2])b=Math.min(b,Number(m[2]));
  if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a>b||a>=bytes.byteLength)return response(null,416,{...v,'Content-Range':'bytes */'+bytes.byteLength,'Content-Length':'0'});
  code=206;v['Content-Range']='bytes '+a+'-'+b+'/'+bytes.byteLength;
 }
 v['Content-Length']=String(b-a+1);
 return response(req.method==='HEAD'?null:new Blob([bytes.subarray(a,b+1)]).stream(),code,v);
}

export function liveHandler({env,makeStore,fetcher=fetch,now=Date.now,rand=()=>randomBytes(32).toString('hex'),pack=FIRST_PRODUCT}){
 const route=action=>packRoute(pack,action), cookieSuffix=pack.legacyRoute?'':'_'+pack.slug;
 return async req=>{
  const url=new URL(req.url),action=url.searchParams.get('action'),key=env('STRIPE_PHONICS_LIVE_KEY'),hook=env('STRIPE_PHONICS_LIVE_WEBHOOK_SECRET'),secret=env('PHONICS_LIVE_RECOVERY_KEY'),emailKey=env('PHONICS_LIVE_MAILERSEND_API_KEY');
  if(url.origin!==ORIGIN)return fail(404);
  const fulfillmentReady=env('PHONICS_LIVE_FULFILLMENT_READY')==='true';
  // While staged, verify Stripe delivery without touching Stripe, MailerSend or PDFs.
  if(!fulfillmentReady&&action==='webhook'){
   if(!/^whsec_[a-zA-Z0-9]{16,240}$/.test(hook??''))return fail();
   const never=async()=>{throw new Error('Fulfillment is not ready');};
   try{
    const result=await processSignedEvent({request:req,key:hook,getPayment:never,loadTerms:never,capture:never,cancel:never,makeDelivery:never,now,pack});
    return json({result:result.result},result.status);
   }catch{return json({result:'fulfillment-paused'},503);}
  }
  if(!fulfillmentReady&&action==='status'&&req.method==='GET')return json({ready:false});
  if(!/^(?:sk|rk)_live_[a-zA-Z0-9]{16,240}$/.test(key??'')||!/^whsec_[a-zA-Z0-9]{16,240}$/.test(hook??'')||!HEX.test(secret??'')||!emailKey||env('PHONICS_LIVE_FULFILLMENT_READY')!=='true')return fail();
  const mode=pack.legacyRoute||env('PHONICS_MULTI_PACK_CHECKOUT')==='enabled'?env('PHONICS_LIVE_CHECKOUT'):'disabled', pilotKey=env('PHONICS_LIVE_PILOT_CODE'), ownerEmail=env('PHONICS_LIVE_PILOT_EMAIL')?.trim().toLowerCase();
  const pilotConfigured=pack.legacyRoute&&mode==='pilot'&&HEX.test(pilotKey??'')&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(ownerEmail??'')&&ownerEmail.length<=254;
  const authorizedPilot=pilotConfigured&&matchHex(cookie(req,PILOT+cookieSuffix),pilotTicket(secret,pilotKey));
  const store=makeStore();
  const stripe=async(path,body,idempotency)=>{
   const headers={Authorization:'Bearer '+key,Accept:'application/json','Stripe-Version':'2026-11-18.endive'};
   if(body)headers['Content-Type']='application/x-www-form-urlencoded';
   if(idempotency)headers['Idempotency-Key']=idempotency;
   const res=await fetcher('https://api.stripe.com/v1/'+path,{method:body?'POST':'GET',headers,body,redirect:'error',signal:AbortSignal.timeout(8000)});
   if(!res.ok){
    const payload=(await res.json().catch(()=>null))?.error;
    const labels=[payload?.type,payload?.code,payload?.param].map(value=>/^[A-Za-z0-9_.\[\]-]{1,64}$/.test(value??'')?value:'none');
    if(path==='checkout/sessions'&&body)console.error('First Sounds checkout provider rejected',res.status,...labels);
    throw new Error('Stripe request failed');
   }
   return res.json();
  };
  const getPayment=async(id)=>{
   if(!VALID_ID.test(id))return {};
   const s=await stripe('checkout/sessions/'+id+'?expand%5B%5D=line_items');
   if(s.id!==id||!/^pi_[a-zA-Z0-9]{8,160}$/.test(s.payment_intent??''))return {s};
   const pi=await stripe('payment_intents/'+s.payment_intent+'?expand%5B%5D=latest_charge');
   return {s,pi};
  };
  const loadTerms=async(sum)=>HEX.test(sum??'')?store.loadTerms(sum):null;
  const verify=async(id)=>{const {s,pi}=await getPayment(id);const terms=await loadTerms(s?.metadata?.terms_digest);return {s,pi,paid:captureDecision(s,pi,terms,pack,secret)==='deliver'};};
  try{
   if(action==='status'&&req.method==='GET')return json({ready:mode==='enabled'&&env('PHONICS_LIVE_TAX_READY')==='GB'&&!!sellerDetails(env)});
   if(action==='pilot'){
    if(!pilotConfigured)return fail(404);
    if(req.method==='GET')return page('Private First Sounds test','<h1>Private First Sounds test</h1><p>This private test uses a real £2.24 payment.</p><form method="post"><label>Access code <input name="code" type="password" required autocomplete="off" maxlength="64"></label><button>Continue</button></form>');
    if(req.method!=='POST'||req.headers.get('origin')!==ORIGIN||!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))return fail(403);
    const raw=await req.text();
    if(raw.length>80||!matchHex(new URLSearchParams(raw).get('code'),pilotKey))return fail(403);
    return direct(route('review'),setCookie(PILOT+cookieSuffix,pilotTicket(secret,pilotKey),1800));
   }
   if(action==='webhook'){
    const wk=await processSignedEvent({request:req,key:hook,getPayment,loadTerms,now,pack,priceKey:secret,
     validatePilot:s=>s?.metadata?.release_mode==='pilot'?!!ownerEmail&&s.customer_details?.email?.toLowerCase()===ownerEmail:mode!=='pilot',
     capture:(id,n,k)=>stripe('payment_intents/'+id+'/capture',new URLSearchParams({amount_to_capture:String(n)}),k),
     cancel:(id,k)=>stripe('payment_intents/'+id+'/cancel',new URLSearchParams({cancellation_reason:'requested_by_customer'}),k),
     makeDelivery:(s,terms)=>deliverOrder({s,terms,secret,emailKey,store:store.outbox,fetcher,now,pack})});
    return json({result:wk.result},wk.status);
   }
   if(action==='review'||action==='terms'||action==='start'){
    const seller=sellerDetails(env), terms=saveableTerms(seller,pack), review=reviewMarkup(seller,pack);
    const browse=(mode==='enabled'||authorizedPilot)&&env('PHONICS_LIVE_TAX_READY')==='GB'&&seller&&review;
    if(!browse)return fail();
    if(action==='review'&&req.method==='GET'){
     const token=rand(), seconds=Math.floor(now()/1000)+900;
     const signature=formKey(secret,token,seconds,review.digest);
     const form='<form method="post" action="'+html(route('start'))+'"><input type="hidden" name="csrf" value="'+seconds+'.'+signature+'">';
     return page(html(pack.name)+' checkout',review.html.replace('<form method="post">',form),200,null,{'Set-Cookie':setCookie(FORM+cookieSuffix,token,900)});
    }
    if(action==='terms'&&req.method==='GET')return response(terms,200,{'Content-Type':'text/plain; charset=utf-8','Content-Disposition':'attachment; filename="'+pack.slug+'-purchase-terms.txt"'});
    if(action!=='start'||req.method!=='POST'||req.headers.get('origin')!==ORIGIN||!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))return beforePayment(pack,403,true);
    const raw=await req.text();if(raw.length>300)return fail(400);
    const form=new URLSearchParams(raw), token=cookie(req,FORM+cookieSuffix);
    const csrf=form.get('csrf')?.match(/^(\d{10})\.([a-f0-9]{64})$/);
    const sec=Math.floor(now()/1000);
    if(!HEX.test(token??'')||!csrf||Number(csrf[1])<sec||Number(csrf[1])>sec+900||
       !timingSafeEqual(Buffer.from(csrf[2]),Buffer.from(formKey(secret,token,csrf[1],review.digest))))return beforePayment(pack,403,true);
    const consent=consentMetadata(form,now,pack);
    if(!consent)return page('Consent required','<h1>Confirm instant delivery before paying</h1><p>No payment was taken. <a href="'+html(packRoute(pack,'review'))+'">Return to checkout</a>.</p>',400);
    const [p,asset]=await Promise.all([getPackPrice(stripe,pack),verifyStock(pack,k=>store.readPdf(k))]);
    if(!checkoutReady({env,pack,pilotAuthorized:authorizedPilot,origin:url.origin,price:p,asset,deliveryReady:true}))return beforePayment(pack);
    await store.saveTerms(review.digest,terms);
    const acceptedAt=await store.recordConsent(digest(token),consent.instant_download_at);
    const bound={browser_hash:digest(token),terms_digest:review.digest,asset_sha256:pack.sha};
    const proof=pack.priceId?null:priceBinding(secret,pack,p.id,bound);
    if(!pack.priceId&&!proof)return beforePayment(pack);
    const args=new URLSearchParams({
     mode:'payment','line_items[0][price]':p.id,'line_items[0][quantity]':'1','allowed_payment_method_types[0]':'card',
     'payment_intent_data[capture_method]':'manual',billing_address_collection:'required',
     'metadata[sku]':pack.sku,'metadata[browser_hash]':digest(token),'metadata[asset_sha256]':pack.sha,'metadata[terms_digest]':review.digest,
     'metadata[terms_version]':consent.terms_version,'metadata[instant_download]':'yes','metadata[instant_download_at]':acceptedAt,
     success_url:ORIGIN+route('receipt')+'&session_id={CHECKOUT_SESSION_ID}',cancel_url:ORIGIN+route('review'),
     expires_at:String(Number(csrf[1])+2700)});
    if(proof)args.set('metadata[price_binding]',proof);
    if(authorizedPilot){
     args.set('customer_email',ownerEmail);
     args.set('metadata[release_mode]','pilot');
    }
    const res=await stripe('checkout/sessions',args,'checkout-'+token);
    const target=new URL(res.url);
    if(res.livemode!==true||!VALID_ID.test(res.id??'')||target.origin!=='https://checkout.stripe.com'||target.username||target.password||res.payment_method_types?.length!==1||res.payment_method_types[0]!=='card')return beforePayment(pack);
    return direct(target.href,setCookie(BROWSER+cookieSuffix,token,3600));
   }
   if(action==='recover'&&req.method==='GET'){
    const nonce=rand();const script="const token=location.hash.slice(1);history.replaceState(null,'',location.pathname+location.search);if(token){document.querySelector('[name=proof]').value=token;document.querySelector('button').hidden=false;}else{document.getElementById('broken').hidden=false;}";
    return page('Open your order','<h1>Open your '+html(pack.name)+' order</h1><form method="post" action="'+html(route('recover'))+'"><input name="proof" type="hidden"><button hidden>Open my order</button></form><p id="broken" hidden>This link is incomplete. Reopen it from your order email.</p><noscript>This page needs JavaScript to open your private link.</noscript><script nonce="'+nonce+'">'+script+'</script>',200,nonce);
   }
   if(action==='recover'&&req.method==='POST'){
    if(req.headers.get('origin')!==ORIGIN||!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))return fail(403);
    const raw=await req.text();if(raw.length>380)return fail(400);
    const proof=new URLSearchParams(raw).get('proof');
    const id=recoverId(proof,secret,now(),pack);
    if(!id||!(await verify(id)).paid)return fail(403);
    return direct(route('receipt')+'&session_id='+id,setCookie(RECOVERY+cookieSuffix,proof,1800));
   }
   if(!['receipt','download'].includes(action)||!['GET','HEAD'].includes(req.method))return fail(404);
   const id=url.searchParams.get('session_id'), browser=cookie(req,BROWSER+cookieSuffix), recovered=recoverId(cookie(req,RECOVERY+cookieSuffix),secret,now(),pack)===id;
   if(!VALID_ID.test(id??'')||(!recovered&&!HEX.test(browser??'')))return fail(403);
   const val=await verify(id),s=val.s;
   if(!s||(!recovered&&s.metadata?.browser_hash!==digest(browser)))return fail(403);
   if(!val.paid){
    if(action==='receipt'&&s.customer_details?.address?.country!=='GB')return page('UK checkout only','<h1>UK checkout only</h1><p>We can’t accept this order. Any temporary card authorisation will be released.</p>',409);
    if(action==='receipt')return page('Order being checked','<h1>We’re checking your payment</h1><p>Don’t pay again. Check your email shortly or refresh this page.</p>',202);
    return fail(403);
   }
   const sha=s.metadata?.asset_sha256;
   if(!validPackHash(pack,sha))return fail(403);
   const parts=packFiles(pack,sha);
   if(action==='receipt'){
    let notice=null;try{notice=await store.outbox.read(noticeKey(id));}catch{}
    const email=notice?.value?.state==='accepted'?'We’ve sent your order email.':'You can download now even if your order email hasn’t arrived. If you need help, contact <a href="mailto:'+SUPPORT+'">'+SUPPORT+'</a>.';
    const links=parts.map((part,n)=>'<li><a href="'+html(route('download')+'&session_id='+id+(pack.files?'&file='+(n+1):''))+'" download>Download '+html(pack.files?'file '+(n+1)+' of '+parts.length+': '+part.name:pack.name+' (PDF)')+'</a></li>').join('');
    const tip=pack.files?(pack.phonicsBundle?'<p>Save all four PDFs using the links below.</p>':'<p>Save every file in the list. Extract any ZIP files before printing.</p>'):'';
    return page('Order confirmed','<h1>Payment confirmed</h1><p>'+email+'</p>'+tip+'<ul>'+links+'</ul>');
   }
   const num=url.searchParams.get('file');
   if(pack.files?(url.searchParams.getAll('file').length!==1||!(/^[1-5]$/u.test(num??''))):num!==null)return fail(404);
   const part=parts[pack.files?Number(num)-1:0];
   if(!part||!(/^[A-Za-z0-9][A-Za-z0-9._ -]{1,115}\.(?:zip|pdf)$/iu.test(part.name)))return fail(404);
   const file=await store.readPdf(part.key);
   if(!file||(part.size!==null&&file.byteLength!==part.size))return fail();
   const bytes=new Uint8Array(file);
   if(digest(bytes)!==part.sha)return fail();
   return download(req,bytes,part);

  }catch{return action==='start'?beforePayment(pack):fail();}
 };
}
