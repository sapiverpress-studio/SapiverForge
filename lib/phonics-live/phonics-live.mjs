import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {sellerDetails,saveableTerms,reviewMarkup,checkoutReady,consentMetadata,PRICE_ID,PDF_SHA256,TOTAL_PENCE,ORIGIN,SUPPORT} from './seller-policy.mjs';
import {SKU,captureDecision,deliverOrder,recoverId,processSignedEvent} from './fulfillment.mjs';
import {noticeKey} from './order-outbox.mjs';

const ROUTE='/api/phonics-live';
const FORM='__Host-phonics_live_form';
const BROWSER='__Host-phonics_live_order';
const PILOT='__Host-phonics_live_pilot';
const RECOVERY='__Host-phonics_live_recovery';
const FILE='first-sounds-'+PDF_SHA256+'.pdf';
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
const beforePayment=(status=503,expired=false)=>page(expired?'Reopen checkout':'Couldn’t open payment',
 '<p>First Sounds · £2.24</p><h1>'+ (expired?'Reopen checkout to continue':'We couldn’t open secure payment')+'</h1><p>No payment was taken on this attempt.</p><p><a class="button" href="'+ROUTE+'?action=review">Try checkout again</a></p><p><a href="/shop/phonics/first-sounds/">Back to First Sounds</a> · <a href="mailto:'+SUPPORT+'">Get help</a></p>',status);
const direct=(to,sessionCookie)=>response(null,303,{Location:to,...(sessionCookie?{'Set-Cookie':sessionCookie}:{})});

