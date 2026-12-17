import {createHash} from 'node:crypto';
import {BAG} from './allthe-library-bag.mjs';

// Only a read-only Stripe price lookup and a supplier estimate can set readiness.
// The result is bound to this release and the selected price/cost limit.
export async function ensureBagLaunch({priceId,cap,supplierOrdersEnabled,get,put,readPrice,quote,now=Date.now}){
 if(!supplierOrdersEnabled||!/^price_[A-Za-z0-9]{8,160}$/.test(priceId??'')||
    !Number.isSafeInteger(cap)||cap<1||cap>=BAG.pence)return false;
 const key=createHash('sha256').update(JSON.stringify(['bag-release-v1',BAG.sku,priceId,cap])).digest('hex');
 try{
  const row=await get(key);
  if(row?.data?.state==='ready')return true;
  const t=now();
  if(row?.data?.until>t)return false;
  if(!await put(key,{state:'checking',until:t+120000},row?.version??null))return false;
  const [p,total]=await Promise.all([readPrice(),quote()]);
  const correct=p?.id===priceId&&p?.product==='prod_hen_bea_library_bag_natural_v1'&&p.active===true&&
    p.livemode===true&&p.type==='one_time'&&p.currency==='gbp'&&p.unit_amount===BAG.pence&&!p.recurring&&!p.custom_unit_amount;
  if(!correct||!Number.isSafeInteger(total)||total<1||total>cap)return false;
  const claim=await get(key);
  if(claim?.data?.state!=='checking'||claim.data.until!==t+120000)return false;
  return !!(await put(key,{state:'ready',verifiedAt:t},claim.version));
 }catch{return false;}
}
