import {createHash} from 'node:crypto';
import {createCompanionHandler} from '../companion-book-route.mjs';
import {verifyHousePlan} from './book-data.mjs';
import {keyboardHtml,keyboardJs,houseCss} from './music-house-assets.mjs';
import {houseHtml,houseJs,activityCss} from './runtime.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), microphone=(), geolocation=()',"Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"};
const response=(body,status=200,extra={})=>new Response(body,status===200?{status,headers:{...headers,...extra}}:{status,headers:{...headers,...extra}});
const JSONGET={type:'json',consistency:'strong'},BIN={type:'arrayBuffer',consistency:'strong'};
export function createActivityHouseHandler(store){
 const legacy=createCompanionHandler(store);
 return async req=>{
  const url=new URL(req.url),m=/^\/activity-books\/(hb-[a-f0-9]{32})\/house(?:\/(.*))?$/.exec(url.pathname);
  if(!m){
   // The stable QR URL selects Activity House only after the exact approved
   // manifest exists and validates. Explicit index.html remains immutable.
   const root=/^\/activity-books\/(hb-[a-f0-9]{32})\/?$/.exec(url.pathname);
   if(root&&['GET','HEAD'].includes(req.method)){
    try{
     const id=root[1],base='/activity-books/'+id+'/',receiptRes=await legacy(new Request(new URL(base+'publication.json',url)));
     if(receiptRes.status===200){
      const receipt=await receiptRes.json();
      if(receipt.status==='published'&&receipt.bookId===id){
       const raw=await store.get('books/'+id+'/house-v1/manifest',BIN);
       if(raw!==null){
        verifyHousePlan(Buffer.from(raw),receipt);
        return response(null,302,{Location:base+'house/'});
       }
      }
     }
    }catch{/* Retain the existing working companion if migration is unavailable. */}
   }
   return legacy(req);
  }
  if(!['GET','HEAD'].includes(req.method))return response('Method not allowed',405,{Allow:'GET, HEAD'});
  const [,id,part]=m,prefix='books/'+id+'/',base='/activity-books/'+id+'/';
  try{
   // A valid public legacy receipt is mandatory; private previews are never promoted.
   const original=await legacy(new Request(new URL(base+'publication.json',url),{method:'GET'}));
   if(original.status!==200)return response('Book not found',404);
   const receipt=await original.json();
   if(receipt.status!=='published'||receipt.bookId!==id)return response('Book not found',404);
   const raw=await store.get(prefix+'house-v1/manifest',BIN);
   if(raw===null)return response('Activity House is not available for this edition yet. Use the original book URL.',404);
   const data=verifyHousePlan(Buffer.from(raw),receipt);
   if(part===undefined)return response(null,308,{Location:base+'house/'});
   const assets={'': [houseHtml,'text/html; charset=utf-8'],'book.json':[JSON.stringify(data),'application/json; charset=utf-8'],'app.js':[houseJs,'application/javascript; charset=utf-8'],'style.css':[(receipt.andika?"@import url('../book-cover-font.css');\n":'')+houseCss+'\n'+activityCss+(receipt.andika?'\nbody,button,input,textarea,select{font-family:Andika,sans-serif;}':''),'text/css; charset=utf-8'],'keyboard':[keyboardHtml,'text/html; charset=utf-8'],'keyboard.js':[keyboardJs,'application/javascript; charset=utf-8']};
   if(!Object.hasOwn(assets,part))return response('Not found',404);
   const [body,mime]=assets[part];
   // Only repository-pinned scripts execute. Per-book data is never interpreted as HTML.
   const csp=headers['Content-Security-Policy'].replace("script-src 'self'","script-src 'sha256-"+createHash('sha256').update(houseJs).digest('base64')+"' 'sha256-"+createHash('sha256').update(keyboardJs).digest('base64')+"'");
   // External JS hashes require matching integrity metadata, added to both trusted shells.
   const trustedBody=mime.startsWith('text/html')?body.replace('src="app.js"','src="app.js" integrity="sha256-'+createHash('sha256').update(houseJs).digest('base64')+'"').replace('src="keyboard.js"','src="keyboard.js" integrity="sha256-'+createHash('sha256').update(keyboardJs).digest('base64')+'"'):body;
   return response(req.method==='HEAD'?null:trustedBody,200,{'Content-Type':mime,'Content-Security-Policy':receipt.andika?csp.replace("img-src 'self';","img-src 'self'; font-src 'self';"):csp});
  }catch{return response('Activity House temporarily unavailable',503);}
 };
}
export async function installHouseManifest(store,raw,receipt){
 if(receipt.status!=='published'||!Number.isFinite(Date.parse(receipt.publicApprovedAt)))throw Error('Public approval required');
 verifyHousePlan(raw,receipt);
 const key='books/'+receipt.bookId+'/house-v1/manifest',existing=await store.get(key,BIN);
 if(existing===null)await store.set(key,raw,{onlyIfNew:true});else if(hash(Buffer.from(existing))!==receipt.manifestHash)throw Error('Existing manifest differs');
 const saved=await store.get(key,BIN);
 if(saved===null||hash(Buffer.from(saved))!==receipt.manifestHash)throw Error('Manifest readback failed');
}
