// Owner-approved paperback launch. Original ZIP stays on the owner's device.
import {createHash,timingSafeEqual} from 'node:crypto';
import {ASSOCIATE_TAG,listLibraryBooks,paperbackAsin,registerPaperback,normalTitle} from './activity-house/book-library.mjs';
const ORIGIN='https://suite.sapiverpress.co.uk',BOOK=/^hb-[a-f0-9]{32}$/,HASH=/^[a-f0-9]{64}$/;
const GET={type:'json',consistency:'strong'};
const labels={math:'maths',music:'music',bsl:'British Sign Language',spell:'spelling',hand:'handwriting',maze:'mazes',color:'colouring'};
const sha=s=>createHash('sha256').update(s).digest('hex');
export function authorised(header,password){
 if(typeof password!=='string'||!password||typeof header!=='string'||!header.startsWith('Bearer '))return false;
 const a=createHash('sha256').update(header.slice(7)).digest(),b=createHash('sha256').update(password).digest();
 return timingSafeEqual(a,b);
}
export const launchKey=id=>'book-launch-requests/'+id;
export function pinForBook(book){
 const id=book.bookId;
 if(!BOOK.test(id)||!book.amazon?.confirmed||typeof book.title!=='string'||!book.title.trim()||!Object.keys(book.counts||{}).length)throw Error('Verified paperback required');
 const subjects=Object.keys(book.counts).map(k=>labels[k]).filter(Boolean).join(', ');
 return {bookId:id,title:(book.title+' | Ages '+book.age).slice(0,100),description:('Ad — '+book.title+' is a paperback activity book for ages '+book.age+'. Explore '+subjects+' and the matching interactive learning activities. Visit our book library for the paperback and online companion. The library contains an Amazon affiliate link.').slice(0,490),altText:('Illustrated front cover of '+book.title+', ages '+book.age).slice(0,500),image:ORIGIN+'/activity-books/'+id+'/pages/00.jpg',link:ORIGIN+'/activity-books/?book='+id};
}
export async function approveLaunch(store,input){
 const {bookId,title,manifestHash,interiorHash,product,confirmed}=input||{};
 if(!BOOK.test(bookId||'')||!HASH.test(manifestHash||'')||!HASH.test(interiorHash||'')||bookId!=='hb-'+sha('sapiver-book-v1\n'+manifestHash+'\n'+interiorHash).slice(0,32)||confirmed!==true)throw Error('Exact book identity and explicit launch approval required');
 const books=await listLibraryBooks(store),book=books.find(b=>b.bookId===bookId),r=await store.get('books/'+bookId+'/receipt',GET);
 if(!book||normalTitle(book.title)!==normalTitle(title)||r?.manifestHash!==manifestHash||r.interiorHash!==interiorHash||r.status!=='published')throw Error('ZIP must match the verified public Activity House edition');
 const asin=paperbackAsin(product),expected='https://www.amazon.co.uk/dp/'+asin+'?tag='+ASSOCIATE_TAG;
 if(book.amazon&&book.amazon.url!==expected)throw Error('An alternative paperback link already exists. Reconcile it before approving a launch.');
 const key=launchKey(bookId),record={bookId,title:book.title,manifestHash,interiorHash,asin,approvedAt:new Date().toISOString()};
 const same=a=>a?.bookId===record.bookId&&a.title===record.title&&a.manifestHash===manifestHash&&a.interiorHash===interiorHash&&a.asin===asin;
 const prior=await store.get(key,GET);
 if(prior&&!same(prior))throw Error('Different launch already approved for this edition');
 if(!prior)await store.setJSON(key,record,{onlyIfNew:true});
 const saved=await store.get(key,GET);
 if(!same(saved))throw Error('Launch approval did not persist');
 const result=book.amazon?.url===expected?{bookId,title:book.title,amazon:book.amazon}:await registerPaperback(store,{bookId,title:book.title,product:asin,confirmed:true});
 if(result.amazon?.url!==expected)throw Error('Paperback link verification failed');
 return {bookId,phase:'queued',pin:pinForBook({...book,amazon:result.amazon}),amazon:result.amazon.url};
}
export async function launchFeed(store){
 const books=await listLibraryBooks(store),items=[];
 for(const book of books){
  if(!book.amazon?.confirmed)continue;
  const rec=await store.get(launchKey(book.bookId),GET);
  if(!rec||rec.bookId!==book.bookId||rec.title!==book.title||!HASH.test(rec.manifestHash||'')||!HASH.test(rec.interiorHash||'')||!Number.isFinite(Date.parse(rec.approvedAt))||book.bookId!=='hb-'+sha('sapiver-book-v1\n'+rec.manifestHash+'\n'+rec.interiorHash).slice(0,32)||!(/^[A-Z0-9]{10}$/.test(rec.asin||''))||book.amazon.url!=='https://www.amazon.co.uk/dp/'+rec.asin+'?tag='+ASSOCIATE_TAG)continue;
  items.push(pinForBook(book));
 }
 return {schemaVersion:1,generatedAt:new Date().toISOString(),items};
}
