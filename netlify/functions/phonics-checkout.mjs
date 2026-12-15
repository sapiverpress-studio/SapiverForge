import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const config = {path: '/api/phonics-checkout'};
const ROUTE = '/api/phonics-checkout';
const PRODUCT = 'hen-bea-first-sounds-a4-v1';
const COOKIE = '__Host-sapiver_phonics_test';
const MAX_AGE = 3600;
const RECOVERY_COOKIE='__Host-sapiver_phonics_recovery';
const RECOVERY_AGE=7*86400;
const SESSION=/^cs_test_[A-Za-z0-9_]{10,200}$/;
const EMAIL=/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9.-]{1,180}\.[A-Za-z]{2,63}$/;
const SUBJECT='Your Hen & Bea First Sounds pack (test order)';
const sign=(key,data)=>createHmac('sha256',key).update(data).digest('hex');
const baseHeaders = {'Cache-Control':'private, no-store', 'Referrer-Policy':'no-referrer', 'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
const hash = v => createHash('sha256').update(v).digest('hex');
const eq = (a,b) => typeof a==='string' && typeof b==='string' && a.length===b.length && timingSafeEqual(Buffer.from(a),Buffer.from(b));
const json = (value, status=200) => new Response(JSON.stringify(value),{status,headers:{...baseHeaders,'Content-Type':'application/json; charset=UTF-8'}});
const page = (title, body, status=200, extra={}) => new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} | Sapiver Press</title><main><h1>${title}</h1>${body}<p><a href="/shop/phonics/">Back to First Sounds</a></p></main></html>`,{status,headers:{...baseHeaders,'Referrer-Policy':'same-origin',...(extra.scriptNonce?{}:extra),'Content-Type':'text/html; charset=UTF-8','Content-Security-Policy':"default-src 'none'; form-action 'self' https://checkout.stripe.com; frame-ancestors 'none'; base-uri 'none'"+(extra.scriptNonce?"; script-src 'nonce-"+extra.scriptNonce+"'":"" )}});
const cookie = (req,name=COOKIE) => (req.headers.get('cookie')||'').split(/;\s*/).find(v=>v.startsWith(name+'='))?.slice(name.length+1);
const usable = (v,rx) => typeof v==='string' && rx.test(v);
const sameOrigin = (req,url) => req.headers.get('origin')===url.origin;
const getSettings = env => {
 const key=env('STRIPE_PHONICS_TEST_KEY');
 const price=env('STRIPE_PHONICS_TEST_PRICE');
 const origin=env('PHONICS_TEST_ORIGIN');
 const file=env('PHONICS_TEST_BLOB_KEY');
 const access=env('PHONICS_TEST_ACCESS_HASH');
 if(env('PHONICS_TEST_GATED_CHECKOUT')!=='true' || !usable(access,/^[a-f0-9]{64}$/) || !usable(key,/^(?:sk|rk)_test_[a-zA-Z0-9]+$/) || !usable(price,/^price_[a-zA-Z0-9]+$/) || !usable(file,/^first-sounds-[a-f0-9]{64}\.pdf$/) || !usable(origin,/^https:\/\/[a-z0-9.-]+(?::[0-9]+)?$/)) return null;
 return {key,price,origin,file,access};
};
async function stripe(fetcher,key,path,params,idempotencyKey){
 const headers = {Authorization:'Bearer '+key,Accept:'application/json'};
 if(params) headers['Content-Type']='application/x-www-form-urlencoded';
 if(idempotencyKey) headers['Idempotency-Key']=idempotencyKey;
 const res=await fetcher('https://api.stripe.com/v1/'+path,{method:params?'POST':'GET',headers,body:params,redirect:'error',signal:AbortSignal.timeout(7000)});
 if(!res.ok){
  const detail=(await res.json().catch(()=>null))?.error;
  const safe=v=>typeof v==='string'&&/^[a-zA-Z0-9_\[\]]{1,50}$/.test(v)?v:'other';
  const action=path.startsWith('prices/')?'price':path==='checkout/sessions'?'start':path.startsWith('payment_intents/')?'payment':'session';
  throw Object.assign(Error('Payment service unavailable'),{stage:'stripe-'+action+'-'+res.status+'-'+safe(detail?.code)+'-'+safe(detail?.param)});
 }
 return res.json();
}

// Use an authenticated, retryable GET for browser download managers.
function pdfResponse(req, bytes, digest){
 const size=bytes.byteLength;
 const tag='"'+digest+'"';
 const headers={...baseHeaders,'Cache-Control':'private, no-store, no-transform','Content-Type':'application/pdf',
  'Content-Disposition':'attachment; filename="Hen-and-Bea-First-Sounds-A4.pdf"',
  'Accept-Ranges':'bytes',ETag:tag};
 const range=req.method==='GET'&&req.headers.get('range');
 const ifRange=req.headers.get('if-range');
 const m=range&&(!ifRange||ifRange===tag)?/^bytes=(\d*)-(\d*)$/i.exec(range):null;
 let start=0,end=size-1,status=200;
 if(m&&(m[1]||m[2])){
  const low=Number(m[1]), high=Number(m[2]);
  start=m[1]?low:Math.max(0,size-high);
  end=m[1]&&m[2]?Math.min(high,size-1):size-1;
  if(start>=size||start>end){
   return new Response(null,{status:416,headers:{...headers,'Content-Range':'bytes */'+size,'Content-Length':'0'}});
  }
  status=206;
  headers['Content-Range']='bytes '+start+'-'+end+'/'+size;
 }
 headers['Content-Length']=String(end-start+1);
 const body=req.method==='HEAD'?null:new Blob([bytes.subarray(start,end+1)]).stream();
 return new Response(body,{status,headers});
}


function mailLink(settings,s,key){
 if(!usable(key,/^[a-f0-9]{64}$/)||!Number.isSafeInteger(s.created))return null;
 const exp=s.created+RECOVERY_AGE;
 const body=s.id+'.'+exp;
 const token=body+'.'+sign(key,'sapiver-phonics-test/v1\n'+settings.origin+'\n'+settings.file+'\n'+body);
 return settings.origin+ROUTE+'?action=recover#'+token;
}
function emailBody(link){
 return 'Thanks for trying Hen & Bea: First Sounds. This was a test order and no money was taken.\n\nDownload your 25-page A4 PDF: '+link+'\n\nThis private link works for seven days from checkout.\n\nSapiver Press';
}
function emailHtml(link){
 const href=link.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;padding:24px;background:#fff;color:#252124;font-family:Arial,sans-serif;font-size:16px;line-height:1.55">
 <div style="max-width:520px;margin:0 auto">
 <p>Thanks for trying Hen &amp; Bea: First Sounds. This was a test order and no money was taken.</p>
 <p>Your 25-page A4 PDF is ready.</p>
 <p style="margin:24px 0"><a href="${href}" style="display:inline-block;background:#315749;color:#fff;padding:13px 20px;border-radius:8px;font-weight:bold;text-decoration:underline">Download First Sounds (PDF)</a></p>
 <p>This private link works for seven days from checkout.</p>
 <p>Sapiver Press</p>
 </div></body></html>`;
}
function recoveryToken(token,settings,key,now){
 if(!usable(key,/^[a-f0-9]{64}$/)||typeof token!=='string')return null;
 const [id,exp,tag,...rest]=token.split('.');
 if(rest.length||!usable(id,SESSION)||!usable(exp,/^\d{10}$/)||!usable(tag,/^[a-f0-9]{64}$/))return null;
 const seconds=Math.floor(now()/1000);
 if(Number(exp)<=seconds||Number(exp)>seconds+RECOVERY_AGE)return null;
 const want=sign(key,'sapiver-phonics-test/v1\n'+settings.origin+'\n'+settings.file+'\n'+id+'.'+exp);
 return eq(tag,want)?id:null;
}
function webhookSigned(req,raw,key,now){
 if(!usable(key,/^whsec_[A-Za-z0-9]{16,240}$/))return false;
 const fields=(req.headers.get('stripe-signature')||'').split(',');
 const timestamps=fields.filter(x=>x.startsWith('t='));
 if(timestamps.length!==1||!/^t=\d{10}$/.test(timestamps[0]))return false;
 const stamp=timestamps[0].slice(2);
 if(Math.abs(Math.floor(now()/1000)-Number(stamp))>300)return false;
 const expected=sign(key,stamp+'.'+raw);
 return fields.some(x=>x.startsWith('v1=')&&usable(x.slice(3),/^[0-9a-f]{64}$/)&&eq(x.slice(3),expected));
}
function receiptLanding(){
 const n=randomBytes(18).toString('base64url');
 const js=`const v=location.hash.slice(1);history.replaceState(null,'',location.pathname+location.search);if(/^[A-Za-z0-9_.]{20,290}$/.test(v)){document.getElementById('proof').value=v;document.getElementById('download').hidden=false;}else{document.getElementById('invalid').hidden=false;}`;
 return page('Get your First Sounds pack',`<p>No payment is needed to download again.</p><form method="post" action="${ROUTE}"><input type="hidden" name="action" value="recover"><input id="proof" name="proof" type="hidden"><button id="download" hidden>Open my order</button></form><p id="invalid" hidden>This link is incomplete. Open it again from your order email.</p><noscript>This link needs JavaScript. Enable it and open the link again.</noscript><script nonce="${n}">${js}</script>`,200,{scriptNonce:n});
}
async function verifiedOrder(fetcher,settings,id,proof,requireBrowser=false){
 if(!usable(id,SESSION))return null;
 const s=await stripe(fetcher,settings.key,'checkout/sessions/'+id);
 if(s.id!==id || s.livemode!==false || s.status!=='complete' || s.mode!=='payment' || s.payment_status!=='paid' ||
    s.currency!=='gbp' || s.amount_total!==224 || s.metadata?.product!==PRODUCT || s.metadata?.asset!==settings.file ||
    !usable(s.metadata?.browser,/^[a-f0-9]{64}$/) || (requireBrowser&&!eq(s.metadata.browser,hash(proof))) ||
    !usable(s.payment_intent,/^pi_[a-zA-Z0-9]+$/))return null;
 const p=await stripe(fetcher,settings.key,'payment_intents/'+s.payment_intent+'?expand%5B%5D=latest_charge');
 if(p.livemode!==false || p.status!=='succeeded' || p.currency!=='gbp' || p.amount_received!==224 ||
    p.latest_charge?.paid!==true || p.latest_charge?.amount_refunded!==0 || p.latest_charge?.disputed!==false)return null;
 return s;
}
async function orderWebhook({req,url,settings,env,fetcher,claimNotice,now}){
 if(req.method!=='POST')return json({error:'Method not allowed'},405);
 const hook=env('PHONICS_TEST_STRIPE_WEBHOOK_SECRET');
 if(!usable(hook,/^whsec_[A-Za-z0-9]{16,240}$/))return json({error:'Webhook is disabled'},503);
 const length=Number(req.headers.get('content-length')||0);
 if(length>256_000)return json({error:'Payload too large'},413);
 const raw=await req.text();
 if(raw.length>256_000)return json({error:'Payload too large'},413);
 if(!webhookSigned(req,raw,hook,now))return json({error:'Invalid signature'},400);
 let event;
 try{event=JSON.parse(raw);}catch{return json({error:'Invalid event'},400);}
 if(event?.livemode!==false||!['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type))return json({received:true,ignored:true});
 const o=event.data?.object;
 if(o?.livemode!==false||o.metadata?.product!==PRODUCT||!usable(o.id,SESSION)||o.payment_status!=='paid')return json({received:true,ignored:true});
 const s=await verifiedOrder(fetcher,settings,o.id);
 if(!s)return json({received:true,ignored:true});
 const address=s.customer_details?.email;
 const allow=env('PHONICS_TEST_EMAIL_TO');
 const sender=env('PHONICS_TEST_EMAIL_FROM');
 const api=env('MAILERSEND_API_KEY');
 const mode=env('PHONICS_TEST_EMAIL_MODE');
 const link=mailLink(settings,s,env('PHONICS_TEST_RECOVERY_KEY'));
 if(!usable(address,EMAIL)||!usable(allow,EMAIL)||address.toLowerCase()!==allow.toLowerCase())return json({received:true,ignored:true});
 if(!link||s.created+RECOVERY_AGE<=Math.floor(now()/1000)||!usable(sender,EMAIL)||!api||mode!=='approved-owner-test')return json({error:'Email delivery is disabled'},503);
 // One immutable, address-free duplicate-suppression marker per order per mode.
 // An ambiguous provider failure must be investigated; do not blindly resend.
 const claimed=await claimNotice(hash(mode+'\n'+s.id));
 if(!claimed)return json({received:true,duplicate:true});
 const response=await fetcher('https://api.mailersend.com/v1/email',{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
  headers:{Authorization:'Bearer '+api,'Content-Type':'application/json',Accept:'application/json'},
  body:JSON.stringify({from:{name:'Sapiver Press',email:sender},to:[{email:address}],subject:SUBJECT,
   text:emailBody(link),html:emailHtml(link),settings:{track_clicks:false,track_opens:false,track_content:false}})});
 if(response.status!==202||!response.headers.get('x-message-id')||response.headers.get('x-send-paused')==='true'
   ||(await response.text()).trim())return json({error:'Provider did not acknowledge delivery'},502);
 return json({received:true,providerAccepted:true,sandbox:false});
}

export function checkoutHandler({env,fetcher=fetch,openFile,claimNotice=async()=>false,now=()=>Date.now(),nonce=()=>randomBytes(32).toString('hex')}){
 return async req=>{
  const url=new URL(req.url);
  const settings=getSettings(env);
  const ready=settings?.origin===url.origin;
  if(req.method==='GET' && url.searchParams.get('action')==='status') return json({ready:!!ready,mode:'test'});
  if(!ready) return page('Checkout is not open','<p>No payment was taken.</p>',503);
  if(req.method==='GET' && url.searchParams.get('action')==='access') return page('Test checkout for First Sounds', `<p>£2.24 in Stripe test mode. No real payment will be taken.</p><form method="post" action="${ROUTE}"><input type="hidden" name="action" value="start"><p><label for="test-code">Test access code</label><br><input id="test-code" name="test_code" type="password" required maxlength="40" spellcheck="false" autocapitalize="none" autocomplete="off"></p><button>Continue to Stripe test checkout</button></form>`);
  const err=(stage='not-available')=>page('Checkout unavailable','<p>We could not complete this test. Please try again from the shop.</p>',502,{'X-Sapiver-Sandbox-Stage':stage});
  try{
   if(url.searchParams.get('action')==='webhook')return await orderWebhook({req,url,settings,env,fetcher,claimNotice,now});
   const recoveryKey=env('PHONICS_TEST_RECOVERY_KEY');
   if(req.method==='GET'&&url.searchParams.get('action')==='recover')return receiptLanding();
   if(req.method==='POST' && !sameOrigin(req,url)) return page('Request not allowed','',403);
   let form;
   const sessionID=url.searchParams.get('session_id');
   if(req.method==='POST'){
    if(!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) return json({error:'Unsupported input'},415);
    const input=await req.text();
    if(input.length>512) return json({error:'Input too large'},413);
    form=new URLSearchParams(input);
   }
   if(form?.get('action')==='recover'){
    const token=form.get('proof');
    const id=recoveryToken(token,settings,recoveryKey,now);
    if(!id||!await verifiedOrder(fetcher,settings,id))return page('Download not available','<p>This order link is invalid, expired or no longer active.</p>',403);
    return new Response(null,{status:303,headers:{...baseHeaders,Location:ROUTE+'?session_id='+id,
      'Set-Cookie':RECOVERY_COOKIE+'='+token+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=1800'}});
   }
   if(form?.get('action')==='start'){
    const accessCode=(form.get('test_code')||'').replace(/[\s-]/g,'').toLowerCase();
    if(!usable(accessCode,/^[a-f0-9]{24}$/) || !eq(settings.access,hash(accessCode))) return page('Test access required','<p>Check the access code and try again.</p><p><a href="?action=access">Enter test access code</a></p>',403);
    const asset=await openFile(settings.file,{metadataOnly:true});
    if(!asset) return page('The test download is not ready','<p>No payment was taken.</p>',503);
    const price=await stripe(fetcher,settings.key,'prices/'+settings.price);
    if(price?.livemode!==false || price.active!==true || price.currency!=='gbp' || price.unit_amount!==224 || price.type!=='one_time') return err('wrong-test-price');
    const secret=nonce();
    const session=await stripe(fetcher,settings.key,'checkout/sessions',new URLSearchParams({
     mode:'payment','line_items[0][price]':settings.price,'line_items[0][quantity]':'1','metadata[product]':PRODUCT,'metadata[browser]':hash(secret),'metadata[asset]':settings.file,
     success_url:settings.origin+ROUTE+'?session_id={CHECKOUT_SESSION_ID}',cancel_url:settings.origin+'/shop/phonics/',expires_at:String(Math.floor(now()/1000)+MAX_AGE-30)
    }),'first-sounds-'+secret);
    if(typeof session?.url!=='string')return err('missing-test-url');
    const next=new URL(session.url);
    if(session.livemode!==false) return err('not-test-checkout-session');
    if(next.origin!=='https://checkout.stripe.com'||next.username||next.password) return err('unexpected-checkout-host-'+(next.hostname.match(/^[a-zA-Z0-9.\-]{1,60}$/)?.[0]||'other'));
    return new Response(null,{status:303,headers:{...baseHeaders,Location:next.href,'Set-Cookie':COOKIE+'='+secret+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+MAX_AGE}});
   }
   const action=url.searchParams.get('action');
   const download=(['GET','HEAD'].includes(req.method)&&action==='download')||form?.get('action')==='download';
   if(!(req.method==='GET'&&sessionID) && !download) return json({error:'Unknown action'},400);
   const id=form?.get('session_id')||sessionID;
   const proof=cookie(req);
   const restored=!!id&&recoveryToken(cookie(req,RECOVERY_COOKIE),settings,recoveryKey,now)===id;
   if(!usable(id,SESSION)||(!restored&&!usable(proof,/^[a-f0-9]{64}$/)))return page('Download not available','<p>Open the confirmation in the browser used for checkout.</p>',403);
   const s=await verifiedOrder(fetcher,settings,id,proof,!restored);
   if(!s)return page('Download not available','<p>This test order could not be verified for this browser.</p>',403);
   const draftLink=!restored&&usable(s.customer_details?.email,EMAIL)?mailLink(settings,s,recoveryKey):null;
   if(!download) return page('Test payment confirmed',`<p>No real payment was taken.</p><p><a href="${ROUTE}?action=download&amp;session_id=${id}" download="Hen-and-Bea-First-Sounds-A4.pdf" referrerpolicy="no-referrer">Download First Sounds (PDF)</a></p><p>If the download was interrupted, try this link again in the same browser. You do not need to check out again.</p>`+
    (draftLink ? `<p><a href="${draftLink}" rel="noreferrer">Try the order-email download link (test)</a></p><p>This previews the link a buyer would get. It does not send an email.</p>`:''));
   const file=await openFile(settings.file,{metadataOnly:false});
   if(!file?.data) return err('missing-pdf');
   const bytes=new Uint8Array(file.data);
   const digest=settings.file.slice('first-sounds-'.length,-'.pdf'.length);
   if(!bytes.length||hash(bytes)!==digest) return err('invalid-pdf');
   return pdfResponse(req,bytes,digest);
  } catch (error) { return err(error?.stage||'runtime'); }
 };
}
const runtime = checkoutHandler({
 env:name=>globalThis.Netlify?.env?.get(name)??process.env[name],
 claimNotice:async key=>{
  const {getStore}=await import('@netlify/blobs');
  const store=getStore({name:'phonics-test-delivery-markers',consistency:'strong'});
  return (await store.set(key,'attempted',{onlyIfNew:true})).modified;
 },
 openFile:async(key,options)=>{
  const {getStore}=await import('@netlify/blobs');
  const store=getStore({name:'private-phonics-downloads',consistency:'strong'});
  if(options.metadataOnly) return store.getMetadata(key);
  return store.getWithMetadata(key,{type:'arrayBuffer'});
 }
});
export default runtime;

