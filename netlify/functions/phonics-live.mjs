import {getStore} from '@netlify/blobs';
import {liveHandler} from '../../lib/phonics-live/phonics-live.mjs';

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
export default liveHandler({makeStore,env:name=>globalThis.Netlify?.env?.get(name)??process.env[name]});
