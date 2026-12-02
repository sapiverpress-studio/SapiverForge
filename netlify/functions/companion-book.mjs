import {getStore} from '@netlify/blobs';
import {createActivityHouseHandler} from '../../lib/activity-house/route.mjs';
import {libraryHandler} from '../../lib/activity-house/book-library.mjs';
import {bookLaunchHandler} from '../../lib/activity-house/book-launch-route.mjs';
export default async request=>{
 const store=getStore({name:'hen-bea-companion-books',consistency:'strong'});
 const path=new URL(request.url).pathname;
 if(path==='/api/book-launch'||path==='/api/book-launch-feed')return bookLaunchHandler(request,store,{password:Netlify.env.get('BOOK_LAUNCH_PASSWORD')||Netlify.env.get('VIDEO_UPLOAD_PASSWORD')||''});
 if(path==='/activity-books'||path==='/activity-books/')return libraryHandler(request,store);
 return createActivityHouseHandler(store)(request);
};
export const config={path:['/activity-books','/activity-books/','/activity-books/:id','/activity-books/:id/*','/api/book-launch','/api/book-launch-feed']};
