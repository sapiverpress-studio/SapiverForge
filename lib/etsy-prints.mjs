// Public-listings-only Etsy API adapter. No seller OAuth or write endpoints.
const API = 'https://api.etsy.com/v3/application';
const SHOP = 'SapiverPrints';

async function getJson(path, { keystring, sharedSecret, fetchImpl }) {
  const response = await fetchImpl(API + path, {
    headers: { 'x-api-key': keystring + ':' + sharedSecret, Accept: 'application/json' },
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) {
    const error = new Error('Etsy API HTTP ' + response.status + ' for ' + path.split('?')[0]);
    error.status = response.status;
    throw error;
  }
  const data = await response.json();
  if (!data || !Array.isArray(data.results)) throw new Error('Unexpected Etsy response shape');
  return data;
}

async function loadActiveListingIds({shopId, auth, maxListings}) {
  const pageSize = 100;
  const base = '/shops/' + shopId + '/listings/active?limit=' + pageSize;
  const first = await getJson(base + '&offset=0', auth);
  const count = first.count;
  if (!Number.isSafeInteger(count) || count < 0) throw new Error('Etsy active listing count is invalid');
  if (count > maxListings) throw new Error('Shop exceeds safe listing limit of ' + maxListings);
  function ids(page, offset) {
    if (page.count !== count || page.results.length !== Math.min(pageSize, count - offset))
      throw new Error('Etsy active catalogue changed or returned a partial page');
    const found = new Set();
    for (const row of page.results) {
      const id = Number(row.listing_id);
      if (Number(row.shop_id) !== shopId) throw new Error('Wrong Etsy shop ID in listing response');
      if (row.state !== 'active' || !Number.isSafeInteger(id) || id < 1 || found.has(id))
        throw new Error('Unexpected or duplicate active listing');
      found.add(id);
    }
    return found;
  }
  const firstIds = ids(first, 0);
  const merged = new Set(firstIds);
  for (let offset = pageSize; offset < count; offset += pageSize) {
    let next;
    try {
      next = await getJson(base + '&offset=' + offset, auth);
    } catch (error) {
      // Etsy can reject a positive offset on this endpoint even while reporting
      // more items. Opposite sorts can cover at most twice the page size. Never
      // publish an incomplete feed or infer that missing listings were removed.
      if (error.status !== 400 || offset !== pageSize || count > pageSize * 2) throw error;
      const oldest = ids(await getJson(base + '&offset=0&sort_on=created&sort_order=asc', auth), 0);
      for (const id of oldest) merged.add(id);
      if (merged.size !== count) throw new Error('Etsy rejected pagination and the oldest/newest pages did not cover the whole catalogue');
      return [...merged];
    }
    for (const id of ids(next, offset)) {
      if (merged.has(id)) throw new Error('Duplicate Etsy active listing across pages');
      merged.add(id);
    }
  }
  if (merged.size !== count) throw new Error('Etsy active catalogue is incomplete');
  return [...merged];
}

// Scheduled shop sync can consume the same complete seller-authorised IDs as
// the uploader audit, without storing another OAuth token or exposing private audit fields.
async function loadAuditedListingIds({url,shopId,fetchImpl,maxListings,now}) {
  let response;
  try{response=await fetchImpl(url,{redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(10000)});}
  catch{return null;}
  if(!response.ok)return null;
  const data=await response.json();
  if(data?.version!==1||data.shop!==SHOP||data.shopId!==shopId||!Number.isSafeInteger(data.checkedAt)||
     data.checkedAt>now||now-data.checkedAt>3600000||!Array.isArray(data.ids)||
     data.ids.length>maxListings||new Set(data.ids).size!==data.ids.length||
     data.ids.some(id=>!Number.isSafeInteger(id)||id<1))throw new Error('Verified Etsy audit ID snapshot is invalid');
  return data.ids;
}

export async function loadSapiverPrints({keystring, sharedSecret, fetchImpl = fetch, maxListings = 1000, auditedListingIdsUrl = null, now = Date.now()} = {}) {
  if (!keystring || !sharedSecret) throw new Error('ETSY_PRINTS_KEYSTRING and ETSY_PRINTS_SHARED_SECRET must both be set');
  const auth = { keystring, sharedSecret, fetchImpl };
  const found = await getJson('/shops?shop_name=' + encodeURIComponent(SHOP) + '&limit=100', auth);
  const match = found.results.find(s => s.shop_name?.toLowerCase() === SHOP.toLowerCase());
  const shopId = Number(match?.shop_id);
  if (!Number.isSafeInteger(shopId) || shopId <= 0) throw new Error('Exact Etsy shop SapiverPrints not found; refusing to sync a different shop');

  const auditedIds=auditedListingIdsUrl?await loadAuditedListingIds({url:auditedListingIdsUrl,shopId,fetchImpl,maxListings,now}):null;
  const listingIds = auditedIds ?? await loadActiveListingIds({shopId, auth, maxListings});

  const items = [];
  for (let index = 0; index < listingIds.length; index += 100) {
    const ids = listingIds.slice(index, index + 100);
    // getListingsByListingIds requires a comma-delimited list; includes=Images is a public association.
    const batch = await getJson('/listings/batch?listing_ids=' + ids.join(',') + '&includes=Images', auth);
    if(auditedIds){
      const confirmed=new Set(batch.results.filter(row=>Number(row.shop_id)===shopId&&row.state==='active').map(row=>Number(row.listing_id)));
      if(batch.results.length!==ids.length||confirmed.size!==ids.length||ids.some(id=>!confirmed.has(id)))
        throw new Error('Etsy listings changed after the seller audit; run a fresh uploader audit');
    }
    for (const row of batch.results) {
      const id = Number(row.listing_id);
      if (!ids.includes(id) || Number(row.shop_id) !== shopId || row.state !== 'active') continue;
      const images = Array.isArray(row.images) ? row.images : [];
      const photo = images.slice().sort((a,b) => (a.rank ?? 0) - (b.rank ?? 0))[0];
      const image = photo?.url_570xN || photo?.url_fullxfull;
      if (!image || !/^https:\/\/[^/]+\.etsystatic\.com\//i.test(image)) continue;
      const title = String(row.title || '').trim().slice(0, 220);
      if (!title) continue;
      const description = String(row.description || '').replace(/\s+/g, ' ').trim().slice(0, 190);
      items.push({
        id: id,
        title: title,
        description: description,
        image: image,
        imageAlt: String(photo.alt_text || title).slice(0, 220),
        url: 'https://www.etsy.com/listing/' + id
      });
    }
  }
  return { shop: SHOP, shopId, checkedAt: new Date().toISOString(), activeListingIds: listingIds, items };
}
