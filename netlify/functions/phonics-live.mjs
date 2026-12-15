import {getStore} from '@netlify/blobs';
import {liveHandler} from '../../lib/phonics-live/phonics-live.mjs';
import {checkSignature} from '../../lib/phonics-live/fulfillment.mjs';
import {findPack,findSku,DIRECT_PACKS} from '../../lib/phonics-live/pack-catalog.mjs';
import {ORIGIN} from '../../lib/phonics-live/seller-policy.mjs';

export const config={path:'/api/phonics-live'};
function makeStore(){
 const terms=getStore({name:'phonics-live-terms-v1',consistency:'strong'});
 const notices=getStore({name:'phonics-live-order-outbox-v1',consistency:'strong'});
 const files=getStore({name:'private-phonics-downloads',consistency:'strong'});
 return {
  saveTerms:async (key,body)=>{
   const r=await terms.set(key,body,{onlyIfNew:true});
   if(!r.modified&&(await terms.get(key,{type:'text'}))!==body)throw new Error('Terms snapshot unavailable');
  },
  loadTerms:key=>terms.get(key,{type:'text'}),
  recordConsent:async (key,at)=>{
   const id='consent/'+key;
   const saved=await terms.set(id,at,{onlyIfNew:true});
   const recorded=saved.modified?at:await terms.get(id,{type:'text'});
   if(!recorded||!Number.isFinite(Date.parse(recorded)))throw new Error('Consent record unavailable');
   return recorded;
  },
  readPdf:key=>files.get(key,{type:'arrayBuffer'}),
  outbox:{
   read:async key=>{
    const obj=await notices.getWithMetadata(key,{type:'json'});
    return obj?{version:obj.etag,value:obj.data}:null;
   },
   cas:async(key,version,value)=>{
    if(version!==null&&typeof version!=='string')throw new Error('Missing version');
    return (await notices.setJSON(key,value,version===null?{onlyIfNew:true}:{onlyIfMatch:version})).modified;
   }
  }
 };
}
const environment=name=>globalThis.Netlify?.env?.get(name)??process.env[name];
const env=name=>name==='PHONICS_MULTI_PACK_CHECKOUT'?DIRECT_PACKS.length===18&&environment(name)!=='disabled'?'enabled':'disabled':environment(name);
const legacy=DIRECT_PACKS[0];
export default async req=>{
 const u=new URL(req.url);
 if(u.origin!==ORIGIN)return new Response(null,{status:404});
 let pack=legacy;
 if(u.searchParams.get('action')==='webhook'&&req.method==='POST'){
  try{
   const body=await req.clone().text();
   if(checkSignature(body,req.headers.get('stripe-signature'),env('STRIPE_PHONICS_LIVE_WEBHOOK_SECRET'))){
    pack=findSku(JSON.parse(body)?.data?.object?.metadata?.sku)??legacy;
   }
  }catch{}
 }else if(u.searchParams.has('pack')){
  pack=findPack(u.searchParams.get('pack'));
  if(!pack||u.searchParams.getAll('pack').length!==1)return new Response(null,{status:404});
 }
 return liveHandler({makeStore,env,pack})(req);
};

