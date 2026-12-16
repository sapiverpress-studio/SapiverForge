import {getStore} from '@netlify/blobs';
import {STORE,KEY,publicCount} from '../../lib/phonics-live/shop-sales.mjs';
import {ORIGIN} from '../../lib/phonics-live/seller-policy.mjs';

export const config={path:'/api/shop-sales'};
export default async function shopSales(req) {
  const url=new URL(req.url);
  const empty=(status)=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
  if(url.origin!==ORIGIN || url.pathname!=='/api/shop-sales' || url.search) return empty(404);
  if(req.method!=='GET') return empty(405);
  try {
    const cached=await getStore({name:STORE,consistency:'strong'}).get(KEY,{type:'json'});
    const value=publicCount(cached);
    return value ? Response.json(value,{headers:{'Cache-Control':'public, max-age=60','Netlify-CDN-Cache-Control':'public, s-maxage=60','X-Content-Type-Options':'nosniff'}}) : empty(204);
  } catch { return empty(503); }
}