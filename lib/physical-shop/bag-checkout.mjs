import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {BAG,bagAddress,bagEstimateRequest} from './allthe-library-bag.mjs';
import {ORIGIN, sellerDetails} from '../phonics-live/seller-policy.mjs';
import {CRAFT_BOX_CONSENT,readCraftBoxConsent} from './craft-box-receipt.mjs';

export const BAG_URL='/shop/merch/library-bag/';
export const CHECKOUT='/api/library-bag';
const COOKIE='__Host-hb_bag';
const TOKEN=/^[a-f0-9]{64}$/;
const STRIPE_ID=/^cs_live_[A-Za-z0-9]{12,160}$/;
const termsVersion='hb-physical-2026-12-17-v2';
const escape = v => String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer',
  'Content-Security-Policy':"default-src 'none'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self';"};
const page=(title,body,status=200,extra={})=>new Response(
 '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+escape(title)+'</title><link rel="stylesheet" href="/shop/phonics/checkout.css"><main><h1>'+escape(title)+'</h1>'+body+'</main>',{status,headers:{...headers,'Content-Type':'text/html; charset=utf-8',...extra}});
const cookie=(req)=>req.headers.get('cookie')?.split(/;\s*/).find(c=>c.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);
const proof=(secret,key)=>createHmac('sha256',secret).update(key+' '+termsVersion).digest('hex');
const eq=(a,b)=>TOKEN.test(a??'')&&TOKEN.test(b??'')&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const fail=(msg,status=503)=>page('Library Bag checkout', '<p>'+escape(msg)+'</p><p><a href="'+BAG_URL+'">Back to the bag</a></p>',status);
const validStripePrice=(p,price)=>p?.id===price&&p?.active===true&&p?.livemode===true&&p?.type==='one_time'&&!p.recurring&&!p.custom_unit_amount&&p.unit_amount===BAG.pence&&p.currency==='gbp';
const checkoutAddress=form=>({name:form.get('name'),address:{line1:form.get('line1'),line2:form.get('line2'),city:form.get('city'),postal_code:form.get('postcode'),country:'GB'}});
const readField=(name,label,autocomplete,required=true)=>'<p><label>'+label+' <input autocomplete="'+autocomplete+'" name="'+name+'" maxlength="100"'+(required?' required':'')+'></label></p>';
export function termsOfBag(seller){
 return [
 'One natural cotton Hen & Bea Colour Your Own Library Bag, 38 × 42 cm, short handles. Sponge clean only. Colouring pens not included.',
 '£19.99 total, standard tracked delivery included to eligible Great Britain mainland postcodes. Allow up to 12 working days from payment for printing and delivery. One-off card payment via Stripe.',
 'Changing your mind: Email support@sapiverpress.co.uk to cancel. You can do this before delivery or within 14 days after the bag arrives. If you already have the bag, send it back within 14 days of telling us. Please contact us for return instructions. You pay return postage for a change of mind. We will refund the price and any standard delivery charged within 14 days of getting the bag back or receiving proof you sent it. Your rights for faulty, damaged or misdescribed goods are separate.',
 'Cancellation form (optional): To Sapiver Press at the business address below or support@sapiverpress.co.uk. I give notice that I cancel my contract for the Hen & Bea Library Bag. Ordered on / received on: ___. Name: ___. Address: ___. Signature (only if sent on paper): ___. Date: ___.',
 'We use your details to fulfil and support your order. allthe receives the delivery details needed to print, pack and post the bag. Stripe handles payment, Netlify hosts the shop, and MailerSend sends order messages. Buying does not subscribe you to marketing.',
 'Seller details: '+seller.legalName+' trading as '+seller.tradingName+'. Business address: '+seller.address+'. Contact: '+seller.support+'.',
 ].join('\n\n');
}

export function bagCheckout({env, stripe, supplier, store, now=Date.now, random=()=>randomBytes(32).toString('hex')}){
 return async req=>{
  const u=new URL(req.url);
  if(u.origin!==ORIGIN)return new Response(null,{status:404});
  const seller=sellerDetails(env), secret=env('PHONICS_LIVE_RECOVERY_KEY'), price=env('STRIPE_LIBRARY_BAG_PRICE_ID');
  if(env('LIBRARY_BAG_CHECKOUT')!=='enabled'||!TOKEN.test(secret??'')||!seller||!/^price_[A-Za-z0-9]{8,160}$/.test(price??''))
   return fail('This bag is not available to buy yet.');
  try {
   if(u.searchParams.get('action')==='terms'&&req.method==='GET')
    return new Response(termsOfBag(seller),{headers:{...headers,'Content-Type':'text/plain; charset=utf-8'}});
   if(u.searchParams.get('action')==='return'&&req.method==='GET'){
    const key=cookie(req);
    const saved=TOKEN.test(key??'')&&await store.get(key);
    const id=u.searchParams.get('session_id');
    if(!STRIPE_ID.test(id??'')||saved?.stripeId!==id) return fail('Check your order in Stripe or contact shop support.',403);
    const session=await stripe('checkout/sessions/'+id);
    if(session.id!==id||session.payment_status!=='paid')return fail('Payment is not confirmed. Check your email before trying again.',409);
    return page('Thank you for your order','<p>Your payment is confirmed. Your bag will be printed to order.</p><p>If you need help, email support@sapiverpress.co.uk.</p><p><a href="/shop/">Back to the shop</a> · <a href="/shop/for-grown-ups/#colouring-pens">Keep shopping: Craft Box</a></p>');
   }
   if(req.method==='GET'){
    const key=random();
    return page('Order your Colour Your Own Library Bag',
     '<p><strong>£19.99 delivered</strong> · Natural cotton · 38 × 42 cm · One bag per checkout</p>'+
     '<p>Eligible mainland postcodes only. Allow up to 12 working days for printing and delivery.</p>'+
     '<details><summary>Delivery, returns and seller details</summary><p>'+escape(termsOfBag(seller)).replaceAll('\n','<br>')+'</p></details>'+
     '<p><a href="'+CHECKOUT+'?action=terms">Save the purchase terms</a></p><form method="post">'+
     '<input type="hidden" name="csrf" value="'+proof(secret,key)+'">'+readField('name','Full name','shipping name')+
     readField('line1','Address line 1','shipping address-line1')+readField('line2','Address line 2 (optional)','shipping address-line2',false)+
     readField('city','Town or city','shipping address-level2')+readField('postcode','Postcode','shipping postal-code')+
     '<p><label><input type="checkbox" name="craft_box" value="yes"> '+escape(CRAFT_BOX_CONSENT)+'</label></p>'+
     '<button type="submit">Continue to Stripe · £19.99</button></form>',
     200,{'Set-Cookie':COOKIE+'='+key+'; Path=/; Max-Age=5400; Secure; HttpOnly; SameSite=Lax'});
   }
   if(req.method!=='POST'||req.headers.get('origin')!==ORIGIN||!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))
    return fail('Open your order from the shop.',403);
   const raw=await req.text(),key=cookie(req);
   if(raw.length>1800||!TOKEN.test(key??''))return fail('Please reopen checkout.',403);
   const form=new URLSearchParams(raw);
   if(!eq(form.get('csrf'),proof(secret,key)))return fail('Please reopen checkout.',403);
   const info=checkoutAddress(form), address=bagAddress(info);
   if(!address)return fail('Choose a valid eligible mainland delivery address.',400);
   const found=await stripe('prices/'+price);
   if(!validStripePrice(found,price)||await supplier.estimate(bagEstimateRequest(address))===null)
    return fail('We can’t confirm delivery to that postcode right now. No payment was taken.');
   const booked=await store.reserve(key);
   if(!booked)return fail('This checkout was already started. Check the Stripe page before trying again.',409);
   const row={info,terms:termsOfBag(seller),termsVersion,createdAt:now(),craftBoxConsent:readCraftBoxConsent(form,now)};
   await store.save(key,row);
   const r=await stripe('checkout/sessions',new URLSearchParams({
    mode:'payment','line_items[0][price]':price,'line_items[0][quantity]':'1','allowed_payment_method_types[0]':'card',
    'metadata[sku]':BAG.sku,'metadata[bag_ref]':key,'metadata[terms_version]':termsVersion,
    billing_address_collection:'required',expires_at:String(Math.floor(now()/1000)+1900),
    success_url:ORIGIN+CHECKOUT+'?action=return&session_id={CHECKOUT_SESSION_ID}',
    cancel_url:ORIGIN+BAG_URL,
   }),'library-bag-'+key);
   if(!STRIPE_ID.test(r.id??'')||r.livemode!==true)return fail('Could not confirm the checkout. Contact shop support.');
   const target=new URL(r.url);
   if(target.origin!=='https://checkout.stripe.com'||target.username||target.password)return fail('Could not confirm payment link.');
   await store.save(key,{...row,stripeId:r.id});
   return new Response(null,{status:303,headers:{...headers,Location:target.href}});
  }catch{return fail('Checkout is temporarily unavailable. If you already paid, check your Stripe receipt before trying again.');}
 };
}
