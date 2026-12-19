import {createHash,timingSafeEqual} from 'node:crypto';
// Pins for the exact Andika release emitted by Worksheet Forge.
export const andika = {
  "book-cover-font.css": {"sha256":"9fa4e6d3b349e7aec7c655efa7566938c0214f88cf37d91fa34e245bd1dd0833","mime":"text/css","max":4096},
  "Andika-OFL.txt": {"sha256":"fd0f044f061aa463fa1675a71fa0c229a067e2062c321c89e5f20965883f23b2","mime":"text/plain","max":16384},
  "Andika-Regular.woff2": {"sha256":"bd46cba17fb1ee30023f88376810cee1787c918d34933e0d761485375e2c1bcb","mime":"font/woff2","max":1048576},
  "Andika-Bold.woff2": {"sha256":"d42a45070e8e85ed4122a56c826fd3e894ba5ea205fcda6c6bcd000efabff208","mime":"font/woff2","max":1048576}
};
const ORIGIN='https://suite.sapiverpress.co.uk',hash=x=>createHash('sha256').update(x).digest('hex');
const validHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Permissions-Policy':'camera=(), microphone=(), geolocation=()','X-Frame-Options':'DENY'};
const answer=(body,status=200,extra={})=>new Response(body,{status,headers:{...headers,...extra}});
function authorise(request,record){
 if(!validHash(record.previewHash))return false;
 const auth=request.headers.get('authorization')||'';
 if(auth.length>512||!auth.startsWith('Basic '))return false;
 const value=Buffer.from(auth.slice(6),'base64').toString('utf8');
 if(!value.startsWith('review:'))return false;
 return timingSafeEqual(Buffer.from(hash(value.slice(7)),'hex'),Buffer.from(record.previewHash,'hex'));
}
export function createCompanionHandler(store){
 return async request=>{
  try{
   if(!['GET','HEAD'].includes(request.method))return answer('Method not allowed',405,{Allow:'GET, HEAD'});
   const url=new URL(request.url),m=/^\/activity-books\/(hb-[a-f0-9]{32})(?:\/(.*))?$/.exec(url.pathname);
   if(!m)return answer('Book not found',404);
   const [,id,relative]=m,base='/activity-books/'+id+'/',prefix='books/'+id+'/';
   const name=relative||'index.html';
   const isFont=Object.hasOwn(andika,name);
   if(!isFont&&!/^(?:index\.html|publication\.json|pages\/(?:0[0-9]|[12][0-9]|3[0-5]|39|40)\.jpg)$/.test(name))return answer('Book not found',404);
   const r=await store.get(prefix+'receipt',{type:'json',consistency:'strong'});
   if(!r||r.bookId!==id||r.url!==ORIGIN+base||!validHash(r.interactiveHash)||!validHash(r.manifestHash)||!validHash(r.interiorHash))return answer('Book not found',404);
   const live=r.status==='published'&&typeof r.publicApprovedAt==='string'&&Number.isFinite(Date.parse(r.publicApprovedAt));
   if(!live&&(r.status!=='pilot'||!authorise(request,r)))return answer('Private companion review',401,{'WWW-Authenticate':'Basic realm="Hen and Bea private review", charset="UTF-8"'});
   const fonts=r.andika&&Object.keys(r.andika).length===Object.keys(andika).length&&Object.keys(andika).every(n=>r.andika[n]===andika[n].sha256);
   if(isFont&&!fonts)return answer('Book not found',404);
   if(relative===undefined)return answer(null,308,{Location:base});
   // A published edition may have a narrowly scoped visual correction.
   // Its old assets and immutable edition identifiers remain readable and unchanged.
   const revisions=live&&r.revisedPageArt&&typeof r.revisedPageArt==='object'?r.revisedPageArt:{};
   const revisedHash=entry=>{
    const candidate=revisions[entry];
    return /^pages\/(?:0[1-9]|[12][0-9]|3[0-5])\.jpg$/.test(entry)&&validHash(r.pages?.[entry])&&validHash(candidate)?candidate:null;
   };
   if(name==='publication.json'){
    const pages=Object.fromEntries(Object.entries(r.pages??{}).map(([n,h])=>[n,revisedHash(n)??h]));
    const receipt={bookId:r.bookId,manifestHash:r.manifestHash,interiorHash:r.interiorHash,interactiveHash:r.interactiveHash,url:r.url,status:r.status,pages,...(fonts?{andika:r.andika}:{})};
    return answer(request.method==='HEAD'?null:JSON.stringify(receipt),200,{'Content-Type':'application/json; charset=utf-8'});
   }
   const revision=revisedHash(name);
   const digest=name==='index.html'?r.interactiveHash:isFont?andika[name].sha256:(revision??r.pages?.[name]);
   if(!validHash(digest))return answer('Book not found',404);
   const raw=await store.get(prefix+(revision?'page-art-revisions/'+revision+'.jpg':name),{type:'arrayBuffer',consistency:'strong'});
   if(!raw||hash(Buffer.from(raw))!==digest)return answer('Book asset unavailable',503);
   const isHtml=name==='index.html';
   if(isHtml&&!/^[A-Za-z0-9+/]{43}=$/.test(r.scriptHash||''))return answer('Book asset unavailable',503);
   let csp=isHtml?"default-src 'none'; script-src 'sha256-"+r.scriptHash+"'; style-src 'unsafe-inline'; img-src 'self'; connect-src 'none'; font-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'":"default-src 'none'; frame-ancestors 'none'";
   if(isHtml&&fonts)csp=csp.replace("style-src 'unsafe-inline'","style-src 'self' 'unsafe-inline'").replace("font-src 'none'","font-src 'self'");
   return answer(request.method==='HEAD'?null:raw,200,{'Content-Type':isHtml?'text/html; charset=utf-8':isFont?andika[name].mime:'image/jpeg','Content-Security-Policy':csp});
  }catch{return answer('Companion temporarily unavailable',503);}
 };
}
