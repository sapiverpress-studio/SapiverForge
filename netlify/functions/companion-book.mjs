import {getStore} from '@netlify/blobs';
import {createActivityHouseHandler} from '../../lib/activity-house/route.mjs';
import {libraryHandler} from '../../lib/activity-house/book-library.mjs';
import {bookLaunchHandler} from '../../lib/activity-house/book-launch-route.mjs';
export default async request=>{
 const path=new URL(request.url).pathname;
 if(path==='/activity-books/google8b756219c74bb72c.html'){
  if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405,headers:{Allow:'GET, HEAD'}});
  return new Response(request.method==='HEAD'?null:'google-site-verification: google8b756219c74bb72c.html',{headers:{'Content-Type':'text/html; charset=utf-8'}});
 }
 const store=getStore({name:'hen-bea-companion-books',consistency:'strong'});
 if(path==='/api/book-launch'||path==='/api/book-launch-feed')return bookLaunchHandler(request,store,{password:Netlify.env.get('BOOK_LAUNCH_PASSWORD')||Netlify.env.get('VIDEO_UPLOAD_PASSWORD')||'',pinToken:Netlify.env.get('BOOK_PIN_GITHUB_TOKEN')||''});
 if(path==='/activity-books'||path==='/activity-books/'||path==='/activity-books/sitemap.xml')return libraryHandler(request,store);
 return createActivityHouseHandler(store)(request);
};
export const config={path:['/activity-books','/activity-books/','/activity-books/:id','/activity-books/:id/*','/api/book-launch','/api/book-launch-feed']};
