
# lost
import fitz,io,numpy as np,hashlib
from PIL import Image,ImageDraw,ImageFilter
from pathlib import Path
src='notation-audit/lost.pdf'; d=fitz.open(src); im=Image.open(io.BytesIO(d.extract_image(64)['image'])).convert('RGB')
assert d[17].get_image_info(xrefs=True)[0]['xref']==64
m=Image.new('L',im.size); ImageDraw.Draw(m).polygon([(463,175),(648,175),(670,199),(672,233),(670,247),(664,255),(659,263),(648,276),(655,289),(664,304),(661,344),(466,344),(460,332),(465,308),(471,294),(474,279),(464,264),(460,251),(459,220)],fill=255)
a=np.array(im).astype(float);Y,X=np.mgrid[:im.height,:im.width];g=np.random.default_rng(47).normal(0,1.7,(im.height,im.width));tone=np.stack((249-.018*(Y-170)+g,223-.039*(Y-170)-.048*(X-470)+g,179-.052*(Y-170)-.082*(X-470)+g),axis=2);alpha=np.array(m.filter(ImageFilter.GaussianBlur(3.2)),dtype=float)[:,:,None]/255
b=io.BytesIO();Image.fromarray(np.clip(a*(1-alpha)+tone*alpha,0,255).astype(np.uint8)).save(b,'PNG');d[17].replace_image(64,stream=b.getvalue())
p=d[6];p.add_redact_annot(fitz.Rect(53.7,280.6,196.2,288.9),fill=False);p.apply_redactions(images=0,graphics=0,text=0);p.insert_text((54,286.200012),'note of the same name, including any sharp or flat.',fontsize=13,fontname='AndikaAudit',fontfile='maze-revision/Andika-Regular.ttf',color=(37/255,45/255,43/255));assert 'note of the same letter' not in p.get_text() and ' is the distance to the next' in p.get_text()
out=Path('notation-audit/The Lost Note - Music Accuracy Corrected.pdf');out.write_bytes(d.tobytes(garbage=4,deflate=True));d2=fitz.open(out);orig=fitz.open(src)
def links(p):return [(v['kind'],v['from'],v.get('uri'),v.get('page'),v.get('to')) for v in p.get_links()]
assert len(d2)==len(orig)==28 and d2[17].get_text()==orig[17].get_text()
for i in range(28):
 assert links(d2[i])==links(orig[i]),i
 if i not in (6,17):assert d2[i].get_pixmap().samples==orig[i].get_pixmap().samples,i
print(out,hashlib.sha256(out.read_bytes()).hexdigest())

# middle
import fitz
from pathlib import Path
A=Path('maze-revision'); ink=(37/255,45/255,43/255); tan=(148/255,100/255,35/255)
def apply(p,rect,kind):
 p.add_redact_annot(fitz.Rect(rect),fill=False,cross_out=False)
 p.apply_redactions(images=0,graphics=1 if kind=='draw' else 0,text=1 if kind=='draw' else 0)
def txt(p,x,y,t,sz,style='Regular',color=ink,center=False):
 f=str(A/f'Andika-{style}.ttf'); n='ABfix' if style=='Bold' else 'ARfix'
 if center:x-=fitz.Font(fontfile=f).text_length(t,fontsize=sz)/2
 p.insert_text((x,y),t,fontsize=sz,fontname=n,fontfile=f,color=color)
def kite(d):
 p=d[10]; note=next(z for z in p.get_drawings() if z['type']=='f' and 307<z['rect'].x0<308 and 519<z['rect'].y0<520); stem=next(z for z in p.get_drawings() if z['type']=='s' and 314<z['rect'].x0<315 and 502<z['rect'].y0<503)
 apply(p,(300,496,325,531),'draw');apply(p,(155,530,375,547),'text');tr=lambda x:fitz.Point(x.x-158,x.y);s=p.new_shape()
 for _,a,b,c,e in note['items']:s.draw_bezier(tr(a),tr(b),tr(c),tr(e))
 s.finish(fill=note['fill'],color=None);s.commit()
 p.draw_line(tr(stem['items'][0][1]),tr(stem['items'][0][2]),color=stem['color'],width=stem['width']);p.draw_line((508,499.24),(508,522.76),color=ink,width=.735)
 for x,label in [(153,'Beat 1: shown'),(306,'Beat 2: your turn'),(450,'Beat 3: your turn')]:txt(p,x,542.08,label,10.08,'Bold',tan,True)
 p=d[12];apply(p,(53,253,552,292),'text');txt(p,54,269.4,'Begin with beat-sized groups: two quavers or four semiquavers.',13);txt(p,54,286.2,'A rest still takes up part of the beat.',13)
 for i,depth in [(18,7.5),(20,9.5),(21,11),(28,13)]:
  p=d[i];tie,=[z for z in p.get_drawings() if z['type']=='f' and len(z['items'])==2 and ''.join(t[0] for t in z['items'])=='cc'];_,a,b,c,e=tie['items'][0]
  apply(p,tuple(tie['rect']+(-2,-2,2,2)),'draw');s=p.new_shape();s.draw_bezier(a,(b.x,a.y+depth),(c.x,e.y+depth),e);s.draw_bezier(e,(c.x,e.y+depth-1.55),(b.x,a.y+depth-1.55),a);s.finish(fill=tie['fill'],color=None);s.commit()
 return [10,12,18,20,21,28]
