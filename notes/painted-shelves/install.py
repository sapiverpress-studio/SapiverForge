"""Install only the approved shop entrance into the verified live snapshot."""
from pathlib import Path
import sys,re
root=Path(sys.argv[1])
source=Path(sys.argv[2])
path=root/'shop/index.html'
old=path.read_text()
new=old
def one(pattern,replace):
    global new
    new,n=re.subn(pattern,replace if callable(replace) else lambda _:replace,new,flags=re.S,count=1)
    assert n==1,pattern
assert 'class="hb-departments hb-doors"' in old and 'hb-room-mural' not in old
svg=(source/'shop-wall.svg').read_text()
assert len(re.findall(r'<a role="link" tabindex="0" href="/shop/',svg))==5
assert '/shop/images/music-house-piano.webp' in svg
for path_name,anchor in [('phonics-packs','phonics'),('activity-packs','activity-packs'),('books','books'),('accessories','accessories'),('for-grown-ups','craft-box')]:
    svg=svg.replace(f'<a role="link" tabindex="0" href="/shop/{path_name}/"',f'<a id="{anchor}" role="link" tabindex="0" href="/shop/{path_name}/"')
one(r'</head>','<link rel="preload" as="image" href="/shop/images/music-house-piano.webp"><link rel="stylesheet" href="/shop/illustrated-shop.css"></head>')
one(r'<body\b[^>]*>',lambda m:m[0][:-1]+' data-hb-book-shop>')
main=re.search(r'<main\b[^>]*>.*?</main>',old,re.S)[0]
badge=re.search(r'<p\b(?=[^>]*\bid="shop-sales")[^>]*>.*?</p>',main,re.S)
sales=badge[0] if badge else '<p id="shop-sales"><span data-shop-sales aria-live="polite"></span></p>'
scripts=''.join(re.findall(r'<script\b[^>]*>.*?</script>',main,re.S))
extras="""<div class="hb-bookshop-links" aria-label="More from Hen &amp; Bea"><a href="https://henandbeas-musichouse.netlify.app/music-stories/">Free Music House activities</a><a id="single-editions" href="/shop/activity-packs/#single-editions">Single-edition packs</a><a id="coming-soon" href="/shop/books/#coming-soon">Music stories coming soon</a><a id="library-bag" href="/shop/merch/library-bag/">Library Bag</a></div>"""
one(r'(<main\b[^>]*>).*?(</main>)',lambda m:m[1]+'<h1 class="hb-sr-only">Hen &amp; Bea Shop</h1>'+svg+sales+extras+scripts+m[2])
path.write_text(new)
