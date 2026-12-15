import {createPublicKey,verify,createHash} from 'node:crypto';
import {getStore} from '@netlify/blobs';
const root='https://sapiver-phonics-checkout-test.netlify.app';
const path='/api/provision-first-sounds';
const expires=Date.parse('2026-12-15T08:45:00Z');
const pub=createPublicKey({key:Buffer.from('MCowBQYDK2VwAyEAag9RhQdMszSJ/DohUOJE+ACbQ2Sp6kslFwfuZk3PVts=','base64'),format:'der',type:'spki'});
const chunks=[[3200000,"f4fc8c86cb412e29ca530fbfa9abef862a56164747416d3c136a92f0eb501430"],[3026826,"e971164d7f466f78a80fe8a09663544d6da77d4bf2de72d1e4fab03afb7fc8ff"]];
const hex=x=>createHash('sha256').update(x).digest('hex');
const asset='83f25862a0a0c941766d2dbec37ef593374e9ba699d46ea8a1bbaa09a226f1cc';
const key='first-sounds-'+asset+'.pdf';
const stage='upload-stage/first-sounds-'+asset+'/';
const lookup='hen_bea_first_sounds_gbp_224_sandbox_v1';
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'}});
export const config={path:'/api/provision-first-sounds'};
export default async request=>{
 const u=new URL(request.url);
 if(request.method!=='POST'||u.origin!==root||u.pathname!==path||u.search||Date.now()>expires) return reply({ok:false},404);
 const act=request.headers.get('x-setup-action');
 const sig=request.headers.get('x-setup-signature')||'';
 const spec=act==='part0'?chunks[0]:act==='part1'?chunks[1]:act==='finish'?[0,hex('')]:null;
 if(!spec||!/^[0-9a-f]{128}$/.test(sig)||!verify(null,Buffer.from('first-sounds-setup-v1:'+act+':'+spec[1]),pub,Buffer.from(sig,'hex'))) return reply({ok:false},404);
 let step='blob';
 try{
  const store=getStore({name:'private-phonics-downloads',consistency:'strong'});
  if(act!=='finish'){
   if(await store.getMetadata(key)) return reply({ok:true,alreadyStored:true});
   const data=Buffer.from(await request.arrayBuffer());
   if(data.length!==spec[0]||hex(data)!==spec[1])return reply({ok:false},400);
   await store.set(stage+act,data);
   return reply({ok:true,part:act});
  }
  if(!await store.getMetadata(key)){
   const parts=await Promise.all(['part0','part1'].map(x=>store.get(stage+x,{type:'arrayBuffer'})));
   if(parts.some(x=>!x))return reply({ok:false,step:'parts'},409);
   const data=Buffer.concat(parts.map(x=>Buffer.from(x)));
   if(data.length!==6226826||hex(data)!==asset)return reply({ok:false,step:'checksum'},422);
   await store.set(key,data,{metadata:{sha256:asset,bytes:data.length}});
  }
  await Promise.all(['part0','part1'].map(x=>store.delete(stage+x)));
  step='stripe key';
  const secret=globalThis.Netlify?.env?.get('STRIPE_PHONICS_TEST_KEY')??process.env.STRIPE_PHONICS_TEST_KEY;
  if(!/^(?:sk|rk)_test_[a-zA-Z0-9]+$/.test(secret||'')) return reply({ok:false,step},409);
  const headers={Authorization:'Bearer '+secret,Accept:'application/json'};
  step='stripe existing price';
  const old=await fetch('https://api.stripe.com/v1/prices?lookup_keys%5B%5D='+lookup+'&limit=3',{headers,signal:AbortSignal.timeout(8000),redirect:'error'});
  if(!old.ok)return reply({ok:false,step,stripeStatus:old.status},502);
  const found=(await old.json()).data;
  if(!Array.isArray(found)||found.length>1) return reply({ok:false,step},409);
  let price=found[0];
  if(!price){
   step='stripe create price';
   const body=new URLSearchParams({currency:'gbp',unit_amount:'224',lookup_key:lookup,'product_data[name]':'Hen & Bea: First Sounds','product_data[metadata][sapiver_scope]':'phonics_checkout_sandbox'});
   const rsp=await fetch('https://api.stripe.com/v1/prices',{method:'POST',headers:{...headers,'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':lookup},body,signal:AbortSignal.timeout(8000),redirect:'error'});
   if(!rsp.ok)return reply({ok:false,step,stripeStatus:rsp.status},502);
   price=await rsp.json();
  }
  step='stripe validation';
  if(price.livemode!==false||!price.active||price.type!=='one_time'||price.currency!=='gbp'||price.unit_amount!==224||!/^price_[A-Za-z0-9]+$/.test(price.id||'')) return reply({ok:false,step},409);
  return reply({ok:true,price:price.id,livemode:false,currency:'gbp',pence:224,sha256:asset});
 }catch{return reply({ok:false,step},502);}
};
