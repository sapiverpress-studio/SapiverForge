from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
from zipfile import ZipFile,ZIP_DEFLATED
import concurrent.futures, io, json, re, subprocess, tempfile, os
import fitz
work=Path('work')
m=json.loads((work/'ledger.json').read_text())
out=work/'results';out.mkdir()
imgs=[]
def pages(data,desc):
 result=[]
 with fitz.open(stream=data,filetype='pdf') as doc:
  for i,p in enumerate(doc):
   q=p.get_pixmap(matrix=fitz.Matrix(.9,.9),clip=fitz.Rect(p.rect.width*.11,p.rect.height*.067,p.rect.width*.90,p.rect.height*.198),colorspace=fitz.csGRAY,alpha=False)
   head=q.tobytes('png')
   pm=p.get_pixmap(matrix=fitz.Matrix(.4,.4),alpha=False)
   image=Image.frombytes('RGB',(pm.width,pm.height),pm.samples)
   buf=io.BytesIO(); image.save(buf,'JPEG',quality=68,optimize=True)
   result.append((desc,i+1,head,buf.getvalue()))
 return result
def select(x):
 desc,i,h,im=x
 try:
  v=subprocess.run(['tesseract','stdin','stdout','--psm','11'],input=h,capture_output=True,timeout=12,env={**os.environ,'OMP_THREAD_LIMIT':'1'}).stdout.decode('utf8','ignore')
 except subprocess.TimeoutExpired: v=''
 iscolor=re.search(r'colo[u]?[rn]?\s*(?:and|&)\s*creat|colo[u]?[rn]?\s*(?:a|the)\s*(?:s[cg]ene|picture)|colo[u]?[rn]?ing',v,re.I) is not None
 return desc,i,iscolor,im
def grid(items, path):
 W,H=180,270; F=ImageFont.load_default()
 for chunk in range(0,len(items),30):
  vals=items[chunk:chunk+30]
  a=Image.new('RGB',(W*5,H*((len(vals)+4)//5)), '#ece8df'); d=ImageDraw.Draw(a)
  for j,(desc,i,flag,b) in enumerate(vals):
   img=Image.open(io.BytesIO(b));img.thumbnail((W-10,H-31))
   x=j%5*W;y=j//5*H
   d.text((x+5,y+3),desc[:28],font=F,fill='black')
   d.text((x+5,y+14),f'PDF p{i}'+(' | COLOUR' if flag else ''),font=F,fill='black')
   a.paste(img,(x+(W-img.width)//2,y+27))
  a.save(path.with_name(path.name+f'-{1+chunk//30:02d}'+'.jpg'),quality=81,optimize=True)
for slug in sorted({x['slug'] for x in m}):
 items=[]
 for o in [x for x in m if x['slug']==slug]:
  p=work/'verified'/o['fname']
  if o['kind']=='pdf':
   items.extend(pages(p.read_bytes(),o['name'].replace('Hen and Bea ','').replace('Hen & Bea ','').replace('.pdf','')))
  else:
   with ZipFile(p) as z:
    fs=[a for a in z.infolist() if not a.is_dir() and a.filename.lower().endswith('.pdf') and 'guide' not in a.filename.lower() and 'start' not in a.filename.lower()]
    for f in sorted(fs,key=lambda a:a.filename):
     if not 0<f.file_size<25_000_000: raise ValueError('Unsafe PDF member size')
     items.extend(pages(z.read(f),Path(f.filename).stem))
 assert items,slug
 with concurrent.futures.ThreadPoolExecutor(max_workers=4) as e: inspected=list(e.map(select,items))
 grid(inspected,out/(slug+'-all'))
 grid([x for x in inspected if x[2]],out/(slug+'-colouring'))
 (out/(slug+'.json')).write_text(json.dumps([{'file':x[0],'pdf_page':x[1],'heading_flag':x[2]} for x in inspected]))
 print('Rendered checked input for',slug,len(items),sum(x[2] for x in inspected),flush=True)
(out/'ledger.json').write_bytes((work/'ledger.json').read_bytes())
for slug in sorted({x['slug'] for x in m}):
 with ZipFile(work/(slug+'.zip'),'w',ZIP_DEFLATED) as z:
  for f in out.glob(slug+'*'):z.write(f, f.name)
  z.write(out/'ledger.json','verified-stock-ledger.json')
