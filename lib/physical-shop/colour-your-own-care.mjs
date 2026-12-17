import {ORIGIN} from '../phonics-live/seller-policy.mjs';
const pages=Object.freeze({
 'hen-bea-library-bag-natural-v1':'/shop/merch/library-bag/colouring-and-care/',
});
export function colourYourOwnCareLink(sku){
 const path=Object.hasOwn(pages,sku)?pages[sku]:null;
 return path?'Colouring and care, including washable fabric pen guidance: '+ORIGIN+path:'';
}
