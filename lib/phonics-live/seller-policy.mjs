import {createHash} from 'node:crypto';

export const PRICE_ID='price_1UmtTAGqWG2kPHFEYErFZMzS';
export const PRODUCT_ID='prod_VoWWwUzunCMy2n';
export const PDF_SHA256='83f25862a0a0c941766d2dbec37ef593374e9ba699d46ea8a1bbaa09a226f1cc';
export const TOTAL_PENCE=224;
export const ORIGIN='https://suite.sapiverpress.co.uk';
export const TERMS_VERSION='first-sounds-2026-12-15-v1';
export const CONSENT='I agree to receive my digital download straight away and understand that I lose my 14-day right to cancel once the download begins.';
export const SUPPORT='support@sapiverpress.co.uk';

const escape=value=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const required=(s,max)=>typeof s==='string'&&s.trim().length>0&&s.length<=max&&!/[\u0000-\u001f\u007f]/.test(s);

export function sellerDetails(env){
 const legalName=env('PHONICS_SELLER_LEGAL_NAME');
 const address=env('PHONICS_SELLER_PUBLIC_ADDRESS');
 if(!required(legalName,110)||!required(address,320)||!/[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/i.test(address))return null;
 return Object.freeze({legalName:legalName.trim(),address:address.trim(),tradingName:'Sapiver Press',support:SUPPORT});
}

export function checkoutReady({env,origin,price,asset,deliveryReady,pilotAuthorized=false}){
 const seller=sellerDetails(env);
 return !!((env('PHONICS_LIVE_CHECKOUT')==='enabled'||(env('PHONICS_LIVE_CHECKOUT')==='pilot'&&pilotAuthorized===true))&&origin===ORIGIN&&seller&&deliveryReady===true
  &&price?.id===PRICE_ID&&price.product===PRODUCT_ID&&price.livemode===true&&price.active===true
  &&price.unit_amount===TOTAL_PENCE&&price.currency==='gbp'&&price.type==='one_time'
  &&asset?.size===6226826&&asset.sha256===PDF_SHA256);
}

export function consentMetadata(form, now = Date.now){
 if(form.getAll('instant_download').length!==1||form.get('instant_download')!=='yes'||form.getAll('terms_version').length!==1||form.get('terms_version')!==TERMS_VERSION)return null;
 return {terms_version:TERMS_VERSION,instant_download:'yes',instant_download_at:new Date(now()).toISOString(),instant_download_text:CONSENT};
}

export function saveableTerms(seller){
 if(!seller)return null;
 return [
  'Hen & Bea: First Sounds | Direct shop purchase terms',
  `Seller: ${seller.legalName}, trading as ${seller.tradingName}`,
  `Business address: ${seller.address}`,
  `Customer support: ${seller.support}`,
  'Product: one printable 25-page A4 PDF. It is a digital download; no item will be posted. You need a PDF reader and, if you want a paper copy, an A4 printer.',
  'Total: £2.24 for one pack. Sapiver Press is not VAT registered, so no VAT is charged. There is no delivery charge and no subscription. Card payment is handled by Stripe. This checkout is for customers with a UK billing address. A temporary bank authorisation may appear while your payment is checked.',
  'Check your product and email address before paying. After the payment is confirmed, you can download the pack from the confirmation page. We also email your order confirmation and a private link that works for seven days.',
  'No change-of-mind refunds once your download has begun, if you agreed to immediate delivery and acknowledged that you would lose your 14-day right to cancel. If your download does not arrive, is faulty or is not as described, email support@sapiverpress.co.uk so we can help. This does not affect your statutory rights.',
  'Order privacy: Sapiver Press uses your order email, payment reference and checkout records to supply and support your order and keep required business records. Stripe handles your payment; Sapiver Press does not receive your full card details. MailerSend sends the order email, and Netlify hosts the shop. Buying this pack does not subscribe you to marketing. Our order emails do not track opens or clicks. Contact the support address above with a privacy request. You can also complain to the UK Information Commissioner’s Office at ico.org.uk.',
  `Terms version: ${TERMS_VERSION}`
 ].join('\n');
}

export function reviewMarkup(seller){
 const terms=saveableTerms(seller);
 if(!terms)return null;
 const digest=createHash('sha256').update(terms).digest('hex');
 return {digest,html:`<h1>First Sounds checkout</h1><p>25-page A4 PDF · <strong>£2.24 total</strong> · One-off payment</p><p>After paying, you can download your PDF straight away. We’ll email you a copy of the download link too.</p><details><summary>Seller details and purchase terms</summary><p>${escape(terms).replaceAll('\n','<br>')}</p></details><p><a href="?action=terms">Save a copy of these terms</a> · <a href="/shop/phonics/privacy/">Order privacy</a></p><form method="post"><input type="hidden" name="terms_version" value="${TERMS_VERSION}"><label><input type="checkbox" name="instant_download" value="yes" required> ${escape(CONSENT)}</label><p><button type="submit">Continue to secure payment · £2.24</button></p></form><p><a href="/shop/phonics/first-sounds/">Back to First Sounds</a></p>`};
}
