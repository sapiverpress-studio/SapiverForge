// Backfill only exact approved, published, verified editions. No Etsy API or deploy.
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {authorisedRevision,stageArchive} from './approved-companion-sync.mjs';
import {installHouseManifest} from '../lib/activity-house/route.mjs';
const SHA=b=>createHash('sha256').update(b).digest('hex'),REV=/^[A-Za-z0-9_-]{32}$/;
const GET={type:'json',consistency:'strong'},BIN={type:'arrayBuffer',consistency:'strong'};
export async function syncHouseOne({source,dest,revision,packageArchive=stageArchive}){
 if(!REV.test(revision))throw Error('Invalid revision');
 const request=await source.get('companion-requests/'+revision,GET);
 if(!request)return {phase:'not_requested'};
 const done=await dest.get('companion-sync/'+revision,GET);
 if(done?.phase!=='verified'||done.sourceHash!==request.sourceHash||done.approvalHash!==request.approvalHash)return {phase:'pending_verification'};
 const claim=await source.get('claims/'+revision+'/publish',GET),state=await source.get('uploads/'+revision+'/state',GET);
 if(!state||!REV.test(state.productId||revision))return {phase:'pending'};
 const product=await source.get('products/'+(state.productId||revision)+'/record',GET),revisionRecord=await source.get('products/'+(state.productId||revision)+'/revisions/'+revision,GET);
 if(!authorisedRevision({revision,request,claim,state,product,revisionRecord}))return {phase:'pending_or_unapproved'};
 const m=/^https:\/\/suite\.sapiverpress\.co\.uk\/activity-books\/(hb-[a-f0-9]{32})\/$/.exec(done.url);
 if(!m)throw Error('Invalid verified URL');
 const id=m[1],prefix='books/'+id+'/',live=await dest.get(prefix+'receipt',GET);
 if(live?.bookId!==id||live.url!==done.url||live.status!=='published'||!Number.isFinite(Date.parse(live.publicApprovedAt))||live.sourceArchiveHash!==request.sourceHash)throw Error('Invalid live receipt');
 const prior=await dest.get(prefix+'house-v1/manifest',BIN);
 if(prior!==null){await installHouseManifest(dest,Buffer.from(prior),live);return {phase:'already_ready',url:live.url+'house/'};}
 const raw=await source.get(state.archiveKey,BIN);
 if(!raw||SHA(Buffer.from(raw))!==request.sourceHash)throw Error('Approved archive changed');
 const {receipt,manifest}=packageArchive(Buffer.from(raw),request.sourceHash);
 if(receipt.bookId!==id||receipt.manifestHash!==live.manifestHash||receipt.interiorHash!==live.interiorHash||receipt.interactiveHash!==live.interactiveHash||receipt.url!==live.url)throw Error('Edition mismatch');
 await installHouseManifest(dest,manifest,live);
 return {phase:'manifest_ready',url:live.url+'house/'};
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
