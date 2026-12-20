import io,json,re,sys,subprocess,zipfile,pathlib,hashlib
root=pathlib.Path(sys.argv[1])
src=json.loads((root/'legacy-input.json').read_text())
out={}
def age_in(name):
 name=name.replace('–','-').replace('—','-').replace('_',' ').lower()
 # Do not mistake a page range for an age. Match only explicitly labelled ages.
 ages=re.findall(r'\bages?\s*([456]\s*-\s*[567])\b',name)
 ages={re.sub(r'\s+','',age) for age in ages}
 if len(ages)==1:return ages.pop()
 if ages:raise ValueError('Conflicting age labels')
 return None
def pdf_info(data,where):
 assert data.startswith(b'%PDF-') and 10000<len(data)<20000000,where
 p=subprocess.run(['pdfinfo','-'],input=data,check=True,capture_output=True).stdout.decode()
 n=int(re.search(r'^Pages:\s*(\d+)$',p,re.M).group(1))
 assert 1<=n<=41 and re.search(r'^Page size:.*\(A4\)',p,re.M),where
 return n
for slug, archives in src.items():
 found={a:[] for a in ('4-5','5-6','6-7')}
 for path in archives:
  with zipfile.ZipFile(root/path) as z:
   entries=[item for item in z.infolist() if not item.is_dir()]
   assert len(entries)<=35 and sum(i.file_size for i in entries)<100000000,slug
   for item in entries:
    if not item.filename.lower().endswith('.pdf'):continue
    age=age_in(item.filename)
    if age is None:
     if re.search('start.?here|parent|print.?guide|read.?me|printing.?tip',item.filename,re.I):continue
     raise ValueError(f'{slug}: a PDF is missing an explicit age label ({item.filename})')
    assert age in found,slug
    assert not item.flag_bits&1 and item.file_size<20000000,slug
    data=z.read(item)
    count=pdf_info(data,slug+'/'+age)
    part=re.search(r'(?:^|[\s_/-])part[\s_-]*(\d+)',item.filename,re.I)
    pn=int(part.group(1)) if part else 0
    pg=re.search(r'pages?[\s_-]*(\d+)[\s_-]+(\d+)',item.filename,re.I)
    page_interval=tuple(map(int,pg.groups())) if pg else None
    found[age].append((pn,count,page_interval,data))
 out[slug]={}
 for age,parts in found.items():
  parts=sorted(parts,key=lambda p:p[0])
  assert parts and len(parts)<=5 and sum(p[1] for p in parts)==41,(slug,age,[(p[0],p[1],p[2]) for p in parts])
  if len(parts)>1: assert [p[0] for p in parts]==list(range(1,len(parts)+1)),(slug,age)
  if any(p[2] for p in parts):
   n=1
   for _,count,pg,_ in parts:
    assert pg==(n,n+count-1),(slug,age,n,pg)
    n+=count
  out[slug][age]=[]
  for i,(_,count,_,d) in enumerate(parts,1):
   sha=hashlib.sha256(d).hexdigest()
   key=slug+'-ages-'+age+'-part-'+str(i)+'-'+sha+'.pdf'
   name=slug+'-ages-'+age+('-part-'+str(i) if len(parts)>1 else '')+'.pdf'
   (root/key).write_bytes(d)
   out[slug][age].append(dict(key=key,kind='pdf',name=name,sha=sha,size=len(d)))
  print(slug,age,len(parts),'file(s), 41 pages',flush=True)
(root/'derived-stock.json').write_text(json.dumps(out))