function pdf(req,bytes){
 const tag='"'+PDF_SHA256+'"';
 const v={'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="Hen-and-Bea-First-Sounds-A4.pdf"','Accept-Ranges':'bytes',ETag:tag};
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

export function liveHandler({env,makeStore,fetcher=fetch,now=Date.now,rand=()=>randomBytes(32).toString('hex')}){
 return async req=>{
  const url=new URL(req.url),action=url.searchParams.get('action'),key=env('STRIPE_PHONICS_LIVE_KEY'),hook=env('STRIPE_PHONICS_LIVE_WEBHOOK_SECRET'),secret=env('PHONICS_LIVE_RECOVERY_KEY'),emailKey=env('PHONICS_LIVE_MAILERSEND_API_KEY');
  if(url.origin!==ORIGIN)return fail(404);
  const fulfillmentReady=env('PHONICS_LIVE_FULFILLMENT_READY')==='true';
  // While staged, verify Stripe delivery without touching Stripe, MailerSend or PDFs.
  if(!fulfillmentReady&&action==='webhook'){
   if(!/^whsec_[a-zA-Z0-9]{16,240}$/.test(hook??''))return fail();
   const never=async()=>{throw new Error('Fulfillment is not ready');};
   try{
    const result=await processSignedEvent({request:req,key:hook,getPayment:never,loadTerms:never,capture:never,cancel:never,makeDelivery:never,now});
    return json({result:result.result},result.status);
   }catch{return json({result:'fulfillment-paused'},503);}
  }
  if(!fulfillmentReady&&action==='status'&&req.method==='GET')return json({ready:false});
  if(!/^(?:sk|rk)_live_[a-zA-Z0-9]{16,240}$/.test(key??'')||!/^whsec_[a-zA-Z0-9]{16,240}$/.test(hook??'')||!HEX.test(secret??'')||!emailKey||env('PHONICS_LIVE_FULFILLMENT_READY')!=='true')return fail();
  const mode=env('PHONICS_LIVE_CHECKOUT'), pilotKey=env('PHONICS_LIVE_PILOT_CODE'), ownerEmail=env('PHONICS_LIVE_PILOT_EMAIL')?.trim().toLowerCase();
  const pilotConfigured=mode==='pilot'&&HEX.test(pilotKey??'')&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(ownerEmail??'')&&ownerEmail.length<=254;
  const authorizedPilot=pilotConfigured&&matchHex(cookie(req,PILOT),pilotTicket(secret,pilotKey));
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
  const verify=async(id)=>{const {s,pi}=await getPayment(id);const terms=await loadTerms(s?.metadata?.terms_digest);return {s,pi,paid:captureDecision(s,pi,terms)==='deliver'};};
  try{
   if(action==='status'&&req.method==='GET')return json({ready:env('PHONICS_LIVE_CHECKOUT')==='enabled'&&env('PHONICS_LIVE_TAX_READY')==='GB'&&!!sellerDetails(env)});
   if(action==='pilot'){
    if(!pilotConfigured)return fail(404);
    if(req.method==='GET')return page('Private First Sounds test','<h1>Private First Sounds test</h1><p>This private test uses a real £2.24 payment.</p><form method="post"><label>Access code <input name="code" type="password" required autocomplete="off" maxlength="64"></label><button>Continue</button></form>');
    if(req.method!=='POST'||req.headers.get('origin')!==ORIGIN||!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))return fail(403);
    const raw=await req.text();
    if(raw.length>80||!matchHex(new URLSearchParams(raw).get('code'),pilotKey))return fail(403);
    return direct(ROUTE+'?action=review',setCookie(PILOT,pilotTicket(secret,pilotKey),1800));
   }
   if(action==='webhook'){
    const wk=await processSignedEvent({request:req,key:hook,getPayment,loadTerms,now,
     validatePilot:s=>s?.metadata?.release_mode==='pilot'?!!ownerEmail&&s.customer_details?.email?.toLowerCase()===ownerEmail:mode!=='pilot',
     capture:(id,n,k)=>stripe('payment_intents/'+id+'/capture',new URLSearchParams({amount_to_capture:String(n)}),k),
     cancel:(id,k)=>stripe('payment_intents/'+id+'/cancel',new URLSearchParams({cancellation_reason:'requested_by_customer'}),k),
     makeDelivery:(s,terms)=>deliverOrder({s,terms,secret,emailKey,store:store.outbox,fetcher,now})});
    return json({result:wk.result},wk.status);
   }
   if(action==='review'||action==='terms'||action==='start'){
    const seller=sellerDetails(env), terms=saveableTerms(seller), review=reviewMarkup(seller);
    const browse=(mode==='enabled'||authorizedPilot)&&env('PHONICS_LIVE_TAX_READY')==='GB'&&seller&&review;
    if(!browse)return fail();
    if(action==='review'&&req.method==='GET'){
     const token=rand(), seconds=Math.floor(now()/1000)+900;
     const signature=formKey(secret,token,seconds,review.digest);
     const form='<form method="post" action="'+ROUTE+'?action=start"><input type="hidden" name="csrf" value="'+seconds+'.'+signature+'">';
     return page('First Sounds checkout',review.html.replace('<form method="post">',form),200,null,{'Set-Cookie':setCookie(FORM,token,900)});
    }
    if(action==='terms'&&req.method==='GET')return response(terms,200,{'Content-Type':'text/plain; charset=utf-8','Content-Disposition':'attachment; filename="First-Sounds-purchase-terms.txt"'});
    if(action!=='start'||req.method!=='POST'||req.headers.get('origin')!==ORIGIN||!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))return beforePayment(403,true);
    const raw=await req.text();if(raw.length>300)return fail(400);
    const form=new URLSearchParams(raw), token=cookie(req,FORM);
    const csrf=form.get('csrf')?.match(/^(\d{10})\.([a-f0-9]{64})$/);
    const sec=Math.floor(now()/1000);
    if(!HEX.test(token??'')||!csrf||Number(csrf[1])<sec||Number(csrf[1])>sec+900||
       !timingSafeEqual(Buffer.from(csrf[2]),Buffer.from(formKey(secret,token,csrf[1],review.digest))))return beforePayment(403,true);
    const consent=consentMetadata(form,now);
    if(!consent)return page('Consent required','<h1>Confirm instant delivery before paying</h1><p>No payment was taken. <a href="'+ROUTE+'?action=review">Return to checkout</a>.</p>',400);
    const [p,asset]=await Promise.all([stripe('prices/'+PRICE_ID),store.readPdf(FILE)]);
    const bytes=asset?new Uint8Array(asset):null;
    if(!checkoutReady({env,pilotAuthorized:authorizedPilot,origin:url.origin,price:p,asset:bytes&&{size:bytes.length,sha256:digest(bytes)},deliveryReady:true}))return beforePayment();
    await store.saveTerms(review.digest,terms);
    const acceptedAt=await store.recordConsent(digest(token),consent.instant_download_at);
    const args=new URLSearchParams({
     mode:'payment','line_items[0][price]':PRICE_ID,'line_items[0][quantity]':'1','allowed_payment_method_types[0]':'card',
     'payment_intent_data[capture_method]':'manual',billing_address_collection:'required',
     'metadata[sku]':SKU,'metadata[browser_hash]':digest(token),'metadata[asset_sha256]':PDF_SHA256,'metadata[terms_digest]':review.digest,
     'metadata[terms_version]':consent.terms_version,'metadata[instant_download]':'yes','metadata[instant_download_at]':acceptedAt,
     success_url:ORIGIN+ROUTE+'?action=receipt&session_id={CHECKOUT_SESSION_ID}',cancel_url:ORIGIN+ROUTE+'?action=review',
     expires_at:String(Number(csrf[1])+2700)});
    if(authorizedPilot){
     args.set('customer_email',ownerEmail);
     args.set('metadata[release_mode]','pilot');
    }
    const res=await stripe('checkout/sessions',args,'checkout-'+token);
    const target=new URL(res.url);
    if(res.livemode!==true||!VALID_ID.test(res.id??'')||target.origin!=='https://checkout.stripe.com'||target.username||target.password||res.payment_method_types?.length!==1||res.payment_method_types[0]!=='card')return beforePayment();
    return direct(target.href,setCookie(BROWSER,token,3600));
   }
   if(action==='recover'&&req.method==='GET'){
    const nonce=rand();const script="const token=location.hash.slice(1);history.replaceState(null,'',location.pathname+location.search);if(token){document.querySelector('[name=proof]').value=token;document.querySelector('button').hidden=false;}else{document.getElementById('broken').hidden=false;}";
    return page('Open your order','<h1>Open your First Sounds order</h1><form method="post" action="'+ROUTE+'?action=recover"><input name="proof" type="hidden"><button hidden>Open my order</button></form><p id="broken" hidden>This link is incomplete. Reopen it from your order email.</p><noscript>This page needs JavaScript to open your private link.</noscript><script nonce="'+nonce+'">'+script+'</script>',200,nonce);
   }
   if(action==='recover'&&req.method==='POST'){
    if(req.headers.get('origin')!==ORIGIN||!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))return fail(403);
    const raw=await req.text();if(raw.length>380)return fail(400);
    const proof=new URLSearchParams(raw).get('proof');
    const id=recoverId(proof,secret,now());
    if(!id||!(await verify(id)).paid)return fail(403);
    return direct(ROUTE+'?action=receipt&session_id='+id,setCookie(RECOVERY,proof,1800));
   }
   if(!['receipt','download'].includes(action)||!['GET','HEAD'].includes(req.method))return fail(404);
   const id=url.searchParams.get('session_id'), browser=cookie(req,BROWSER), recovered=recoverId(cookie(req,RECOVERY),secret,now())===id;
   if(!VALID_ID.test(id??'')||(!recovered&&!HEX.test(browser??'')))return fail(403);
   const val=await verify(id),s=val.s;
   if(!s||(!recovered&&s.metadata?.browser_hash!==digest(browser)))return fail(403);
   if(!val.paid){
    if(action==='receipt'&&s.customer_details?.address?.country!=='GB')return page('UK checkout only','<h1>UK checkout only</h1><p>We can’t accept this order. Any temporary card authorisation will be released.</p>',409);
    if(action==='receipt')return page('Order being checked','<h1>We’re checking your payment</h1><p>Don’t pay again. Check your email shortly or refresh this page.</p>',202);
    return fail(403);
   }
   const notice=await store.outbox.read(noticeKey(id));
   if(notice?.value?.state!=='accepted')return page('Order confirmed','<h1>Payment confirmed</h1><p>We’re preparing your order email. If it doesn’t arrive, contact <a href="mailto:'+SUPPORT+'">'+SUPPORT+'</a>. You don’t need to pay again.</p>',202);
   if(action==='receipt')return page('Order confirmed','<h1>Payment confirmed</h1><p>We’ve sent your order email.</p><p><a href="'+ROUTE+'?action=download&amp;session_id='+id+'" download>Download First Sounds (PDF)</a></p>');
   const file=await store.readPdf(FILE);
   if(!file)return fail();
   const bytes=new Uint8Array(file);
   if(digest(bytes)!==PDF_SHA256)return fail();
   return pdf(req,bytes);
  }catch{return action==='start'?beforePayment():fail();}
 };
}
