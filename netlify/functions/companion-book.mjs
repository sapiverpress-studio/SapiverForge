import {getStore} from '@netlify/blobs';
import {createActivityHouseHandler} from '../../lib/activity-house/route.mjs';
import {libraryHandler} from '../../lib/activity-house/book-library.mjs';
export default async request=>{
 const store=getStore({name:'hen-bea-companion-books',consistency:'strong'});
 const path=new URL(request.url).pathname;
 if(path==='/activity-books'||path==='/activity-books/')return libraryHandler(request,store);
 return createActivityHouseHandler(store)(request);
};
export const config={path:['/activity-books','/activity-books/','/activity-books/:id','/activity-books/:id/*']};
