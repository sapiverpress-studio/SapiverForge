import {getStore} from '@netlify/blobs';
import {checkOperations} from '../../lib/phonics-live/operations.mjs';
import {DIRECT_PACKS} from '../../lib/phonics-live/pack-catalog.mjs';

export const config={schedule:'7 * * * *'};
export default async function operations(){
 const env=name=>globalThis.Netlify?.env?.get(name)??process.env[name];
 const files=getStore({name:'private-phonics-downloads',consistency:'strong'});
 const notices=getStore({name:'phonics-live-order-outbox-v1',consistency:'strong'});
 const packs=DIRECT_PACKS.length===18&&env('PHONICS_MULTI_PACK_CHECKOUT')!=='disabled'?DIRECT_PACKS:DIRECT_PACKS.slice(0,1);
 const hour=Math.floor(Date.now()/3600000);
 const assetPacks=packs.length===1?packs:[packs[0],packs[1+hour%(packs.length-1)]];
 const r=await checkOperations({env,packs,assetPacks,store:{pdf:key=>files.get(key,{type:'arrayBuffer'}),notice:key=>notices.get(key,{type:'json'})}});
 const healthy=r.price&&r.pdf&&r.signature&&r.complete&&r.needsAttention===0;
 // This scheduled function is not callable over public HTTP. Log counts only.
 (healthy?console.log:console.error)('First Sounds operations '+JSON.stringify(r));
 return new Response(null,{status:healthy?204:503});
}
