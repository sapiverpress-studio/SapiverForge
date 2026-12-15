import {createHash,randomUUID} from 'node:crypto';

// One record per verified paid Stripe checkout session. Never put the buyer's
// address or the download credential in this record; Stripe remains the source.
export function noticeKey(sessionId){
 if(!/^cs_live_[A-Za-z0-9]{12,200}$/.test(sessionId))throw new TypeError('Invalid verified live session');
 return 'first-sounds/v1/'+createHash('sha256').update(sessionId).digest('hex');
}

// store.read(key) returns null or {version,value}; store.cas is an atomic
// compare-and-swap (null version means create only). Recheck paid/refunded
// status immediately before delivery in the caller; never run from a redirect.
export async function deliverVerifiedOrder({sessionId,store,send,now=Date.now,leaseMs=90_000}){
 const key=noticeKey(sessionId);
 const existing=await store.read(key);
 const previous=existing?.value;
 if(previous?.state==='accepted')return {result:'already-accepted'};
 if(previous?.state==='needs-review')return {result:'needs-review'};
 if(previous?.state==='sending'){
  if(previous.until>now())return {result:'busy'};
  const moved=await store.cas(key,existing.version,{state:'needs-review',reason:'expired-inflight',at:now()});
  return {result:moved?'needs-review':'busy'};
 }
 if(previous?.state==='retryable'&&previous.retryAt>now())return {result:'retry-later'};
 const attempt=randomUUID();
 const claimed=await store.cas(key,existing?.version??null,{state:'sending',attempt,until:now()+leaseMs});
 if(!claimed)return {result:'busy'};
 let outcome;
 try { outcome=await send(); }
 catch { outcome={kind:'unknown'}; }
 let result;
 const timestamp=now();
 if(outcome?.kind==='accepted'&&/^[a-zA-Z0-9_-]{6,200}$/.test(outcome.messageId??'')){
  result={state:'accepted',messageId:outcome.messageId,at:timestamp};
 }else if(outcome?.kind==='explicit-rate-limit'){
  result={state:'retryable',retryAt:timestamp+60_000,reason:'rate-limit',at:timestamp};
 }else{
  result={state:'needs-review',reason:outcome?.kind==='rejected'?'explicit-rejection':'acceptance-uncertain',at:timestamp};
 }
 const current=await store.read(key);
 if(current?.value?.attempt!==attempt||!await store.cas(key,current.version,result))return {result:'needs-review'};
 return {result:result.state};
}
