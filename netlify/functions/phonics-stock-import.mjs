import {getStore} from '@netlify/blobs';
import {stockImport} from '../../lib/phonics-live/stock-import.mjs';
export const config={path:'/api/phonics-direct-stock-import'};
const manifest={"first-sounds": {"size": 7491011, "sha256": "41056a75745cff16101d0d47af8cd4603bce4a056b8569c2e11c68346a645194"}, "sounds-side-by-side": {"size": 14105329, "sha256": "ff277d524b113fea9aad87cd96e270788bfc2ba8a9ca098e868c03a54d327178"}, "one-more-letter": {"size": 14067903, "sha256": "653262c318b4bf8268d866b4367ea0d1752d6061652ac81fa26a87da6bc55641"}, "satpin-word-explorers": {"size": 15847847, "sha256": "7d55cd303e7694bdd28c16ed751e73a880fa439bde3a18f507d4e446e6ab57c9"}};
const publicKey="-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEApxeS0XEDXz8FtEuW/A89pj8ODx0IwDxk/tadJMaBv5A=\n-----END PUBLIC KEY-----\n";
const expires=Date.parse('2026-12-15T17:00:00Z');
export default async (req,context)=>{
 if(context?.deploy?.context!=='production'||context?.site?.id!=='47bda30e-4698-4cf5-bcd4-d59785e1f399')return new Response(null,{status:404});
 const env=name=>name==='CONTEXT'?'production':undefined;
 const parts=getStore({name:'private-phonics-upload-parts-20261215',consistency:'strong'});
 const files=getStore({name:'private-phonics-downloads',consistency:'strong'});
 const store={getPart:k=>parts.get(k,{type:'arrayBuffer'}),getFinal:k=>files.get(k,{type:'arrayBuffer'}),setPart:(k,b)=>parts.set(k,b),setFinal:(k,b)=>files.set(k,b,{onlyIfNew:true})};
 return stockImport({env,store,manifest,publicKey,expires})(req);
};
