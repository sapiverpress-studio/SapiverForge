import {ORIGIN,SUPPORT} from '../phonics-live/seller-policy.mjs';
const CONSENT_VERSION='craft-box-link-one-receipt-v1';
export const CRAFT_BOX_CONSENT='Include a one-time Craft Box shopping link in this order email (includes affiliate recommendations). Optional; this won’t sign you up for marketing emails.';
export function readCraftBoxConsent(form,now=Date.now){
 const choice=form.getAll('craft_box');
 return choice.length===1&&choice[0]==='yes'?{version:CONSENT_VERSION,at:new Date(now()).toISOString()}:null;
}
export function craftBoxReceiptCopy(consent){
 if(consent?.version!==CONSENT_VERSION||!Number.isFinite(Date.parse(consent.at)))return '';
 return '\n\nKeep shopping: visit Hen & Bea’s Craft Box for pens, crayons and colouring books. The page includes affiliate recommendations.\n'+ORIGIN+'/shop/for-grown-ups/\nTo opt out of promotional email, contact '+SUPPORT+'.';
}
