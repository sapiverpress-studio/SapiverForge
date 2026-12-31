from pathlib import Path
import re, sys
root=Path(sys.argv[1])
newroot=Path(__file__).parent
link="<a data-page='colouring' href='/colouring/'>Colouring page</a>"
old="<a data-page='ideas' href='/ideas'>Where we're heading</a>"
pages=[]
for f in root.rglob('*.html'):
    s=f.read_text(encoding='utf-8')
    nav=re.search(r'<nav\b[^>]*>.*?</nav>',s,re.I|re.S)
    if not nav: continue
    body=nav.group()
    a=re.search(r'<a\b[^>]*href\s*=\s*["\']/?ideas(?:/|\.html)?["\'][^>]*>.*?</a>',body,re.I|re.S)
    if not a:
        print('No ideas link:',f.relative_to(root),body[:900],flush=True)
        continue
    new=body[:a.end()]+"\n      "+link+body[a.end():]
    s=s[:nav.start()]+new+s[nav.end():]
    if f.relative_to(root).as_posix()=='index.html':
        a=re.search(r'<div\b[^>]*class=["\']simple-links["\'][^>]*>.*?</div>',s,re.I|re.S)
        if a:
            n=a.group().rfind('</div>')
            new=a.group()[:n]+'<a href="/colouring/">Download our free colouring page <span aria-hidden="true">→</span></a>\n'+a.group()[n:]
            s=s[:a.start()]+new+s[a.end():]
    f.write_text(s,encoding='utf-8')
    pages.append(f.relative_to(root).as_posix())
if len(pages)<5:
    print("Available HTML:",[(str(f.relative_to(root)),f.read_text(encoding='utf-8')[:600]) for f in root.rglob('*.html')],flush=True)
assert len(pages)>=5,pages
home=(root/'index.html').read_text()
header=re.search(r'<header\b[^>]*>(.*?)</header>',home,re.I|re.S).group(1)
footer=re.search(r'<footer\b[^>]*>(.*?)</footer>',home,re.I|re.S).group(1)
folder=root/'colouring'; folder.mkdir(exist_ok=False)
page='''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#3f5a42">
<meta name="description" content="Free printable Dreaded Alley colouring sheet for the whole neighbourhood.">
<title>Colouring page | The Dreaded Alley</title>
<link rel="stylesheet" href="/assets/style.css">
<style>
.colouring-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,.85fr);gap:clamp(20px,5vw,64px);align-items:start}
.colouring-art{display:block;width:min(100%,520px);margin:0 auto;background:white;border:1px solid var(--line);border-radius:10px;padding:10px;box-shadow:0 8px 24px #29322818}
.colouring-art img{display:block;width:100%;height:auto;border-radius:3px}
.colouring-layout .buttons{margin:1.5rem 0}
.colouring-layout .note{margin-top:1.5rem}
@media(max-width:760px){.colouring-layout{grid-template-columns:1fr}.colouring-art{width:min(100%,440px)}}
</style>
</head>
<body>
<header>HEADER</header>
<main>
  <section class="page-head"><div class="wrap">
    <div class="kicker">A little creativity for all ages</div>
    <h1>Colour the Dreaded Alley</h1>
    <p>Bring our little corner of Sowerby Bridge to life with your own colours.</p>
  </div></section>
  <section><div class="wrap colouring-layout">
    <div>
      <div class="kicker">Free printable</div>
      <h2>Make the alley your own</h2>
      <p class="lead">Download our illustrated colouring sheet, print it at home and fill the flowers, stone cottages and rolling hills with colour.</p>
      <div class="buttons">
        <a class="button green" href="/colouring/dreaded-alley-colouring.pdf" download="Dreaded-Alley-Colouring.pdf">Download A4 PDF (free)</a>
        <a class="button" style="border-color:var(--green)" href="/colouring/dreaded-alley-colouring.jpg" download="Dreaded-Alley-Colouring.jpg">Download image</a>
      </div>
      <div class="note"><strong>Printing tip:</strong> Choose A4 portrait and fit to page. No sign-up or payment needed.</div>
    </div>
    <figure class="colouring-art">
      <img src="/colouring/dreaded-alley-colouring.jpg" width="1131" height="1599" alt="Black-and-white colouring illustration of a cobbled alley with stone cottages, flower pots and rolling hills.">
    </figure>
  </div></section>
</main>
<footer>FOOTER</footer>
<script src="/assets/site.js"></script>
<script>document.querySelectorAll('[data-page="colouring"]').forEach(a=>a.classList.add('active'));</script>
</body>
</html>'''.replace('HEADER',header).replace('FOOTER',footer)
(folder/'index.html').write_text(page)
for file in ('dreaded-alley-colouring.pdf','dreaded-alley-colouring.jpg'):
    (folder/file).write_bytes((newroot/file).read_bytes())
print('Navigation updated:',pages)
