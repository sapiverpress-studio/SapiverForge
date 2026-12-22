#!/usr/bin/env python3
"""Apply three precisely scoped retail-copy repairs to a verified production tree."""
from pathlib import Path
import sys,re
root=Path(sys.argv[1])
def update(path, transform):
    p=root/path/'index.html'
    s=p.read_text()
    new=transform(s)
    assert new != s,path
    p.write_text(new)
    print('COPY_PATCH',path)
old='Each edition includes an A4 cover and 40 numbered pages, in two PDFs. Download both parts for your chosen age range. Print on A4 at actual size. Download one complete A4 PDF per age. The all-ages bundle includes three activity PDFs.'
new='Each age edition includes one complete A4 PDF: a cover and 40 numbered activity pages. Print at actual size. The all-ages bundle contains three complete PDFs, one for each age range.'
def format_copy(s):
    assert s.count(old)==1,'Expected live contradiction missing; recheck production before patching'
    return s.replace(old,new)
for path in ['shop/activity/float-or-sink','shop/activity/woodland-tracks']:
    update(path,format_copy)
def bag(s):
    old='Slip a sheet of scrap card inside the bag before using felt-tips. Leave it in place until the ink is dry to help stop it transferring to the back.'
    new='Choose a marker suitable for cotton and follow its instructions. Test a small, hidden area first. Slip a sheet of scrap card inside the bag and leave it in until the ink dries. The bag is sponge-clean only; colours may be permanent. Pens are not included.'
    assert s.count(old)==1
    s=s.replace(old,new)
    s=s.replace('See pens in the Craft Box','Browse pens in the Craft Box')
    mark='href="/shop/for-grown-ups/#colouring-pens">Browse pens in the Craft Box</a>'
    assert s.count(mark)==1
    return s.replace(mark,mark+' (not tested with this bag; check suitability before use).')
update('shop/merch/library-bag',bag)
def entrance(s):
    meta='<meta name="description" content="Shop Hen &amp; Bea’s printable learning packs direct from Sapiver Press.">'
    assert s.count(meta)==1
    s=s.replace(meta,'<meta name="description" content="Explore free music and phonics games, printable activity packs and interactive digital music stories, from Hen &amp; Bea.">')
    # Keep illustrated shelf markup and click targets exactly as they are.
    intro='<section aria-label="Start exploring" style="max-width:54rem;margin:0 auto;padding:12px 16px;text-align:center;background:#fffdf5;color:#193129;font-size:1rem;line-height:1.45"><p style="margin:0 0 5px"><strong>Play and learn for free.</strong> Explore music, the piano and phonics, then choose printable packs or digital music stories to enjoy at home.</p><p style="margin:0"><a href="https://henandbeas-musichouse.netlify.app/music-stories/">Free music activities</a> · <a href="https://hen-bea-satpin.netlify.app/">Free phonics games</a> · <a href="/shop/activity-packs/">Activity packs by age</a> · <a href="/shop/books/">Digital stories</a></p></section>'
    assert s.count('aria-label="Start exploring"')==0
    matches=list(re.finditer(r'<main\b[^>]*>',s));assert len(matches)==1
    i=matches[0].end()
    return s[:i]+intro+s[i:]
update('shop',entrance)