def home(d):
 p=d[10];apply(p,(53,328,548,369),'text');txt(p,54,344.5,'Play either row up to its higher C. Keep the same clef on the way back.',13.1);txt(p,54,361.7,'Treble: lower row on p. 27. Bass: right half of the C major bass row on p. 21.',13.1);apply(p,(53,398,550,417),'text');txt(p,54,412,'If they’re stuck:',11.4,'Bold');txt(p,144.12,412,' Find the high C in the matching clef, then read left to right.',11.4)
 return [10]
def sig(p):return [(v['kind'],str(v['from']),v.get('uri'),v.get('page')) for v in p.get_links()]
for src,dest,f in [('notation-audit/kite.pdf','The Kite That Kept Time - Corrected.pdf',kite),(A/'backgrounds/home.pdf','Four Ways Home - Corrected.pdf',home)]:
 d=fitz.open(src); original=fitz.open(src); changed=f(d); data=d.tobytes(deflate=True,garbage=4); out=fitz.open(stream=data,filetype='pdf')
 assert len(out)==len(original)==32 and out.get_toc()==original.get_toc() and [p.rect for p in out]==[p.rect for p in original]
 assert [sig(p) for p in out]==[sig(p) for p in original]
 for i in range(len(out)):assert (out[i].get_pixmap().samples!=original[i].get_pixmap().samples)==(i in changed),(dest,i)
 (Path('notation-audit')/dest).write_bytes(data);print(dest,len(data),'changed',[i+1 for i in changed], 'links',sum(len(p.get_links()) for p in out))

# late
from pathlib import Path
import fitz
A=Path('maze-revision')
ink=(37/255,45/255,43/255)
def put(p,x,y,text,size=17,font='Regular',color=ink,align=False):
 fp=str(A/('Andika-'+font+'.ttf'))
 f=fitz.Font(fontfile=fp)
 if align:x-=f.text_length(text,fontsize=size)
 p.insert_text((x,y),text,fontsize=size,fontname='Fix'+font,fontfile=fp,color=color)
def redact(p,rr):
 for r in rr:p.add_redact_annot(fitz.Rect(r),fill=False,cross_out=False)
 p.apply_redactions(images=0,graphics=0,text=0)
def chord(d):
 p=d[23];redact(p,[(48,167,553,221)])
 put(p,49,189.2,'Play C, then E. Count all the letter names from C to E,')
 put(p,49,212.2,'including D, which you didn’t play. What interval is it?')
 put(d[30],54,300,'F major example',12,'Bold')
 return {23,30}
def curtain(d):
 p=d[22]; colors={}
 for b in p.get_text('dict')['blocks']:
  for a in b.get('lines',[]):
   for s in a['spans']:
    if s['text'] in ('Fine','D.C. al Fine'):colors[s['text']]=fitz.sRGB_to_pdf(s['color'])
 assert len(colors)==2
 redact(p,[(295,461,317,479),(435,461,490,479)])
 put(p,323.94,474,'Fine',10,'Italic',colors['Fine'],True)
 put(p,531.69,474,'D.C. al Fine',10,'Italic',colors['D.C. al Fine'],True)
 return {22}
def links(p):return [(l['kind'],str(l['from']),l.get('uri'),l.get('page')) for l in p.get_links()]
for slug,f,title in [('chord',chord,'The Chord That Brought Them Home'),('curtain',curtain,'The Curtain Won’t Wait')]:
 src=Path('notation-audit')/(slug+'.pdf')
 old=fitz.open(src); d=fitz.open(src)
 z=f(d)
 out=src.with_name(title+' - Corrected.pdf')
 d.save(out,garbage=4,deflate=True)
 o=fitz.open(out)
 assert len(o)==len(old)==36 and o.get_toc()==old.get_toc()
 assert [links(p) for p in o]==[links(p) for p in old]
 for i,(p,q) in enumerate(zip(o,old)):
  assert (p.get_pixmap().samples!=q.get_pixmap().samples)==(i in z),(title,i)
 print(out,len(o),out.stat().st_size)
