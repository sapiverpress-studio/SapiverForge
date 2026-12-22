from pathlib import Path
import sys,shutil,re,subprocess,hashlib
base=Path(sys.argv[1]); inp=Path(sys.argv[2]); here=Path(__file__).resolve().parent
slugs=['musical-trip-to-the-zoo','the-penguins-missing-beat','the-lost-note','the-kite-that-kept-time','four-ways-home','the-chord-that-brought-them-home','the-curtain-wont-wait']
# Exact daily overlay is authorized only for verified public previews and product-page copy.
overlay=inp/'daily-overlay'
if overlay.exists():
    for f in overlay.rglob('*'):
        if f.is_file():
            sub=f.relative_to(overlay); assert sub.parts[:2]==('shop','activity')
            assert f.suffix in {'.html','.webp','.jpg','.jpeg','.png'}
            dest=base/sub; dest.parent.mkdir(parents=True,exist_ok=True)
            shutil.copyfile(f,dest);print('DAILY_OVERLAY',sub)
# Copy patch accepts only known exact live copy; if daily agent already fixed two stale
# product descriptions, normalize its equivalent text back to anchor before this patch.
old='Each edition includes an A4 cover and 40 numbered pages, in two PDFs. Download both parts for your chosen age range. Print on A4 at actual size. Download one complete A4 PDF per age. The all-ages bundle includes three activity PDFs.'
other='Each edition includes an A4 cover and 40 numbered pages, all in one complete A4 PDF per age. Print on A4 at actual size. The all-ages bundle includes three activity PDFs.'
for slug in ['float-or-sink','woodland-tracks']:
 p=base/'shop/activity'/slug/'index.html';s=p.read_text()
 if other in s:p.write_text(s.replace(other,old))
subprocess.run([sys.executable,str(here/'patch-retail-copy.py'),str(base)],check=True)
for slug in slugs:
 out=base/'shop/books/activity-packs'/slug
 tags=[('cover','Pack cover'),('exercise','Music exercise'),('maze','Musical maze'),('colour','Colouring page'),('application','Apply your musical knowledge'),('create','Create music'),('wordsearch','Word search')]
 for tag,_ in tags:
  p=inp/(slug+'-'+tag+'.webp'); assert p.stat().st_size < 350_000
  shutil.copyfile(p,out/(tag+'.webp'))
 htmlfile=out/'index.html';s=htmlfile.read_text()
 samples=''.join(f'<li><a href="{tag}.webp"><img src="{tag}.webp" alt="{label}" width="560" height="792" loading="lazy">{label}</a></li>' for tag,label in tags if tag!='cover')
 anchor=r'(<ul class="companion-preview">).*?(</ul>)'
 assert len(re.findall(anchor,s,re.S))==1,slug
 s=re.sub(anchor,lambda m:m[1]+samples+m[2],s,count=1,flags=re.S)
 htmlfile.write_text(s)
 print('COMPANION_PREVIEW',slug,6)
# Don't give public access to any paid contents.
for p in (base/'shop/books/activity-packs').rglob('*'):
 if p.is_file() and p.suffix.lower() in {'.pdf','.zip'}:
  raise RuntimeError('Forbidden public payload '+str(p))
