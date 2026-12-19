"""Build final static bookstore assets, preserving the existing Books shelf paperback section."""
import html, json, re, shutil, subprocess, sys
from html.parser import HTMLParser
from hashlib import sha256
from pathlib import Path

from PIL import Image, ImageOps
root, retail = map(lambda s: Path(s).resolve(),sys.argv[1:3])
publication=Path(__file__).resolve().parent
books=json.loads((publication/'books.json').read_text())
assert len(books)==7
SHOP='/shop/books/'
DEMO='https://henandbeas-musichouse.netlify.app/music-stories'
shelf=root/'public/shop/books'
assert shelf.is_dir() and (shelf/'index.html').is_file()
bundle={'slug':'music-house-bundle','title':'Hen & Bea’s Music House: All Seven Books','focus':'Start with sound and end by following a score','hook':'Seven stories, one musical journey.','intro':'Start with loud, quiet, fast and slow. Follow Hen, Bea and Miss Pitch through pulse, pitch, rhythm, scales and chords, then bring the ideas together in the final show.'}
all_products=books+[bundle]
e=lambda value:html.escape(str(value),quote=True)
url=lambda o:SHOP+o['slug']+'/'
contents=lambda f: f.read_text(encoding='utf-8')
def put(path,text):
 path.parent.mkdir(parents=True,exist_ok=True)
 path.write_text(text,encoding='utf-8')
def media(path):
 p=subprocess.run(['ffprobe','-v','error','-show_entries','stream=codec_type:format=duration','-of','json',str(path)],capture_output=True,text=True,check=True)
 m=json.loads(p.stdout)
 t=float(m['format']['duration'])
 assert {'audio','video'}.issubset({s['codec_type'] for s in m['streams']}) and 8<=t<=65 and 0<path.stat().st_size<=20_000_000, (path,t)
def cover_url(o):
 return url(o)+'cover.webp'
for i,o in enumerate(books,1):
 s=o['slug'];out=shelf/s
 out.mkdir(exist_ok=True)
 with Image.open(retail/'covers'/f'{s}.png') as master:
  assert master.width>=600 and master.height>=600 and abs(master.width/master.height-1)<.07
  img=ImageOps.contain(master.convert('RGB'),(900,900),Image.Resampling.LANCZOS)
  img.save(out/'cover.webp','WEBP',quality=89,method=6)
 for j in (1,2):
  # Print the real story and grown-up spread from this exact release, not recreated artwork.
  pdf=retail/'pdf'/f'{s}.pdf'
  assert pdf.is_file()
  n=subprocess.run(['pdfinfo',str(pdf)],text=True,capture_output=True,check=True)
  p=int(re.search(r'^Pages:\s+(\d+)$',n.stdout,re.M).group(1))
  assert p in (o['pages'],o['pages']+1)
  pa=(6 if j==1 else 7)+(p-o['pages'])
  prefix=out/f'excerpt-{j}-temp'
  subprocess.run(['pdftoppm','-f',str(pa),'-l',str(pa),'-singlefile','-scale-to','925','-png',str(pdf),str(prefix)],check=True)
  tmp=prefix.with_suffix('.png')
  with Image.open(tmp) as img:
   img.convert('RGB').save(out/f'excerpt-{j}.webp','WEBP',quality=90,method=6)
  tmp.unlink()
bdir=shelf/bundle['slug'];bdir.mkdir(exist_ok=True)
with Image.open(retail/'covers/music-house-bundle.png') as bundle_art:
 assert bundle_art.width>=600 and bundle_art.height>=600
 preview=ImageOps.contain(bundle_art.convert('RGB'),(1060,1060),Image.Resampling.LANCZOS)
 preview.save(bdir/'cover.webp','WEBP',quality=91,method=6)
video_hashes=set()
for o in all_products:
 s=o['slug']; video=retail/'video'/f'{s}.mp4'; media(video)
 h=sha256(video.read_bytes()).hexdigest()
 assert h not in video_hashes,'Each listing requires a distinct presenter video: '+s
 video_hashes.add(h)
 shutil.copyfile(video,shelf/s/'video.mp4')
