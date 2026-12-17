import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const root=process.argv[2];
assert.ok(root,'Provide reconciled production build root');
const j=(file)=>root+'/'+file;
const digital=j('netlify/functions/phonics-live.mjs'),physical=j('netlify/functions/library-bag.mjs');
let d=readFileSync(digital,'utf8'), p=readFileSync(physical,'utf8');
function replaceOnce(s,t,v){assert.equal(s.split(t).length,2,'Expected exact production match for '+t);return s.replace(t,v);}
d=replaceOnce(d,"import {getStore} from '@netlify/blobs';",
"import {getStore} from '@netlify/blobs';\nimport libraryBag from './library-bag.mjs';\nimport {BAG} from '../../lib/physical-shop/allthe-library-bag.mjs';");
d=replaceOnce(d,"    pack=findSku(JSON.parse(body)?.data?.object?.metadata?.sku)??legacy;",
`    const sku=JSON.parse(body)?.data?.object?.metadata?.sku;
    if(sku===BAG.sku){
     const bagUrl=new URL('/api/library-bag?action=webhook',ORIGIN);
     return libraryBag(new Request(bagUrl,{method:'POST',headers:req.headers,body}));
    }
    pack=findSku(sku)??legacy;`);
p=replaceOnce(p,"secret:env('STRIPE_LIBRARY_BAG_WEBHOOK_SECRET'),",
"secret:env('STRIPE_LIBRARY_BAG_WEBHOOK_SECRET')??env('STRIPE_PHONICS_LIVE_WEBHOOK_SECRET'),");
writeFileSync(digital,d);writeFileSync(physical,p);
