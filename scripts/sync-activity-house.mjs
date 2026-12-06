// Backfill only exact approved, published, verified editions. No Etsy API or deploy.
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {authorisedRevision,authorisedRobotRepair,stageArchive} from './approved-companion-sync.mjs';
import {verifyHousePlan} from '../lib/activity-house/book-data.mjs';
import {installHouseManifest} from '../lib/activity-house/route.mjs';
const SHA=b=>createHash('sha256').update(b).digest('hex'),REV=/^[A-Za-z0-9_-]{32}$/;
const GET={type:'json',consistency:'strong'},BIN={type:'arrayBuffer',consistency:'strong'};
export async function verifyHousePublic(receipt,manifest,request=fetch){
 const url=receipt.url,expected=verifyHousePlan(manifest,receipt);
 const get=async(path,type)=>{const r=await request(url+path,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});if(r.status!==200||!r.headers.get('content-type')?.startsWith(type))throw Error('Activity House asset unavailable: '+path);return r;};
 const data=await (await get('house/book.json','application/json')).json();
 if(JSON.stringify(data)!==JSON.stringify(expected))throw Error('Activity House public data differs from approved manifest');
 const html=await (await get('house/','text/html')).text();
 if(!html.includes('Learning tools')||!html.includes('integrity="sha256-'))throw Error('Activity House shell missing');
 await Promise.all([get('house/app.js','application/javascript'),get('house/style.css','text/css'),get('house/keyboard','text/html'),get('house/keyboard.js','application/javascript')]);
 const root=await request(url,{redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(15000)});
 if(root.status!==302||new URL(root.headers.get('location')||'',url).href!==url+'house/')throw Error('Permanent QR URL not routed to Activity House');
 return url;
}
export async function syncHouseOne({source,dest,revision,packageArchive=stageArchive,verify=verifyHousePublic}){
 if(!REV.test(revision))throw Error('Invalid revision');
 const request=await source.get('companion-requests/'+revision,GET);
 if(!request)return {phase:'not_requested'};
 const done=await dest.get('companion-sync/'+revision,GET);
 if(done?.phase!=='verified'||done.sourceHash!==request.sourceHash||done.approvalHash!==request.approvalHash)return {phase:'pending_verification'};
 const claim=await source.get('claims/'+revision+'/publish',GET),state=await source.get('uploads/'+revision+'/state',GET);
 if(!state||!REV.test(state.productId||revision))return {phase:'pending'};
 const product=await source.get('products/'+(state.productId||revision)+'/record',GET),revisionRecord=await source.get('products/'+(state.productId||revision)+'/revisions/'+revision,GET);
 const auth={revision,request,claim,state,product,revisionRecord};
 if(!(request.repair?authorisedRobotRepair(auth):authorisedRevision(auth)))return {phase:'pending_or_unapproved'};
 if(state.sourceKind==='activity-book-bundle')return {phase:'bundle_verified',urls:done.urls};
 const m=/^https:\/\/suite\.sapiverpress\.co\.uk\/activity-books\/(hb-[a-f0-9]{32})\/$/.exec(done.url);
 if(!m)throw Error('Invalid verified URL');
 const id=m[1],prefix='books/'+id+'/',live=await dest.get(prefix+'receipt',GET);
 if(live?.bookId!==id||live.url!==done.url||live.status!=='published'||!Number.isFinite(Date.parse(live.publicApprovedAt))||live.sourceArchiveHash!==request.sourceHash)throw Error('Invalid live receipt');
 const prior=await dest.get(prefix+'house-v1/manifest',BIN);
 const readyKey='activity-house-sync/'+revision;
 const ready=await dest.get(readyKey,GET);
 if(prior!==null){await installHouseManifest(dest,Buffer.from(prior),live);if(ready?.phase==='verified'&&ready.manifestHash===live.manifestHash&&ready.sourceHash===request.sourceHash&&ready.url===live.url)return {phase:'already_ready',url:live.url};await verify(live,Buffer.from(prior));await dest.setJSON(readyKey,{phase:'verified',manifestHash:live.manifestHash,sourceHash:request.sourceHash,url:live.url,verifiedAt:new Date().toISOString()});return {phase:'already_ready',url:live.url};}
 const raw=await source.get(state.archiveKey,BIN);
 if(!raw||SHA(Buffer.from(raw))!==request.sourceHash)throw Error('Approved archive changed');
 const {receipt,manifest}=packageArchive(Buffer.from(raw),request.sourceHash);
 if(receipt.bookId!==id||receipt.manifestHash!==live.manifestHash||receipt.interiorHash!==live.interiorHash||receipt.interactiveHash!==live.interactiveHash||receipt.url!==live.url)throw Error('Edition mismatch');
 await installHouseManifest(dest,manifest,live);
 await verify(live,manifest);
 await dest.setJSON(readyKey,{phase:'verified',manifestHash:live.manifestHash,sourceHash:request.sourceHash,url:live.url,verifiedAt:new Date().toISOString()});
 return {phase:'manifest_ready',url:live.url};
}
async function main(){
 if(process.env.GITHUB_REPOSITORY!=='sapiverpress-studio/SapiverForge'||process.env.GITHUB_REF!=='refs/heads/main'||!process.env.NETLIFY_AUTH_TOKEN)throw Error('Unapproved context');
 const {getStore}=await import('@netlify/blobs'),token=process.env.NETLIFY_AUTH_TOKEN;
 const source=getStore({name:'sapiver-poster-uploads',siteID:'d1753fca-2098-4b96-a684-75921df7c3da',token,consistency:'strong'}),dest=getStore({name:'hen-bea-companion-books',siteID:'47bda30e-4698-4cf5-bcd4-d59785e1f399',token,consistency:'strong'});
 const revisions=[],requested=process.env.COMPANION_REVISION||'';
 if(requested){if(!REV.test(requested))throw Error('Invalid revision');revisions.push(requested);}
 else for await(const page of source.list({prefix:'companion-requests/',paginate:true}))for(const b of page.blobs){const id=b.key.slice('companion-requests/'.length);if(REV.test(id))revisions.push(id);}
 let failures=0;for(const revision of revisions){try{const result=await syncHouseOne({source,dest,revision});console.log('Activity House: '+result.phase+(result.url?' '+result.url:''));}catch{failures++;console.error('Activity House manifest rejected; existing book unchanged.');}}
 if(failures)process.exitCode=1;
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])main().catch(()=>{console.error('Activity House sync stopped safely.');process.exitCode=1});