css="""@font-face{font-family:HenAndika;src:url('/shop/merch/library-bag/Andika-Regular.woff2') format('woff2');font-display:swap}
:root{--paper:#fff9ed;--cream:#ecddbf;--ink:#20372a;--live:#31594a;--rust:#92442f;--border:#b29e81}
.music-catalogue,.music-page{font-family:HenAndika,system-ui,sans-serif;color:var(--ink);line-height:1.58}
.music-page{margin:0;background:var(--paper)}
.music-page main,.music-page header,.music-page footer{max-width:1130px;margin:auto;padding:1.15rem}
.music-page header nav{display:flex;gap:1.25rem;flex-wrap:wrap}.music-page header nav a{display:inline-flex;align-items:center;min-height:44px}
.music-page a,.music-catalogue a{color:var(--live);text-underline-offset:.16em}
.music-page a:focus-visible,.music-catalogue a:focus-visible{outline:3px solid var(--rust);outline-offset:4px}
.music-page h1,.music-catalogue h2{line-height:1.12;margin:.35em 0 .55em;font-size:clamp(2rem,6vw,3.35rem)}
.music-page h2{line-height:1.2;font-size:clamp(1.3rem,4vw,2rem)}
.music-page .kicker,.music-catalogue .kicker{color:var(--rust);font-size:.88rem;letter-spacing:.08em;text-transform:uppercase;font-weight:bold}
.music-hero{display:grid;grid-template-columns:minmax(260px,1fr) minmax(265px,1.1fr);gap:clamp(1rem,4vw,3rem);align-items:start}
.music-cover{display:block;width:100%;height:auto;border-radius:.8rem;border:1px solid var(--border);box-sizing:border-box}
.music-buy{display:inline-block;background:var(--live);color:white!important;padding:.8em 1.2em;border-radius:.55rem;text-decoration:none!important;font-weight:bold;border:2px solid var(--live)}
.music-price{display:block;font-size:1.55rem;font-weight:bold;margin:.6em 0;color:var(--ink)}
.music-cta-note{font-size:.9rem;margin:.6em 0}.music-shop-shortcuts{display:flex;flex-wrap:wrap;gap:.45rem 1rem;margin:.75rem 0}.music-shop-shortcuts a:not(.music-buy){display:inline-flex;align-items:center;min-height:44px;padding:.1rem .2rem}.music-mp4-help{font-size:.9rem}
.music-grid{display:grid;gap:.9rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,185px),1fr));list-style:none;padding:0;margin:1rem 0}
.music-grid li{background:var(--paper);border:1px solid var(--border);border-bottom:5px solid #8f7352;border-radius:.55rem;overflow:hidden;display:flex}
.music-grid li a{display:flex;flex:1;flex-direction:column;text-decoration:none;color:var(--ink)}
.music-grid li span{padding:.65rem;display:grid;gap:.3rem}
.music-grid li img{width:100%;height:auto;display:block;aspect-ratio:1;object-fit:cover;background:var(--cream)}
.music-grid strong{color:var(--ink);line-height:1.26}.music-grid small{font-size:.82rem;color:#3e5144}
.music-bundle-box{margin:1.1rem 0;padding:1rem;border:1px solid var(--border);background:#f2e6ca;border-radius:.8rem}
.music-showcase{display:grid;grid-template-columns:minmax(240px,45%) minmax(200px,1fr);gap:1rem;align-items:start}
.music-showcase video{width:min(100%,360px);aspect-ratio:9/16;max-height:520px;background:#213327;border-radius:.75rem;display:block}
.music-previews{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.85rem}
.music-previews figure{margin:0}.music-previews img{width:100%;height:auto;border:1px solid var(--border);border-radius:.45rem}
.music-page section{margin-top:1.5rem;scroll-margin-top:1rem}.music-page footer{border-top:1px solid var(--border);margin-top:2rem}
@media(max-width:620px){.music-hero,.music-showcase{grid-template-columns:1fr}.music-hero>div:first-child{width:min(100%,260px);margin-inline:auto}.music-hero{gap:.75rem}.music-hero p{margin-block:.45em}.music-hero h1{font-size:clamp(1.7rem,7vw,2.35rem)}.music-shop-shortcuts .music-buy{padding:.55rem .75rem}.music-page header{padding-block:.35rem}.music-page main,.music-page header,.music-page footer{padding:.85rem}.music-buy{display:block;text-align:center}.music-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
"""
put(shelf/'music-books.css',css)
def item(o,i):
 return f'<li><a href="{url(o)}"><img src="{cover_url(o)}" alt="" width="900" height="900" loading="lazy"><span><small>Book {i} · £5.00</small><strong>{e(o["title"])}</strong><small>{e(o["focus"])}</small></span></a></li>'
def grid(seq=books):
 return '<ol class="music-grid">'+''.join(item(o,books.index(o)+1) for o in seq)+'</ol>'
