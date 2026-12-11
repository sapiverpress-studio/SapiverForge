"""Build the exact public companion from an approved original Worksheet Forge ZIP.
No print PDFs, manifest or Etsy files are returned. Only the exact approved Andika web assets may travel with the HTML.
"""
import argparse, base64, hashlib, json, re, stat, zipfile
from pathlib import Path
from html.parser import HTMLParser

ORIGIN = 'https://suite.sapiverpress.co.uk'
PAGES = [f'pages/{i:02d}.jpg' for i in [*range(36), 39, 40]]
SHA = lambda b: hashlib.sha256(b).hexdigest()
HEX = re.compile(r'^[a-f0-9]{64}$')

# Keep these exact pins in sync with the publishing handler.
ANDIKA = {
  "book-cover-font.css": {"sha256":"9fa4e6d3b349e7aec7c655efa7566938c0214f88cf37d91fa34e245bd1dd0833","mime":"text/css","max":4096},
  "Andika-OFL.txt": {"sha256":"fd0f044f061aa463fa1675a71fa0c229a067e2062c321c89e5f20965883f23b2","mime":"text/plain","max":16384},
  "Andika-Regular.woff2": {"sha256":"bd46cba17fb1ee30023f88376810cee1787c918d34933e0d761485375e2c1bcb","mime":"font/woff2","max":1048576},
  "Andika-Bold.woff2": {"sha256":"d42a45070e8e85ed4122a56c826fd3e894ba5ea205fcda6c6bcd000efabff208","mime":"font/woff2","max":1048576}
}

class HtmlCheck(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.scripts = 0
        self.andika = False
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'link':
            if self.andika or len(attrs)!=2 or a!={'rel':'stylesheet','href':'./book-cover-font.css'}:
                raise ValueError('Unexpected stylesheet')
            self.andika=True
            return
        if tag in {'iframe','frame','object','embed','base','form','a'} or (tag=='meta' and 'http-equiv' in a):
            raise ValueError('Unexpected active HTML element')
        if any(k.startswith('on') for k in a): raise ValueError('Inline event handler')
        if tag == 'script':
            self.scripts += 1
            if attrs: raise ValueError('External or unexpected script')
        for key in ('src','href','action','srcset','poster'):
            if key in a and a[key] and not re.fullmatch(r'pages/(?:0[0-9]|[12][0-9]|3[0-5]|39|40)\.jpg',a[key]):
                raise ValueError('Unexpected resource URL')


def package(source, expected_hash):
    source = Path(source)
    if not HEX.fullmatch(expected_hash) or source.stat().st_size > 100_000_000: raise ValueError('Invalid archive approval')
    if SHA(source.read_bytes()) != expected_hash: raise ValueError('Approved archive hash differs')
    with zipfile.ZipFile(source) as z:
        entries=z.infolist(); seen=set(); total=0
        if len(entries)>100: raise ValueError('Too many ZIP entries')
        for e in entries:
            n=e.filename; key=n.casefold(); parts=n.rstrip('/').split('/')
            mode=e.external_attr>>16; kind=stat.S_IFMT(mode)
            if key in seen or n.startswith('/') or '\\' in n or any(x in ('','.','..') for x in parts) or any(ord(c)<32 for c in n) or kind not in (0,stat.S_IFREG,stat.S_IFDIR) or e.flag_bits&1 or e.compress_type not in (zipfile.ZIP_STORED,zipfile.ZIP_DEFLATED): raise ValueError('Unsafe archive entry')
            seen.add(key);total+=e.file_size
            if e.file_size>50_000_000 or total>200_000_000 or e.file_size/max(1,e.compress_size)>100: raise ValueError('Archive expansion exceeds limits')
        m=z.read('BOOK_PLAN.json'); interior=z.read('KDP/KDP_40_Page_Interior_A4.pdf'); h=z.read('Interactive/index.html')
        if len(m)>2_000_000 or len(h)>2_000_000 or not interior.startswith(b'%PDF-'):raise ValueError('Invalid companion inputs')
        plan=json.loads(m)
        if not isinstance(plan.get('title'),str) or not re.fullmatch(r'\d{1,2}[-–]\d{1,2}',plan.get('age','')) or [p['page'] for p in plan['pages']]+plan['endMatter']!=list(range(1,41)):raise ValueError('Invalid 40-page book plan')
        html=h.decode('utf-8'); parser=HtmlCheck();parser.feed(html);parser.close()
        scripts=re.findall(r'<script>(.*?)</script>',html,re.S)
        if parser.scripts!=1 or len(scripts)!=1 or not html.startswith('<!doctype html>') or 'Hen &amp; Bea — Activity Book' not in html:raise ValueError('Unexpected companion HTML')
        mh,ih=SHA(m),SHA(interior);book_id='hb-'+SHA(f'sapiver-book-v1\n{mh}\n{ih}'.encode())[:32]
        assets={'index.html':h}
        for name in PAGES:
            raw=z.read('Interactive/'+name)
            if len(raw)>5_000_000 or not raw.startswith(b'\xff\xd8') or not raw.endswith(b'\xff\xd9'):raise ValueError('Invalid companion JPEG')
            assets[name]=raw
        receipt={'bookId':book_id,'manifestHash':mh,'interiorHash':ih,'interactiveHash':SHA(h),'url':f'{ORIGIN}/activity-books/{book_id}/','pages':{n:SHA(assets[n]) for n in PAGES},'scriptHash':base64.b64encode(hashlib.sha256(scripts[0].encode()).digest()).decode(),'sourceArchiveHash':expected_hash}
        if parser.andika:
            font_hashes={}
            for name,spec in ANDIKA.items():
                raw=z.read('Interactive/'+name)
                if len(raw)>spec['max'] or SHA(raw)!=spec['sha256']:raise ValueError('Unexpected Andika asset')
                assets[name]=raw
                font_hashes[name]=spec['sha256']
            receipt['andika']=font_hashes
        return receipt,assets

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('source');p.add_argument('sha256');p.add_argument('output');p.add_argument('--printable-proof',action='store_true');a=p.parse_args()
    receipt,assets=package(a.source,a.sha256)
    # Output is private runner staging, not a public website. No approved status is minted here.
    out=Path(a.output);out.mkdir(mode=0o700,parents=True,exist_ok=False)
    (out/'pages').mkdir()
    for n,b in assets.items():(out/n).write_bytes(b)
    # Preserve the exact approved manifest in private staging only; not a public asset.
    with zipfile.ZipFile(a.source) as z:
        manifest=z.read('BOOK_PLAN.json')
        if a.printable_proof:
            printable=[{'name':n,'sha256':SHA(z.read(n))} for n in z.namelist() if re.fullmatch(r'Etsy/(?:Activity_Book_A4|Activity_Book_Part_\d+_PDF_Pages_\d+-\d+)\.pdf',n)]
            (out/'printable-proof.json').write_text(json.dumps(printable),encoding='utf-8')
    if SHA(manifest)!=receipt['manifestHash']: raise ValueError('Manifest changed')
    (out/'house-manifest.json').write_bytes(manifest)
    (out/'receipt.json').write_text(json.dumps(receipt,separators=(',',':')),encoding='utf-8')
    print(f'Validated {len(assets)} exact companion assets; book ID '+receipt['bookId'])
