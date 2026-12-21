"""Migrate approved PDFs without rerunning puzzle/illustration generation."""
import sys,json,re,io,zipfile,hashlib,math
from pathlib import Path
import fitz
from PIL import Image,JpegImagePlugin,ImageChops,ImageStat
MAX=19_500_000
A4=(595.276,841.89)
AGES=('4-5','5-6','6-7')
def age(s):
 s=s.lower().replace('–','-').replace('_',' ')
 a=set(re.findall(r'\bages?[ -]*([456]-[567])\b',s))
 assert len(a)<=1,s
 return next(iter(a),None)
def part(s):
 a=re.search(r'\bpart[ _-]*(\d+)',s.replace('_',' '),re.I)
 return int(a[1]) if a else 0
def interval(s):
 m=re.search(r'pages?[ _-]*(\d+)[ _-]+(\d+)',s,re.I)
 return tuple(map(int,m.groups())) if m else None
def H(s):return hashlib.sha256(s).hexdigest()
def check_pages(doc):
 for p in doc:
  assert not p.rotation and abs(p.rect.width-A4[0])<2 and abs(p.rect.height-A4[1])<2,(p.number,p.rect)
def links(doc):
 return [[{k:v for k,v in a.items() if k not in ('xref','id')} for a in p.get_links()] for p in doc]
def sources(root,descs,a,slugsingle=False):
 pages=[]; extras=[]
 for f in descs:
  raw=(root/f['key']).read_bytes(); assert H(raw)==f['sha'] and len(raw)==f['size']
  if f['kind']=='zip':
   with zipfile.ZipFile(io.BytesIO(raw)) as z:
    entries=[e for e in z.infolist() if not e.is_dir()]
    assert len(entries)<=80 and sum(e.file_size for e in entries)<140_000_000
    for e in entries:
     n=Path(e.filename).name
     if n.startswith('.') or e.filename.startswith('__MACOSX/'): continue
     if n.lower().endswith('.pdf') and (age(n)==a or slugsingle and age(n) is None and re.search(r'(book|part)',n,re.I)):
      assert e.file_size<75_000_000 and not e.flag_bits&1
      pages.append((part(n) or part(f['name']),interval(n) or interval(f['name']),z.read(e),n))
     elif not n.lower().endswith('.pdf') or age(n) is None: extras.append(n)
  else:
   assert f['kind']=='pdf'
   n=f['name']
   if not re.search(r'start.here|parent|print.guide|read.me|printing.tip',n,re.I) and (age(n)==a or slugsingle and age(n) is None):
    pages.append((part(n),interval(n),raw,n))
   elif age(n) is None:extras.append(n)
 pages.sort(key=lambda x:x[0])
 assert pages and (len(pages)==1 or [p[0] for p in pages]==list(range(1,len(pages)+1))),[p[3] for p in pages]
 meta=[]
 total=0
 with fitz.open() as joined:
  for _,span,raw,n in pages:
   with fitz.open(stream=raw,filetype='pdf') as d:
    assert not d.is_encrypted
    check_pages(d)
    if span:assert span==(total+1,total+len(d)),(n,span,len(d),total)
    total+=len(d); meta.extend(links(d))
    joined.insert_pdf(d,links=True,annots=True)
  assert total==41, (total,[p[3] for p in pages])
  assert all(len(m)==len(l) for m,l in zip(meta,links(joined))), 'Link count changed joining parts'
  return (pages[0][2] if len(pages)==1 else joined.tobytes(garbage=3,deflate=True,no_new_id=True)), sorted(set(extras))
