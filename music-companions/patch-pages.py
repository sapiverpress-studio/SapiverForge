from pathlib import Path
from html import escape as e
import sys,json
base=Path(sys.argv[1]); assets=Path(sys.argv[2]); spec=json.loads((Path(__file__).parent/'catalog.json').read_text()); p=base/'shop/books'
sec='/shop/books/activity-packs/'
section=p/'activity-packs';section.mkdir(parents=True,exist_ok=True)
style='''<style>.companion-panel{padding:1.2rem;border:1px solid #c8d6c8;border-radius:1rem;background:#f3f6ee}.companion-panel .music-buy{margin:.45rem 0}.companion-help{margin:.4rem 0;color:#3c5145}.companion-preview{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.65rem;padding:0;list-style:none}.companion-preview img{width:100%;height:auto;border:1px solid #ccd5cb;border-radius:.4rem;display:block}.companion-preview a{text-decoration:underline}.companion-grid img{object-fit:contain!important;aspect-ratio:0.707!important}@media(max-width:520px){.companion-preview{grid-template-columns:1fr 1fr}.companion-panel{padding:.8rem}}</style>'''
def img(name,alt,extra=''):
 return f'<img src="{e(name)}" alt="{e(alt)}" width="560" height="792" {extra}>'
def url(b):return sec+b['slug']+'/'
def buylink(sku):return '/api/phonics-live?action=review&amp;pack='+sku
def layout(title,body):
 return f'''<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{e(title)} | Hen &amp; Bea Books</title><link rel="stylesheet" href="/shop/books/music-books.css">{style}</head><body class="music-page"><header><nav aria-label="Shop"><a href="/shop/">Hen &amp; Bea Shop</a><a href="/shop/books/">Books</a><a href="{sec}">Music Activity Packs</a></nav></header><main id="main">{body}</main><footer><a href="/shop/phonics/privacy/">Order privacy</a> · <a href="mailto:support@sapiverpress.co.uk">Order help</a> · Published by Sapiver Press</footer></body></html>'''
def put(f,s):f.write_text(s,encoding='utf-8')
html=p/'index.html';raw=html.read_text()
needle='</section>'
pos=raw.index('id="interactive-music-books"')
stop=raw.index(needle,pos)+len(needle)
catalog_link=f'<section id="music-activity-packs"><div class="companion-panel"><p class="kicker">PRINTABLE COMPANIONS</p><h2>Keep the music going</h2><p>Choose the activity pack that goes with your story. Each one has its own music exercises, puzzles and scenes to colour.</p><a class="music-buy" href="{sec}">Browse Music Activity Packs · £1.99 each</a></div></section>'
assert 'id="music-activity-packs"' not in raw
raw=raw[:stop]+catalog_link+raw[stop:]
raw=raw.replace('</head>',style+'</head>',1)
put(html,raw)
grid=[]
for g in spec:
 s=g['slug'];book='/shop/books/'+s+'/'; href=url(g); bookdir=p/s
 a=section/s;a.mkdir(parents=True,exist_ok=True)
 for tag in ['cover','exercise','maze','colour']:
  data=(assets/f'{s}-{tag}.webp').read_bytes()
  assert len(data)<350_000
  (a/f'{tag}.webp').write_bytes(data)
 raw=(bookdir/'index.html').read_text()
 primary=buylink(s)
 assert raw.count(primary)==2
 pat='</a><p class="music-cta-note">'
 assert raw.count(pat)==1
 panel=f'''</a><aside class="companion-panel" aria-label="Optional matching activity pack"><p class="kicker">KEEP THE MUSIC GOING</p><h2>Add the matching activity pack for £1.99</h2><p>{e(g['perk'])} Get the interactive story and one printable activity pack as two separate PDFs.</p><a class="music-buy" href="{buylink(s+'-with-activity-pack')}">Buy book + pack · £6.99</a><p class="companion-help"><a href="{href}">Look inside the activity pack</a> · The book alone is still £5.00.</p></aside><p class="music-cta-note">'''
 put(bookdir/'index.html',raw.replace(pat,panel).replace('</head>',style+'</head>',1))
 t=e(g['title'])
 examples=[]
 for tag,label in [('exercise','Music exercise'),('maze','Treble-clef maze'),('colour','Colouring page')]:
  examples.append(f'<li><a href="{tag}.webp">{img(tag+".webp",label+" from "+g["title"])}{label}</a></li>')
 body=f'''<div class="music-hero"><div>{img('cover.webp',g['title']+' activity pack cover','class="music-cover"')}</div><div><p class="kicker">MUSIC HOUSE STORY COMPANION</p><h1>{t}<br>Music Activity Pack</h1><p class="music-price">£1.99</p><p>{e(g['perk'])}</p><p>41 A4 pages: 36 activities and four pages of answers, plus the cover. One PDF download. No instrument needed.</p><a class="music-buy" href="{buylink(s+'-activity-pack')}">Buy the activity pack · £1.99</a><p class="music-cta-note">One-off purchase · UK billing address · Nothing is posted</p><p><a href="{book}">Looking for the storybook? See the book and pack option.</a></p></div></div><section><h2>Look inside</h2><ul class="companion-preview">{''.join(examples)}</ul><p>Music Code Lab, word searches and creative activities are also included.</p></section><p><a href="{sec}">Back to Music Activity Packs</a></p>'''
 put(a/'index.html',layout(g['title']+' Music Activity Pack',body))
 grid.append(f'<li><a href="{href}">{img(href+"cover.webp","",'loading="lazy"')}<span><small>£1.99 · Printable PDF</small><strong>{t}</strong><small>{e(g["focus"])}</small></span></a></li>')
put(section/'index.html',layout('Music Activity Packs',f'<p class="kicker">HEN &amp; BEA BOOKS</p><h1>Music Activity Packs</h1><p>Keep the music going after the story. Pick a matching pack or use it on its own. Each contains 36 activity pages, a cover and four pages of answers.</p><ul class="music-grid companion-grid">{"".join(grid)}</ul><p><a href="/shop/books/">Back to all books</a></p>'))
print('COMPANION_STATIC_PAGES_OK',len(grid))
