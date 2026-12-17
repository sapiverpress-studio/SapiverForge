"""Render a five-department entrance from the verified live shop snapshot."""
from pathlib import Path
from collections import Counter
from html.parser import HTMLParser
import re
import sys

site=Path(sys.argv[1])
shop=site/'shop'
front=(shop/'index.html').read_text()

def sub_once(data, pattern, replacement):
    result,n=re.subn(pattern,lambda match:replacement(match) if callable(replacement) else replacement,data,flags=re.S,count=1)
    if n!=1: raise ValueError('Missing expected shop markup: '+pattern)
    return result
def part(pattern,data=front):
    match=re.search(pattern,data,flags=re.S)
    if not match: raise ValueError('Missing expected shop content: '+pattern)
    return match[0]
def section(anchor):
    class Fragment(HTMLParser):
        active=None
        depth=0
        result=None
        void={'area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr'}
        lines=[0,*[m.end() for m in re.finditer(r'\n',front)]]
        def absolute_offset(self):
            line,col=self.getpos()
            return self.lines[line-1]+col
        def handle_starttag(self,tag,attrs):
            if tag in self.void or self.result is not None:return
            if self.active is None:
                if dict(attrs).get('id')==anchor:
                    self.active=(tag,self.absolute_offset())
                    self.depth=1
            elif tag==self.active[0]:self.depth+=1
        def handle_endtag(self,tag):
            if self.active is None or self.result is not None or tag!=self.active[0]:return
            self.depth-=1
            if not self.depth:
                self.result=front[self.active[1]:front.index('>',self.absolute_offset())+1]
    parser=Fragment()
    parser.feed(front)
    if not parser.result:raise ValueError('Missing shop section '+anchor)
    return parser.result
def inside_main(data):
    return part(r'<main\b[^>]*>.*?</main>',data)
def pack_links(data):
    return re.findall(r'href="(/shop/(?:phonics|activity)/[^"#]+/)"',data)

doors=[
    ('phonics','Phonics','/shop/phonics-packs/','Learn first sounds'),
    ('activity-packs','Activity Packs','/shop/activity-packs/','Print, play and explore'),
    ('books','Books','/shop/books/','Paperbacks and stories'),
    ('accessories','Accessories','/shop/accessories/','Shop the Hen &amp; Bea range'),
    ('craft-box','Craft Box','/shop/for-grown-ups/','Pens, crayons and more'),
]
def nav(active='', entrance=False):
    cls='hb-departments hb-doors' if entrance else 'hb-departments hb-compact'
    entries=[] if entrance else [('shop','Shop home','/shop/','')]
    entries+=doors
    html=''
    for ident,label,url,desc in entries:
        current=' aria-current="page"' if ident==active else ''
        anchor=f' id="{ident}"' if entrance else ''
        detail=f'<small>{desc}</small>' if entrance else ''
        html+=f'<a{anchor} href="{url}"{current}><span>{label}</span>{detail}</a>'
    return f'<nav class="{cls}" aria-label="Shop departments">{html}</nav>'
def replace_nav(page,active):
    return sub_once(page,r'<nav\b(?=[^>]*\baria-label="Shop departments")[^>]*>.*?</nav>',nav(active))
def add_css(page):
    return sub_once(page,r'</head>','<link rel="stylesheet" href="/shop/departments.css"></head>')
def write(path,content):
    p=shop/path
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(content)

main=inside_main(front)
phonics=section('phonics')+section('satpin-bundle-highlight')
activity=section('activity-packs')+section('single-editions')
assert len(set(pack_links(phonics)))==5 and len(set(pack_links(activity)))==16
coming=part(r'<section\b[^>]*>(?:(?!<section\b).)*?<h2\b[^>]*\bid="coming-soon"[^>]*>.*?</section>')
scene=part(r'<figure class="room-scene">.*?</figure>')
try:
    sales=section('shop-sales')
except ValueError:
    sales='<p id="shop-sales"><span data-shop-sales aria-live="polite"></span></p>'
helpers=''.join(re.findall(r'<script\b[^>]*>.*?</script>',main,re.S))
homeintro="""<section class="hb-intro" aria-labelledby="shop-title"><p class="hb-eyebrow">The Music House shop</p><h1 id="shop-title">Hen &amp; Bea Shop</h1><p>What shall we explore today?</p></section>"""
featured="""<section class="hb-display" aria-label="From the Music House">
"""+scene+"""
<article class="hb-feature">
<img src="/shop/merch/library-bag/library-bag-mockup.webp" width="800" height="800" loading="lazy" alt="Colour Your Own Library Bag, with Hen, Bea and Miss Pitch in black outline">
<div><p class="hb-eyebrow">Featured</p><h2>Colour Your Own Library Bag</h2><p>Colour the characters, then fill it with stories.</p><a href="/shop/merch/library-bag/">See the library bag</a></div>
</article></section>"""
home=homeintro+nav(entrance=True)+featured+sales
home+='<div class="hb-old-links" aria-label="Quick links"><a id="single-editions" href="/shop/activity-packs/#single-editions">Single-edition packs</a><a id="coming-soon" href="/shop/books/#coming-soon">Music stories coming soon</a><a id="library-bag" href="/shop/accessories/">Find the library bag in Accessories</a></div>'
home+=helpers
home=sub_once(front,r'(<main\b[^>]*>).*?(</main>)',lambda m:m[1]+home+m[2])
home=home.replace('Skip to products','Skip to shop departments')
write('index.html',add_css(home))

def category(slug,active,title,description,content):
    assert not (shop/slug/'index.html').exists()
    top='<header class="hb-category-head"><p class="hb-eyebrow">Hen &amp; Bea Shop</p><h1>'+title+'</h1><p>'+description+'</p></header>'
    page=sub_once(front,r'(<main\b[^>]*>).*?(</main>)',lambda m:m[1]+nav(active)+top+content+m[2])
    page=sub_once(page,r'<title>.*?</title>',f'<title>{title} | Hen &amp; Bea Shop</title>')
    page=re.sub(r'<link\b[^>]*rel=["\x27]canonical["\x27][^>]*>','',page)
    page=re.sub(r'<meta\b[^>]*name=["\x27]description["\x27][^>]*>','',page)
    page=sub_once(page,r'</head>',f'<link rel="canonical" href="https://suite.sapiverpress.co.uk/shop/{slug}/"><meta name="description" content="{description}"></head>')
    # Keep repo-relative images and styles resolvable from the new pages.
    page=re.sub(r'(\b(?:src|href)=")(?!/|#|[a-z][a-z0-9+.-]*:)([^"]+)"',r'\1/shop/\2"',page,flags=re.I)
    write(slug+'/index.html',add_css(page))

category('phonics-packs','phonics','Phonics','Four SATPIN printable packs and a complete bundle.',phonics)
category('activity-packs','activity-packs','Activity Packs','Choose from three-age bundles or single-edition activity packs.',activity)
for path,active in [('books/index.html','books'),('accessories/index.html','accessories'),('for-grown-ups/index.html','craft-box'),('merch/library-bag/index.html','accessories')]:
    page=(shop/path).read_text()
    if active=='books' and 'id="coming-soon"' not in page:
        page=sub_once(page,r'</main>',coming+'</main>')
    write(path,add_css(replace_nav(page,active)))

after=''.join(inside_main((shop/p/'index.html').read_text()) for p in ['phonics-packs','activity-packs'])
assert Counter(pack_links(after))==Counter(pack_links(phonics+activity)), 'Pack links changed'
assert not pack_links(inside_main((shop/'index.html').read_text())), 'Product catalogue is still on the entrance'