bundle_box=f'<div class="music-bundle-box"><p class="kicker">The complete series</p><h3>All seven Music House books</h3><p>Get all seven interactive PDFs for <strong>£25.00</strong>. That’s £10.00 less than buying each book separately. Each book has its own download.</p><a class="music-buy" href="{url(bundle)}">See the seven-book bundle · £25.00</a></div>'
headings=['Interactive music storybooks','The seven stories']
newsec=f'''<section class="music-catalogue" aria-labelledby="music-storybooks" id="interactive-music-books">
<p class="kicker">Digital bookshop · Hen &amp; Bea’s Music House</p>
<h2 id="music-storybooks">Interactive music storybooks</h2>
<div class="music-shop-shortcuts"><a class="music-buy" href="{url(bundle)}">All seven books · £25.00</a><a href="#music-individual-books">Browse £5 books</a></div>
<p>Read an illustrated story together, turn to the grown-up notes, then tap to play. Each book links to four online activities. No instrument or sign-in needed.</p>
{bundle_box}<div id="music-individual-books">{grid()}</div><p><a href="{DEMO}/">Explore the free Music House games</a> before you choose a book.</p>
</section>'''
# Preserve original HTML bytes except the explicitly scoped Coming Soon music story section and stylesheet link.
class Sections(HTMLParser):
 def __init__(self,src):
  super().__init__(convert_charrefs=False);self.src=src;self.offsets=[0];self.stack=[];self.matches=[]
  for m in re.finditer('\n',src):self.offsets.append(m.end())
 def at(self):
  l,c=self.getpos();return self.offsets[l-1]+c
 def handle_starttag(self,tag,attrs):
  if tag in ('section','aside','article','div'):
   self.stack.append((tag,self.at()))
 def handle_endtag(self,tag):
  if tag in ('section','aside','article','div'):
   for k in range(len(self.stack)-1,-1,-1):
    if self.stack[k][0]==tag:
     _,a=self.stack.pop(k);b=self.src.index('>',self.at())+1
     frag=self.src[a:b]
     if tag=='section' and re.search('COMING SOON',frag,re.I) and 'Musical Trip to the Zoo' in frag and 'The Curtain Won' in frag and 'Winter Canal Walk' not in frag:
      self.matches.append((a,b))
     break
idx=shelf/'index.html';orig=contents(idx)
assert 'Winter Canal Walk' in orig and 'Winter Music Parade' in orig and 'Amazon' in orig
find=Sections(orig);find.feed(orig)
assert find.matches,'Missing exact Music House coming-soon block'
a,b=min(find.matches,key=lambda r:r[1]-r[0]);assert b>a
# Put the direct catalogue first while leaving paperback listings exactly as originally authored.
outside=orig[:a]+orig[b:]
paper_header=re.search(r'<h2(?:\s[^>]*)?>\s*Winter activity books\s*</h2>',outside,re.I)
if paper_header:
 open_sec=outside.rfind('<section',0,paper_header.start())
 aside=outside.rfind('<aside',0,open_sec)
 pos=aside if aside!=-1 and 'Amazon affiliate links' in outside[aside:open_sec] else open_sec if open_sec!=-1 else paper_header.start()
else:
 pos=a
res=outside[:pos]+newsec+outside[pos:]
res=res.replace('Discover the original Hen &amp; Bea paperback activity books published by Sapiver Press.','Shop Hen &amp; Bea’s interactive Music House PDFs and explore the original paperback activity books.')
res=res.replace('Our paperback activity books bring Hen, Bea and Miss Pitch to the kitchen table, with pages to colour, puzzles to solve and small things to learn together.','Read, listen and play with Hen, Bea and Miss Pitch. Find interactive Music House downloads and our original paperback activity books here.')
assert 'id="coming-soon"' not in res and res.count('id="interactive-music-books"')==1 and '</head>' in res
res=res.replace('</head>','<link rel="stylesheet" href="/shop/books/music-books.css"></head>',1)
assert all(res.count(n)==orig.count(n) for n in ('Winter Canal Walk','Winter Music Parade','amazon.co.uk'))
put(idx,res)
shop=root/'public/shop/index.html'
s=contents(shop)
# Replace only the known stale offer label, leaving navigation and other departments intact.
if 'Music stories coming soon' in s:
 assert s.count('Music stories coming soon')==1
 put(shop,s.replace('Music stories coming soon','Interactive music storybooks'))
