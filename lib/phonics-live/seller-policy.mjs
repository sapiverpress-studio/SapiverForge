import {createHash} from 'node:crypto';

export const PRICE_ID='price_1UmtTAGqWG2kPHFEYErFZMzS';
export const PRODUCT_ID='prod_VoWWwUzunCMy2n';
export const LEGACY_PDF_SHA256='83f25862a0a0c941766d2dbec37ef593374e9ba699d46ea8a1bbaa09a226f1cc';
export const PDF_SHA256='ff16fcf10ccd8c28b081c146ca0aaa7d665ac9f37f16e4267915dca9e544dd78';
export const PREVIOUS_APPROVED_ARTWORK_PDF_SHA256='8aac1f43bbf1048702de8469f76ff9b353242a0e3fa8593a4486466b9a50eb2c';
export const PREVIOUS_COVER_PDF_SHA256='41056a75745cff16101d0d47af8cd4603bce4a056b8569c2e11c68346a645194';
export const PDF_SIZE=17743968;
export const PREVIOUS_LISTENING_PDF_SHA256='a4e2804792cde1153749a96c04b924c5194269c53451fdd3718e4a7741e14519';
export const isFirstSoundsPdf=sha=>sha===PDF_SHA256||sha===PREVIOUS_APPROVED_ARTWORK_PDF_SHA256||sha===LEGACY_PDF_SHA256||sha===PREVIOUS_COVER_PDF_SHA256||sha===PREVIOUS_LISTENING_PDF_SHA256;
export const TOTAL_PENCE=224;
export const ORIGIN='https://suite.sapiverpress.co.uk';
export const TERMS_VERSION='first-sounds-2026-12-15-v1';
export const CONSENT='I agree to receive my digital download straight away and understand that I lose my 14-day right to cancel once the download begins.';
export const SUPPORT='support@sapiverpress.co.uk';
export const FIRST_PRODUCT=Object.freeze({slug:'first-sounds',name:'First Sounds',sku:'hen-bea-first-sounds-a4-v1',priceId:PRICE_ID,productId:PRODUCT_ID,pence:TOTAL_PENCE,sha:PDF_SHA256,legacy:[PREVIOUS_APPROVED_ARTWORK_PDF_SHA256,LEGACY_PDF_SHA256,PREVIOUS_COVER_PDF_SHA256,PREVIOUS_LISTENING_PDF_SHA256],size:PDF_SIZE,version:TERMS_VERSION,legacyRoute:true,pages:25});
export const money=p=>'£'+(p.pence/100).toFixed(2);
export const validPackHash=(pack,sha)=>sha===pack.sha||pack.legacy?.includes(sha)===true;
export const packFileKey=(pack,sha)=>pack.slug+'-'+sha+'.pdf';
export const packPage=pack=>'/shop/'+(pack.files&&!pack.phonicsBundle?'activity':'phonics')+'/'+pack.slug+'/';
export const packFormat=pack=>pack.phonicsBundle?'Four printable 25-page A4 PDFs':pack.files?(pack.bundle?'Three age editions (ages 4–5, 5–6 and 6–7)':'One age edition (ages 5–6)')+' · '+pack.files.length+' download files':pack.pages+'-page A4 PDF';
// Previously authorised orders receive the corrected edition when re-opened.
export const packFiles=(pack,sha=pack.sha)=>{
 if(validPackHash(pack,sha))sha=pack.sha;
 return pack.files??[{key:packFileKey(pack,sha),kind:'pdf',name:'Hen-and-Bea-'+pack.slug+'-A4.pdf',sha,size:sha===pack.sha?pack.size:null}];
};
const SIX_PART_BUNDLE_SKUS=new Set(['hen-bea-float-or-sink-direct-v1','hen-bea-woodland-tracks-direct-v1']);
export const packFileLimit=pack=>pack.bundle===true&&SIX_PART_BUNDLE_SKUS.has(pack.sku)?6:5;
export function packFileIndex(pack,parts,parameters){
 if(!pack.files)return parameters.has('file')?-1:0;
 if(!parts.length||parts.length>packFileLimit(pack)||parameters.getAll('file').length!==1)return -1;
 const index=parameters.get('file');
 return /^[1-6]$/u.test(index??'')&&Number(index)<=parts.length?Number(index)-1:-1;
}
export async function verifyStock(pack,read){
 const files=packFiles(pack);
 if(!files.length||files.length>packFileLimit(pack))return null;
 for(const file of files){
  const data=await read(file.key);
  if(!data||data.byteLength!==file.size||createHash('sha256').update(new Uint8Array(data)).digest('hex')!==file.sha)return null;
 }
 if(pack.files&&(files.reduce((sum,f)=>sum+f.size,0)!==pack.size||createHash('sha256').update(JSON.stringify(files)).digest('hex')!==pack.sha))return null;
 return {size:pack.size,sha256:pack.sha};
}
export const packRoute=(pack,action)=>'/api/phonics-live?action='+action+(pack.legacyRoute?'':'&pack='+encodeURIComponent(pack.slug));


const escape=value=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const required=(s,max)=>typeof s==='string'&&s.trim().length>0&&s.length<=max&&!/[\u0000-\u001f\u007f]/.test(s);