def convert(raw):
 with fitz.open(stream=raw,filetype='pdf') as d:
  imgs=[]; seen=set()
  orig=links(d)
  for p in d:
   for x in p.get_images(full=True):
    if x[0] in seen or x[1]!=0 or x[2]*x[3]<100000:continue
    seen.add(x[0])
    im=d.extract_image(x[0])
    if im and im['ext'] in ('jpeg','png') and im.get('colorspace') in (1,3):
     raw_length=len(d.xref_stream_raw(x[0]))
     if im['ext']=='png':
      # extract_image can silently convert single-component ICC images to RGB.
      # Preserve actual PDF sample components, including the unchanged ICC profile.
      if d.xref_get_key(x[0],'Filter')[1]!='/FlateDecode' or d.xref_get_key(x[0],'DecodeParms')[1] not in ('null','<<>>') or x[4]!=8:continue
      sample=d.xref_stream(x[0]); channels=im['colorspace']
      if len(sample)!=x[2]*x[3]*channels:continue
      raster=Image.frombytes('L' if channels==1 else 'RGB',(x[2],x[3]),sample)
      data=io.BytesIO();raster.save(data,format='PNG')
      im['image']=data.getvalue()
     imgs.append((x[0],im['image'],(x[2],x[3]),raw_length))
  if len(raw)<MAX:return raw,0.0,0
  imgs.sort(key=lambda x:-x[3])
  chosen={x:n for x,b,_,n in imgs}; overhead=len(raw)-sum(chosen.values()); estimate=len(raw)
  target=MAX-90000
  for q in (87,83,79,75,71,67,63,59,55,51,47):
   for x,b,wh,_ in imgs:
    with Image.open(io.BytesIO(b)) as im:
     assert im.size==wh
     if im.mode not in ('L','RGB'):continue
     new=io.BytesIO()
     kw={}
     if im.format=='JPEG' and im.mode=='RGB':kw['subsampling']=JpegImagePlugin.get_sampling(im) if q>=67 else 2
     if im.info.get('icc_profile'):kw['icc_profile']=im.info['icc_profile']
     im.save(new,format='JPEG',quality=q,optimize=True,progressive=True,**kw)
    nb=new.getvalue()
    if len(nb)<chosen[x]:
     estimate+=len(nb)-chosen[x]; chosen[x]=len(nb)
     d.update_stream(x,nb,compress=False)
     d.xref_set_key(x,'Filter','/DCTDecode')
     d.xref_set_key(x,'DecodeParms','null')
    if estimate<target:break
   blob=d.tobytes(garbage=0,deflate=True,no_new_id=True)
   if len(blob)<MAX:break
   target=MAX-90000-max(0,len(blob)-estimate)
  else: raise ValueError('Could not fit in 19.5 MB without lowering image dimensions or minimum quality')
  blob=d.tobytes(garbage=4,deflate=True,no_new_id=True)
  worst=0
  with fitz.open(stream=raw,filetype='pdf') as a,fitz.open(stream=blob,filetype='pdf') as b:
   assert orig==links(b) and len(a)==len(b)==41
   for i,(p,r) in enumerate(zip(a,b)):
    assert p.rect==r.rect and p.get_text()==r.get_text() and sorted((x[2],x[3]) for x in p.get_images())==sorted((x[2],x[3]) for x in r.get_images()),i
    # Compare every page at 72 DPI; density/linework and visual parity are both checked.
    pa=p.get_pixmap(alpha=False); pb=r.get_pixmap(alpha=False)
    diff=ImageChops.difference(Image.frombytes('RGB',(pa.width,pa.height),pa.samples),Image.frombytes('RGB',(pb.width,pb.height),pb.samples))
    mse=sum(v*v for v in ImageStat.Stat(diff).rms)/3
    assert mse<8,('excessive render change',i+1,round(mse,3))
    worst=max(worst,mse)
  return blob,round(worst,4),q
def edition(task):
 root,title,a,x=task
 raw,extra=sources(root,x['files'],a,x['single'])
 new,mse,q=convert(raw)
 assert len(new)<MAX
 key=f'{title}-ages-{a}-complete-{H(new)}.pdf'
 (root/key).write_bytes(new)
 result={'file':dict(key=key,name=f'{title}-ages-{a}-A4.pdf',kind='pdf',sha=H(new),size=len(new)),'pageCount':41,'worstMse':mse,'qualityPass':q,'archiveExtraNames':extra}
 return title,a,result

def main(root):
 from concurrent.futures import ProcessPoolExecutor,as_completed
 spec=json.loads((root/'plan.json').read_text())
 jobs=[(root,t,a,x) for t,g in spec.items() for a,x in g.items()]
 result={t:{} for t in spec}
 errors=[]
 with ProcessPoolExecutor(max_workers=3) as pool:
  tasks={pool.submit(edition,j):j[1:3] for j in jobs}
  for job in as_completed(tasks):
   try:
    t,a,g=job.result()
    result[t][a]=g
    print(f"Verified {t} {a}, 41 A4 pages, {g['file']['size']} bytes, q={g['qualityPass']}, MSE={g['worstMse']}",flush=True)
   except Exception as e:
    errors.append((*tasks[job],str(e)))
    print('Edition needs review',tasks[job],type(e).__name__,str(e),flush=True)
 if errors:
  raise ValueError(f'{len(errors)} editions failed the quality/readiness gate. No stock advanced.')
 result={k:dict(sorted(v.items())) for k,v in result.items()}
 (root/'outputs.json').write_text(json.dumps(result))
if __name__=='__main__': main(Path(sys.argv[1]))
