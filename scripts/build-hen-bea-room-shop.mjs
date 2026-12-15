// Build only the direct Hen & Bea storefront. The Etsy/Amazon catalogue is independent.
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const read=f=>readFileSync(resolve(root,f),'utf8');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cat=JSON.parse(read('data/hen-bea-shop.json'));
const visible=cat.products.filter(p=>p.published===true);
const money=p=>new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(p/100);
const unique=new Set();
const sections=Object.entries(cat.categories).map(([group,label])=>{
 const items=visible.filter(p=>p.category===group);
 if(!items.length)return '';
 const cards=items.map(p=>{
  if(!/^[a-z0-9-]+$/.test(p.slug)||unique.has(p.slug)||!/^\/shop\/(?:[a-z0-9-]+\/)+$/.test(p.page)||!Number.isSafeInteger(p.pricePence)||p.pricePence<1||![p.badge,p.name,p.blurb,p.format].every(s=>typeof s==='string'&&s.trim()))throw Error('Invalid or duplicate product: '+p.slug);
  unique.add(p.slug);
  const page=read('public'+p.page+'index.html');
  const tag=page.match(/<figure class="stage"><img\b([^>]+)>/)?.[1];
  const src=tag?.match(/\bsrc="(data:image\/webp;base64,[A-Za-z0-9+/=]+)"/)?.[1];
  const size=tag?.match(/\bwidth="(\d+)" height="(\d+)"/);
  if(!src||!size||!page.includes(money(p.pricePence)))throw Error('Missing approved real cover or product price differs: '+p.slug);
  return '<section aria-label="Available to buy" class="feature room-display"><a class="visual" href="'+p.page+'" aria-label="See inside '+esc(p.name)+'"><img src="'+src+'" width="'+size[1]+'" height="'+size[2]+'" alt="Cover of '+esc(p.name)+'" fetchpriority="'+(unique.size===1?'high':'low')+'"></a><div class="feature-copy"><p class="eyebrow">ON THE BOOKSHELF · '+esc(p.badge)+'</p><h2>'+esc(p.name)+'</h2><p>'+esc(p.blurb)+'</p><p class="format">'+esc(p.format)+'</p><p class="price">'+money(p.pricePence)+'</p><a class="button" href="'+p.page+'" aria-label="See inside and buy '+esc(p.name)+'">See inside &amp; buy</a></div></section>';
 }).join('\n');
 return '<section class="catalogue-shelf" aria-label="'+esc(label)+'">'+(visible.length>1?'<h2>'+esc(label)+'</h2>':'')+cards+'</section>';
}).filter(Boolean);
if(unique.size!==visible.length)throw Error('A published item has no recognised category');
const tpl=read('templates/hen-bea-room-shop.html');
const marker='<!-- HEN_BEA_SHELVES -->';
if(tpl.split(marker).length!==2||!sections.length)throw Error('No verified products or missing room template');
const html=tpl.replace(marker,sections.join('\n'));
const dest=resolve(root,'public/shop/index.html');
if(process.argv.includes('--check')){
 if(readFileSync(dest,'utf8')!==html)throw Error('Rebuild the Hen & Bea storefront before release');
}else writeFileSync(dest,html);
console.log('Verified '+visible.length+' published direct products across '+sections.length+' shelves');