export function sellerDetails(env){
 const legalName=env('PHONICS_SELLER_LEGAL_NAME');
 const address=env('PHONICS_SELLER_PUBLIC_ADDRESS');
 if(!required(legalName,110)||!required(address,320)||!/[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/i.test(address))return null;
 return Object.freeze({legalName:legalName.trim(),address:address.trim(),tradingName:'Sapiver Press',support:SUPPORT});
}

const priceIdOk=id=>/^price_[a-zA-Z0-9]{8,160}$/.test(id??'');
export const matchesPackPrice=(p,pack)=>priceIdOk(p?.id)&&(!pack.priceId||p.id===pack.priceId)&&p.product===pack.productId&&p.livemode===true&&p.unit_amount===pack.pence&&p.currency==='gbp'&&p.type==='one_time'&&!p.recurring&&!p.custom_unit_amount&&(!p.billing_scheme||p.billing_scheme==='per_unit');
export async function getPackPrice(read,pack){
 if(pack.priceId){
  const p=await read('prices/'+pack.priceId);
  return p?.active===true&&matchesPackPrice(p,pack)?p:null;
 }
 const q=new URLSearchParams({product:pack.productId,active:'true',currency:'gbp',type:'one_time',limit:'50'});
 const r=await read('prices?'+q);
 if(r?.has_more!==false||!Array.isArray(r.data))return null;
 const candidates=r.data.filter(p=>p?.active===true&&matchesPackPrice(p,pack));
 return candidates.length===1?candidates[0]:null;
}
export function checkoutReady({env,origin,price,asset,deliveryReady,pilotAuthorized=false,pack=FIRST_PRODUCT}){
 const seller=sellerDetails(env);
 return !!((env('PHONICS_LIVE_CHECKOUT')==='enabled'||(env('PHONICS_LIVE_CHECKOUT')==='pilot'&&pilotAuthorized===true))&&origin===ORIGIN&&seller&&deliveryReady===true
  &&price?.active===true&&matchesPackPrice(price,pack)
  &&asset?.size===pack.size&&asset.sha256===pack.sha);
}

export function consentMetadata(form, now = Date.now, pack=FIRST_PRODUCT){
 if(form.getAll('instant_download').length!==1||form.get('instant_download')!=='yes'||form.getAll('terms_version').length!==1||form.get('terms_version')!==pack.version)return null;
 return {terms_version:pack.version,instant_download:'yes',instant_download_at:new Date(now()).toISOString(),instant_download_text:CONSENT};
}

export function saveableTerms(seller,pack=FIRST_PRODUCT){
 if(!seller)return null;
 return [
  `Hen & Bea: ${pack.name} | Direct shop purchase terms`,
  `Seller: ${seller.legalName}, trading as ${seller.tradingName}`,
  `Business address: ${seller.address}`,
  `Customer support: ${seller.support}`,
  `Product: ${pack.files?packFormat(pack)+(pack.phonicsBundle?'':' (printable activities in PDF/ZIP format)'):'one printable '+pack.pages+'-page A4 PDF'}. It is a digital download; no item will be posted. You need a PDF reader and, if you want a paper copy, an A4 printer.${pack.files&&!pack.phonicsBundle?' Extract any ZIP files before opening their contents.':''}`,
  `Total: ${money(pack)} for one pack. Sapiver Press is not VAT registered, so no VAT is charged. There is no delivery charge and no subscription. Card payment is handled by Stripe. This checkout is for customers with a UK billing address. A temporary bank authorisation may appear while your payment is checked.`,
  'Check your product and email address before paying. After the payment is confirmed, you can download the pack from the confirmation page. We also email your order confirmation and a private link that works for seven days.',
  'No change-of-mind refunds once your download has begun, if you agreed to immediate delivery and acknowledged that you would lose your 14-day right to cancel. If your download does not arrive, is faulty or is not as described, email support@sapiverpress.co.uk so we can help. This does not affect your statutory rights.',
  'Order privacy: Sapiver Press uses your order email, payment reference and checkout records to supply and support your order and keep required business records. Stripe handles your payment; Sapiver Press does not receive your full card details. MailerSend sends the order email, and Netlify hosts the shop. Buying this pack does not subscribe you to marketing. Our order emails do not track opens or clicks. Contact the support address above with a privacy request. You can also complain to the UK Information Commissioner’s Office at ico.org.uk.',
  `Terms version: ${pack.version}`
 ].join('\n');
}

export function reviewMarkup(seller,pack=FIRST_PRODUCT){
 const terms=saveableTerms(seller,pack);
 if(!terms)return null;
 const digest=createHash('sha256').update(terms).digest('hex');
 return {digest,html:`<h1>${escape(pack.name)} checkout</h1><p>${escape(packFormat(pack))} · <strong>${money(pack)} total</strong> · One-off payment</p><p>After paying, you can download your pack straight away. We’ll email you a copy of the download link too.</p><details><summary>Seller details and purchase terms</summary><p>${escape(terms).replaceAll('\n','<br>')}</p></details><p><a href="${escape(packRoute(pack,'terms'))}">Save a copy of these terms</a> · <a href="/shop/phonics/privacy/">Order privacy</a></p><form method="post"><input type="hidden" name="terms_version" value="${pack.version}"><label><input type="checkbox" name="instant_download" value="yes" required> ${escape(CONSENT)}</label><p><button type="submit">Continue to secure payment · ${money(pack)}</button></p></form><p><a href="${escape(packPage(pack))}">Back to ${escape(pack.name)}</a></p>`};
}
