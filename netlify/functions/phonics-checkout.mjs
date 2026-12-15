import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const config = {path: '/api/phonics-checkout'};
const ROUTE = '/api/phonics-checkout';
const PRODUCT = 'hen-bea-first-sounds-a4-v1';
const COOKIE = '__Host-sapiver_phonics_test';
const MAX_AGE = 3600;
const baseHeaders = {'Cache-Control':'private, no-store', 'Referrer-Policy':'no-referrer', 'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
const hash = v => createHash('sha256').update(v).digest('hex');
const eq = (a,b) => typeof a==='string' && typeof b==='string' && a.length===b.length && timingSafeEqual(Buffer.from(a),Buffer.from(b));
const json = (value, status=200) => new Response(JSON.stringify(value),{status,headers:{...baseHeaders,'Content-Type':'application/json; charset=UTF-8'}});
const page = (title, body, status=200, extra={}) => new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} | Sapiver Press</title><main><h1>${title}</h1>${body}<p><a href="/shop/phonics/">Back to First Sounds</a></p></main></html>`,{status,headers:{...baseHeaders,'Referrer-Policy':'same-origin',...extra,'Content-Type':'text/html; charset=UTF-8','Content-Security-Policy':"default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});
const cookie = req => (req.headers.get('cookie')||'').split(/;\s*/).find(v=>v.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);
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
export function checkoutHandler({env,fetcher=fetch,openFile,now=()=>Date.now(),nonce=()=>randomBytes(32).toString('hex')}){
 return async req=>{
  const url=new URL(req.url);
  const settings=getSettings(env);
  const ready=settings?.origin===url.origin;
  if(req.method==='GET' && url.searchParams.get('action')==='status') return json({ready:!!ready,mode:'test'});
  if(!ready) return page('Checkout is not open','<p>No payment was taken.</p>',503);
  if(req.method==='GET' && url.searchParams.get('action')==='access') return page('Test checkout for First Sounds', `<p>£2.24 in Stripe test mode. No real payment will be taken.</p><form method="post" action="${ROUTE}"><input type="hidden" name="action" value="start"><p><label for="test-code">Test access code</label><br><input id="test-code" name="test_code" type="password" required maxlength="40" spellcheck="false" autocapitalize="none" autocomplete="off"></p><button>Continue to Stripe test checkout</button></form>`);
  const err=(stage='not-available')=>page('Checkout unavailable','<p>We could not complete this test. Please try again from the shop.</p>',502,{'X-Sapiver-Sandbox-Stage':stage});
  try{
   if(req.method==='POST' && !sameOrigin(req,url)) return page('Request not allowed','',403);
   let form;
   const sessionID=url.searchParams.get('session_id');
   if(req.method==='POST'){
    if(!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) return json({error:'Unsupported input'},415);
    const input=await req.text();
    if(input.length>512) return json({error:'Input too large'},413);
    form=new URLSearchParams(input);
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
    if(!/^\/(?:c\/)?pay\//.test(next.pathname)) return err('unexpected-checkout-route-'+(next.pathname.split('/')[1]?.match(/^[a-zA-Z0-9_-]{1,16}$/)?.[0]||'other'));
    return new Response(null,{status:303,headers:{...baseHeaders,Location:next.href,'Set-Cookie':COOKIE+'='+secret+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+MAX_AGE}});
   }
   if(!(req.method==='GET'&&sessionID) && form?.get('action')!=='download') return json({error:'Unknown action'},400);
   const id=form?.get('session_id')||sessionID;
   const proof=cookie(req);
   if(!usable(id,/^cs_test_[a-zA-Z0-9_]{10,200}$/) || !usable(proof,/^[a-f0-9]{64}$/)) return page('Download not available','<p>Open the confirmation in the browser used for checkout.</p>',403);
   const s=await stripe(fetcher,settings.key,'checkout/sessions/'+id);
   if(s.id!==id || s.livemode!==false || s.status!=='complete' || s.mode!=='payment' || s.payment_status!=='paid' ||
    s.currency!=='gbp' || s.amount_total!==224 || s.metadata?.product!==PRODUCT || s.metadata?.asset!==settings.file ||
    !usable(s.metadata?.browser,/^[a-f0-9]{64}$/) || !eq(s.metadata.browser,hash(proof)) ||
    !usable(s.payment_intent,/^pi_[a-zA-Z0-9]+$/)) return page('Download not available','<p>This test order isn’t confirmed for this browser.</p>',403);
   const p=await stripe(fetcher,settings.key,'payment_intents/'+s.payment_intent+'?expand%5B%5D=latest_charge');
   if(p.livemode!==false || p.status!=='succeeded' || p.currency!=='gbp' || p.amount_received!==224 ||
    p.latest_charge?.paid!==true || p.latest_charge?.amount_refunded!==0 || p.latest_charge?.disputed!==false) return page('Download not available','<p>This test payment could not be verified.</p>',403);
   if(req.method==='GET') return page('Test payment confirmed',`<p>No real payment was taken.</p><form method="post" action="${ROUTE}"><input type="hidden" name="action" value="download"><input type="hidden" name="session_id" value="${id}"><button>Download First Sounds (PDF)</button></form>`);
   const file=await openFile(settings.file,{metadataOnly:false});
   if(!file?.data) return err();
   return new Response(file.data,{headers:{...baseHeaders,'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="Hen-and-Bea-First-Sounds-A4.pdf"'}});
  } catch (error) { return err(error?.stage||'runtime'); }
 };
}
const runtime = checkoutHandler({
 env:name=>globalThis.Netlify?.env?.get(name)??process.env[name],
 openFile:async(key,options)=>{
  const {getStore}=await import('@netlify/blobs');
  const store=getStore({name:'private-phonics-downloads',consistency:'strong'});
  if(options.metadataOnly) return store.getMetadata(key);
  return store.getWithMetadata(key,{type:'stream'});
 }
});
export default runtime;
