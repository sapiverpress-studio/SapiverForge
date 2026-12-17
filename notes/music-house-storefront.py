from pathlib import Path
import re
import sys
from urllib.parse import urljoin

file=Path(sys.argv[1])/'shop/index.html'
page=file.read_text()
def replace(pattern, fn):
    global page
    page,n=re.subn(pattern,fn if callable(fn) else lambda _:fn,page,count=1,flags=re.S)
    assert n==1,pattern
replace(r'<link rel="stylesheet" href="/shop/departments\.css">',lambda m:m[0]+'<link rel="stylesheet" href="/shop/music-house-storefront.css">')
replace(r'<body(?:\s[^>]*)?>',lambda m:m[0][:-1]+' data-music-house-shop>')
replace(r'(<div\b[^>]*class="hb-old-links"[^>]*>)',r'<div class="hb-old-links" aria-label="More from Hen &amp; Bea">')
replace(r'<p class="hb-eyebrow">The Music House shop</p>',r'<p class="hb-eyebrow">Welcome to the Music House</p>')
replace(r'<p>What shall we explore today\?</p>',r'<p>Pick a shelf to explore.</p>')
# Keep the actual brand illustration and original accessible fallback.
match=re.search(r'<figure class="room-scene">.*?</figure>',page,re.S)
assert match and '/shop/images/a8ddeda01fb9705729f6702e.webp' in match[0]
room=match[0].replace('class="room-scene"','class="room-scene hb-room-mural"')
page=page[:match.start()]+page[match.end():]
replace(r'<body(?:\s[^>]*)?>',lambda m:m[0]+room)
root=file.parent
def pack_art(path,kind):
    source=(root/path).read_text()
    source=source[source.index('id="'+kind+'"'):]
    return re.search(r'<img\b[^>]*\bsrc="([^"]+)"',source)[1]
phonics=pack_art('phonics-packs/index.html','phonics')
activity=pack_art('activity-packs/index.html','activity-packs')
craft=(root/'for-grown-ups/index.html').read_text()
book=urljoin('/shop/for-grown-ups/',re.search(r'<img\b[^>]*\bsrc="([^"]*winter-canal-walk\.webp)"',craft)[1])
art={'phonics':phonics,'activity-packs':activity,'books':book,'accessories':'/shop/merch/library-bag/library-bag-mockup.webp'}
def build_shelves(m):
    links=[]
    for a in re.finditer(r'<a id="([^"]+)"[^>]*>.*?</a>',m[0],re.S):
        kid=a[1]
        if kid=='craft-box':
            display='<span class="hb-stock-object hb-craft-drawer" aria-hidden="true"><i></i><i></i><i></i><i></i><b></b></span>'
        else:
            display=f'<span class="hb-stock-object"><img src="{art[kid]}" alt="" width="108" height="126"></span>'
        entry=a[0].replace('><span>','>'+display+'<span class="hb-stock-label">',1)
        links.append(entry)
    assert len(links)==5
    return '<nav class="hb-departments hb-doors" aria-label="Shop departments"><div class="hb-wood-shelf hb-wood-primary">'+''.join(links[:3])+'</div><div class="hb-wood-shelf hb-wood-secondary">'+''.join(links[3:])+'</div></nav>'
replace(r'<nav\b[^>]+class="hb-departments hb-doors"[^>]*>.*?</nav>',build_shelves)
assert page.count('class="hb-feature"')==1
for path in ['phonics-packs/index.html','activity-packs/index.html']:
    shelf_file=root/path
    cat=shelf_file.read_text()
    cat,n=re.subn(r'<body(\s[^>]*)?>',lambda m:m[0][:-1]+' data-music-house-shelves>',cat,count=1)
    assert n==1
    cat,n=re.subn(r'</head>','<link rel="stylesheet" href="/shop/music-house-storefront.css"></head>',cat,count=1)
    assert n==1
    shelf_file.write_text(cat)
file.write_text(page)