for i,o in enumerate(all_products,1):
 is_bundle=i==8;sl=o['slug'];pounds='25.00' if is_bundle else '5.00';title=o['title'];desc=o['intro']
 related=grid(books) if is_bundle else '<p><a href="'+url(bundle)+'">See all seven books for £25.00</a> · <a href="'+SHOP+'">All books</a></p>'
 shown=f'<div class="music-previews"><figure><img src="{url(o)}excerpt-1.webp" alt="Illustrated story page from {e(title)}" loading="lazy"><figcaption>Story page</figcaption></figure><figure><img src="{url(o)}excerpt-2.webp" alt="Grown-up notes page from {e(title)}" loading="lazy"><figcaption>Grown-up notes</figcaption></figure></div>' if not is_bundle else ''
 games=('<h2>Four online activities</h2><ul>'+''.join('<li>'+e(x)+'</li>' for x in o['activities'])+'</ul><p><a href="'+DEMO+o['demo']+'">Try this book’s free online activities</a></p>') if not is_bundle else f'<h2>What’s included</h2><p>Seven separate books, with four linked activities per book. <a href="{DEMO}/">Explore all 28 free games</a>.</p>'
 format='Seven separate interactive PDF downloads' if is_bundle else f'{o["pages"]} interior pages · Interactive PDF download'
 kit='Seven PDFs. No ZIP file to unpack. Save or open each on its own.' if is_bundle else 'One interactive PDF. Save it on your device, then tap an activity panel to play online.'
 booktag='Complete seven-book bundle' if is_bundle else f'Book {i} of 7 · A downloadable storybook'
 buy=f'<a class="music-buy" href="/api/phonics-live?action=review&amp;pack={sl}">Buy {"all seven books" if is_bundle else "the PDF"} · £{pounds}</a>'
 content=f'''<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{e(title)} | Hen &amp; Bea Books</title><meta name="description" content="{e(desc)}"><link rel="canonical" href="https://suite.sapiverpress.co.uk{url(o)}"><link rel="stylesheet" href="/shop/books/music-books.css"></head>
<body class="music-page"><header><nav aria-label="Shop"><a href="/shop/">Hen &amp; Bea Shop</a><a href="/shop/books/">Books</a></nav></header>
<main id="main"><div class="music-hero"><div><img class="music-cover" fetchpriority="high" src="{cover_url(o)}" alt="{e(title)} cover{'s' if is_bundle else ''}"></div>
<div><p class="kicker">{booktag}</p><h1>{e(title)}</h1><p class="music-price">£{pounds}</p><p>{format}</p>{buy}<p class="music-cta-note">One-off purchase · Digital only, nothing posted · UK billing address</p><p><strong>{e(o["hook"])}</strong></p><p>{e(desc)}</p><p>{e(o["focus"])}</p></div></div>
<section class="music-showcase" aria-label="Video and linked activities"><div><h2>See it in action</h2><video controls playsinline preload="metadata" aria-label="{e(title)} presenter video" poster="{cover_url(o)}"><source src="{url(o)}video.mp4" type="video/mp4">Video playback isn’t supported in this browser.</video><p class="music-mp4-help"><a href="{url(o)}video.mp4" download>Download the video (MP4)</a></p></div><div>{games}
<h2>How it works</h2><p>{kit} Use a PDF reader that opens links and an internet connection for the games. The games are free to explore before buying. No instrument or website account is needed.</p></div></section>
{f'<section aria-label="Look inside"><h2>Look inside</h2>{shown}</section>' if shown else ''}
<section aria-label="Explore the series"><h2>{'The seven books' if is_bundle else 'Explore the Music House series'}</h2>{related}</section>
<p>{buy}</p></main><footer><a href="/shop/phonics/privacy/">Order privacy</a> · <a href="mailto:support@sapiverpress.co.uk">Order help</a> · Published by Sapiver Press</footer>
</body></html>'''
 assert content.count(f'action=review&amp;pack={sl}')==2 and not re.search(r'href="[^"]*\.(pdf|zip)',content,re.I)
 put(shelf/sl/'index.html',content)
# Do not publish entire retail PDFs into the static build.
assert not any(shelf.rglob('*.pdf'))
static=[shelf/'index.html',shelf/'music-books.css']+[p for o in all_products for p in (shelf/o['slug']).glob('*') if p.is_file()]
m={str(p.relative_to(root/'public')):{'sha':sha256(p.read_bytes()).hexdigest(),'size':p.stat().st_size} for p in static}
put(retail/'public-manifest.json',json.dumps(m,indent=2))
print(f'MUSIC_BOOKS_PUBLIC_PREVIEWS_VERIFIED {len(m)} files; all 8 videos have audio; no retail PDF in public tree')
