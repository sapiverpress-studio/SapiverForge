from pathlib import Path
from PIL import Image
from html import escape
import json,sys
src=Path(sys.argv[1]); output=Path('dist');output.mkdir(exist_ok=True)
books=json.loads((src/'series/content.json').read_text())
meanings=json.loads((src/'series/meanings.json').read_text())
tiles=output/'art';tiles.mkdir(exist_ok=True)
colour=tiles/'colour';colour.mkdir(exist_ok=True)
for b in books:
    b['slug']=['first-sounds','sounds-side-by-side','one-more-letter','word-explorers'][b['id']-1]
    b['words']=[w for u in b['units'] for w in u['words']]
    im=Image.new('RGB',(1152,1152),'white')
    for i,w in enumerate(b['words']):
        p=Image.open(src/'assets'/f'{w}.png').convert('RGB')
        poster=p.convert('L')
        poster.thumbnail((1400,1400),Image.Resampling.LANCZOS)
        poster.point(lambda v: 255 if v>165 else 0,mode='1').save(colour/f'{w}.png',optimize=True)
        p.thumbnail((270,270),Image.Resampling.LANCZOS)
        im.paste(p,((i%4)*288+(288-p.width)//2,(i//4)*288+(288-p.height)//2))
    im.save(tiles/f'book{b["id"]}.webp',quality=80,method=6)
    for disallowed in ('guide','hands','retry','review','transfer','units','finalPrompt','finalScene'):
        b.pop(disallowed,None)
im=Image.new('RGB',(912,133),'#E9F4EF')
for i,w in enumerate('satpin'):
    p=Image.open(src/'assets'/f'hand-{w}.png').convert('RGB');p.thumbnail((142,120),Image.Resampling.LANCZOS)
    im.paste(p,(i*152+(152-p.width)//2,(133-p.height)//2))
im.save(tiles/'hands.webp',quality=93,method=6)
(output/'books.js').write_text('export const books='+json.dumps(books,ensure_ascii=False)+';\nexport const means='+json.dumps(meanings,ensure_ascii=False)+';\n')
head='<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="Read, build and explore the words from Hen & Bea SATPIN Readers."><link rel="stylesheet" href="/style.css">'
nav='<header><a href="/" class="brand"><span>HEN &amp; BEA</span> <small>SATPIN readers</small></a></header>'
footer='<footer>Made by Sapiver Press. No accounts, ads or pop-ups. <a href="https://bda.org.uk/about-bsl-and-deaf-culture/">About BSL</a> <span class="shop-promo">For grown-ups: <a href="https://sapiverprints.etsy.com?coupon=WEB10">Shop printable books on Etsy (WEB10)</a></span></footer>'
cards=''.join(f'<a class="book" style="--accent:{b["accent"]};--wash:{b["wash"]}" href="/books/{b["slug"]}/"><b>Book {b["id"]:02}</b><h2>{escape(b["title"])}</h2><p>{escape(b["strap"])}</p><strong>Open the book activities</strong></a>' for b in books)
(output/'index.html').write_text('<!doctype html><html lang="en"><head><title>Hen &amp; Bea’s SATPIN Readers</title>'+head+'</head><body>'+nav+'<main><section class="hero"><p class="eyebrow">READ · BUILD · EXPLORE</p><h1>Small steps.<br>Real words.</h1><p>Pick the book from your QR code or start at Book 1. Practise a word at a time, try the handshapes, or print a fresh practice sheet.</p></section><div class="books">'+cards+'</div></main>'+footer+'</body></html>')
for b in books:
    d=output/'books'/b['slug'];d.mkdir(parents=True,exist_ok=True)
    d.joinpath('index.html').write_text(f'<!doctype html><html lang="en"><head><title>{escape(b["title"])} | Hen &amp; Bea</title>{head}</head><body data-book="{b["id"]}" style="--accent:{b["accent"]};--wash:{b["wash"]}">{nav}<main><section class="bookhead"><p class="eyebrow">BOOK {b["id"]:02} · SATPIN READERS</p><h1>{escape(b["title"])}</h1><p>{escape(b["strap"])}</p></section><nav class="modes" aria-label="Practice activities"><button data-mode="read" aria-pressed="true">Read it</button><button data-mode="build" aria-pressed="false">Build it</button><button data-mode="match" aria-pressed="false">Find it</button><button data-mode="hands" aria-pressed="false">Try the hands</button></nav><section id="card" class="card" aria-label="Practice card"></section><p id="notice" class="notice" aria-live="polite"></p><div class="toolbar"><button id="prev">Previous word</button><span id="counter" aria-live="polite"></span><button id="next">Next word</button></div><section class="printing"><h2>Take it off screen</h2><p>Print a fresh A4 sheet with four words and space to write, or print the full colouring scene for the word you’re on.</p><div class="print-actions"><button id="print">Print a practice sheet</button><button id="print-colour">Print a colouring sheet</button></div></section></main><section id="printsheet" aria-hidden="true"></section>{footer}<script type="module" src="/app.js"></script></body></html>')
