"""Apply the shop navigation to a hash-verified storefront snapshot."""
from pathlib import Path
import re
import sys

root=Path(sys.argv[1])
def read(path): return (root/path).read_text()
def write(path, data):
    file=root/path
    file.parent.mkdir(parents=True,exist_ok=True)
    file.write_text(data)
def once(data, pattern, result):
    out,n=re.subn(pattern,result,data,count=1,flags=re.S)
    if n!=1: raise ValueError('Expected storefront content missing: '+pattern)
    return out

css="""<style>
.hb-departments{box-sizing:border-box;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;width:100%;max-width:1100px;margin:12px auto 16px;padding:0 12px}
.hb-departments a{box-sizing:border-box;display:flex;align-items:center;justify-content:center;min-height:44px;padding:8px;text-align:center;border:1px solid #b7c9b3;border-radius:12px;background:#f4f8ec;color:#263f33;font:700 1rem/1.25 ShopNavigation,Andika,system-ui,sans-serif;text-decoration:none}
.hb-departments a[aria-current=page]{color:#fff;background:#315946;border-color:#315946}
.hb-departments a:focus-visible{outline:3px solid #875536;outline-offset:2px}
@media(min-width:660px){.hb-departments{display:flex;flex-wrap:wrap;justify-content:center}.hb-departments a{min-width:130px}}
@font-face{font-family:ShopNavigation;src:url('/shop/merch/library-bag/Andika-Bold.woff2') format('woff2');font-weight:700;font-display:swap}
</style>"""
kind=[('accessories','Accessories','/shop/accessories/'),('craft','Craft Box','/shop/for-grown-ups/'),('books','Books','/shop/books/'),('home','Shop home','/shop/')]
def navigation(current):
    return '<nav class="hb-departments" aria-label="Shop departments">'+''.join(
        f'<a href="{url}"'+(' aria-current="page"' if name==current else '')+f'>{label}</a>'
        for name,label,url in kind)+'</nav>'
def insert_nav(page,current):
    page=once(page,r'</head>',lambda m:css+'</head>')
    if current=='home' or '<title>Accessories |' in page:
        return once(page,r'(<main\b[^>]*>)',lambda m:m[0]+navigation(current))
    return once(page,r'(<main\b[^>]*>)',lambda m:navigation(current)+m[0])

shop=read('shop/index.html')
bag=re.search(r'<section id="library-bag"[\s\S]*?</section>',shop)
assert bag and '/shop/merch/library-bag/' in bag[0]
shop=once(shop,r'<section id="library-bag"[\s\S]*?</section>',lambda _: '<aside id="library-bag" class="extras"><p>Looking for the Colour Your Own Library Bag? <a href="/shop/accessories/">Browse Accessories</a>.</p></aside>')
shop=once(shop,r'<a href="#library-bag">Library bag</a>', '')
shop=shop.replace('SAPIVER PRESS · PRINTABLE LEARNING PACKS','SAPIVER PRESS · HEN &amp; BEA')
shop=shop.replace('Printable packs from Hen, Bea and Miss Pitch.','Printable packs, books and accessories from Hen, Bea and Miss Pitch.')
write('shop/index.html',insert_nav(shop,'home'))

craft=read('shop/for-grown-ups/index.html')
assert all(term in craft for term in ['id="colouring-pens"','Advertising disclosure','Books by Hen &amp; Bea','sapiverpres03-21'])
write('shop/for-grown-ups/index.html',insert_nav(craft,'craft'))
books=read('shop/books/index.html')
write('shop/books/index.html',insert_nav(books,'books'))
bag_page=read('shop/merch/library-bag/index.html')
write('shop/merch/library-bag/index.html',insert_nav(bag_page,'accessories'))

assert not (root/'shop/accessories/index.html').exists(), 'An Accessories page already exists'
accessories="""<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="Shop Hen &amp; Bea’s own accessories, starting with the Colour Your Own Library Bag.">
<title>Accessories | Hen &amp; Bea Shop</title>
<link rel="canonical" href="https://suite.sapiverpress.co.uk/shop/accessories/">
<style>
@font-face{font-family:Andika;src:url('/shop/merch/library-bag/Andika-Regular.woff2') format('woff2');font-weight:400;font-display:swap}
@font-face{font-family:Andika;src:url('/shop/merch/library-bag/Andika-Bold.woff2') format('woff2');font-weight:700;font-display:swap}
*{box-sizing:border-box}body{margin:0;color:#263f33;background:#f8f4e9;font:1rem/1.5 Andika,system-ui,sans-serif}a{color:inherit}
header,footer{background:#e9efe1;border-block:1px solid #c9d6c3}.hb-brand,footer p{width:min(100% - 32px,1000px);margin:0 auto;padding:12px 0}.hb-brand a{font-weight:700}
main{width:min(100% - 24px,980px);margin:auto;padding:0 0 28px}.hb-intro,.hb-shelf{margin:0 6px 16px}.hb-kicker{font-weight:700;letter-spacing:.08em;font-size:.8rem;text-transform:uppercase;margin:0}
h1{font-size:clamp(2rem,6vw,3.5rem);margin:.1em 0;line-height:1.15}h2{line-height:1.2;margin-top:0}p{margin:.5em 0}
.hb-product{background:#fffcf4;border:1px solid #d6ccb4;border-radius:18px;overflow:hidden;margin:0;display:grid;gap:0;max-width:780px}
.hb-product figure{margin:0;background:#ece2ce}.hb-product img{display:block;width:100%;height:auto;max-height:340px;object-fit:contain}
.hb-product div{padding:18px}.hb-product strong{font-size:1.2em}
.hb-open{display:inline-flex;align-items:center;min-height:44px;padding:8px 16px;border-radius:9px;color:#fff;background:#315946;font-weight:700;text-decoration:none}
a:focus-visible{outline:3px solid #875536;outline-offset:3px}
@media(min-width:660px){.hb-product{grid-template-columns:minmax(0,330px) minmax(0,1fr)}.hb-product div{align-self:center;padding:24px}}
</style></head><body>
<header><p class="hb-brand"><a href="/shop/">Hen &amp; Bea Shop</a></p></header>
<main id="main"><div class="hb-intro"><p class="hb-kicker">From Hen &amp; Bea</p><h1>Accessories</h1><p>Things to use and keep, from the Hen &amp; Bea shop.</p></div>
<section class="hb-shelf" aria-labelledby="available"><h2 id="available">Shop accessories</h2>
<article class="hb-product"><figure><img src="/shop/merch/library-bag/library-bag-mockup.webp" alt="Natural cotton library bag with Hen, Bea and Miss Pitch in black outline" width="800" height="800" fetchpriority="high"></figure>
<div><h3>Colour Your Own Library Bag</h3><p>Colour the characters, then fill your bag with favourite books.</p><p><strong>£19.99</strong> including standard delivery to eligible mainland postcodes.</p><p><a class="hb-open" href="/shop/merch/library-bag/">View the library bag</a></p></div></article></section>
</main><footer><p>Looking for pens, crayons or colouring books? <a href="/shop/for-grown-ups/">Visit Craft Box</a>.</p></footer></body></html>
"""
write('shop/accessories/index.html',insert_nav(accessories,'accessories'))
