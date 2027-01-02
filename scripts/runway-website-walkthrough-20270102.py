import os,pathlib,json,time,subprocess,urllib.request,urllib.error,hashlib,math,uuid
from playwright.sync_api import sync_playwright
from PIL import Image,ImageDraw,ImageFont
ROOT=pathlib.Path('/tmp/henbea-tour-render');ROOT.mkdir(exist_ok=True)
OUT=ROOT/'encrypted';OUT.mkdir(exist_ok=True)
BASE='https://henandbeas-musichouse.netlify.app'
API='https://api.dev.runwayml.com'
KEY=os.environ['RUNWAYML_API_SECRET'].strip()
assert KEY
SCRIPT=[
 ("Visit the Music House","Open Free music", "Here’s how to use Hen and Bee’s Music House. Tap Free music to choose a room."),
 ("Play the piano","Choose a sound • tap the keys", "Open the Piano Room, choose a sound, and tap the keys to play."),
 ("Try the Rhythm Room","Make a four-beat pattern", "In the Rhythm Room, pick four beats to build your own rhythm. Then press Play my rhythm."),
 ("Explore Phonics House","Find First Sounds • tap a letter", "Visit Phonics House, open First Sounds, and tap a letter to hear its sound. You can build words too."),
 ("Print a colouring page","Download a free PDF", "Open Colouring and choose a free printable. Print the colouring page, or the extra activities too."),
 ("Come back any time","Free learner activities", "All the learners’ rooms are free. Enjoy exploring together.")
]
receipt={'private':True,'website':BASE,'script':[x[2] for x in SCRIPT],'real_browser_recording':True,'tasks':[],'captures':[]}
def ff(*args):subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y',*map(str,args)],check=True)
def duration(f):return float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','default=nk=1:nw=1',str(f)]))
def api(path,payload=None):
 h={'Authorization':'Bearer '+KEY,'X-Runway-Version':'2024-11-06','Accept':'application/json'}
 if payload is not None:h.update({'Content-Type':'application/json','X-Runway-Tags':'campaign:hen-bea-website-tour-20270102'})
 request=urllib.request.Request(API+path,data=None if payload is None else json.dumps(payload).encode(),headers=h)
 try:
  with urllib.request.urlopen(request,timeout=60) as r: return json.loads(r.read(1000000))
 except urllib.error.HTTPError as e:
  receipt['api_error']={'path':path,'status':e.code,'detail':e.read(12000).decode(errors='replace')}
  raise RuntimeError(f'Runway request failed: {path} HTTP {e.code}') from None
def download(url,file,limit=50_000_000):
 assert url.startswith('https://')
 with urllib.request.urlopen(url,timeout=60) as r: data=r.read(limit+1)
 assert 0<len(data)<=limit
 file.write_bytes(data)
 return data
def wait(pg,sec):pg.wait_for_timeout(int(sec*1000))
def tap(pg,l,hold=.12):
 l.scroll_into_view_if_needed();wait(pg,.22)
 b=l.bounding_box();assert b and b['width']>0 and b['height']>0
 x=b['x']+b['width']/2;y=b['y']+b['height']*(.84 if 'white-key' in (l.get_attribute('class') or '') else .5)
 # Visual marker only, never changes site content or controls.
 pg.evaluate('''([x,y])=>{const e=document.createElement('div');Object.assign(e.style,{position:'fixed',left:(x-19)+'px',top:(y-19)+'px',width:'38px',height:'38px',border:'4px solid #d79437',background:'#fff4bc66',borderRadius:'50%',zIndex:2147483647,pointerEvents:'none',boxShadow:'0 0 0 2px white'});document.body.append(e);setTimeout(()=>e.remove(),700)}''',[x,y])
 pg.mouse.move(x,y);wait(pg,.18);pg.mouse.down();wait(pg,hold);pg.mouse.up();wait(pg,.45)
def load(pg,path):
 r=pg.goto(BASE+path,wait_until='domcontentloaded',timeout=30000);assert r and r.status==200,(path,r.status if r else None)
 pg.evaluate('document.fonts.ready');wait(pg,.5)
def capture(browser,i,path,action):
 ctx=browser.new_context(viewport={'width':540,'height':850},device_scale_factor=1,record_video_dir=str(ROOT/'recordings'),record_video_size={'width':540,'height':850},accept_downloads=True)
 pg=ctx.new_page();load(pg,path);start=time.monotonic();pg.screenshot(path=str(ROOT/f'scene{i}-start.png'))
 action(pg);wait(pg,.55);end=time.monotonic();pg.screenshot(path=str(ROOT/f'scene{i}-end.png'));title=pg.title();url=pg.url
 v=pg.video;ctx.close();source=pathlib.Path(v.path());total=duration(source)
 length=end-start
 start_offset=max(0,total-length-0.35);file=ROOT/f'scene{i}.mp4'
 ff('-ss',f'{start_offset:.3f}','-i',source,'-vf','fps=24,setsar=1','-an','-c:v','libx264','-pix_fmt','yuv420p','-crf','17',file)
 receipt['captures'].append({'scene':i,'title':title,'url':url,'seconds':duration(file),'sha256':hashlib.sha256(file.read_bytes()).hexdigest()})
 print('Captured',i,title,round(duration(file),1),flush=True)
def home(pg):
 wait(pg,1.3)
 tap(pg,pg.get_by_role('link',name='Free music',exact=True).first)
 pg.wait_for_url('**/free-music/')
 pg.locator('h1').wait_for();wait(pg,2.0)
def keys(pg):
 pg.locator('#interactiveKeyboard .white-key').first.wait_for(timeout=15000)
 pg.locator('.piano-console').scroll_into_view_if_needed();wait(pg,.6)
 pg.locator('#instrumentSelect').select_option('grand');wait(pg,.4)
 # Tap actual notes so pressed keys and feedback are real.
 for n in ['C4','D4','E4']:
  tap(pg,pg.locator(f'.music-key[data-note="{n}"]'),.30)
 wait(pg,1.0)
def rhythm(pg):
 pg.locator('#build-cards button').first.wait_for(timeout=15000)
 pg.locator('#build-cards').scroll_into_view_if_needed();wait(pg,.6)
 cards=pg.locator('#build-cards button')
 for idx in [0,1,0,1]:
  tap(pg,cards.nth(idx),.10)
 assert pg.locator('#play-bar').is_enabled()
 tap(pg,pg.locator('#play-bar'));wait(pg,1.35)
def phonics(pg):
 pg.get_by_role('link',name='Start with First Sounds').wait_for()
 wait(pg,.7);tap(pg,pg.get_by_role('link',name='Start with First Sounds'))
 pg.wait_for_url('**/phonics-house/books/first-sounds/')
 pg.locator('.audio-letters button').first.wait_for(timeout=15000)
 tap(pg,pg.locator('.audio-letters button').first);wait(pg,.45)
 tap(pg,pg.get_by_role('button',name='Build it'));wait(pg,1.2)
def colouring(pg):
 link=pg.get_by_role('link',name='Download free PDF').first
 link.scroll_into_view_if_needed();wait(pg,.8)
 with pg.expect_download(timeout=20000) as pending:tap(pg,link)
 dl=pending.value;dl.save_as(str(ROOT/'colouring-sample.pdf'))
 assert (ROOT/'colouring-sample.pdf').read_bytes().startswith(b'%PDF')
 receipt['download_verified']=True
 wait(pg,1.4)
def final(pg):
 pg.locator('svg.room').scroll_into_view_if_needed();wait(pg,3)
try:
 # Capture and validate the actual website before any credit-consuming request.
 with sync_playwright() as p:
  b=p.chromium.launch(headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
  for i,(path,func) in enumerate([('/',home),('/keyboard/',keys),('/rhythm/',rhythm),('/phonics-house/',phonics),('/colouring/',colouring),('/',final)]):
   capture(b,i,path,func)
  b.close()
 assert receipt.get('download_verified') and len(receipt['captures'])==6
 # Exact Andika typography captured from public official site.
 from fontTools.ttLib import TTFont
 for variant in ['Regular','Bold']:
  w=ROOT/f'Andika-{variant}.woff2'
  download(BASE+'/assets/Andika-'+variant+'.woff2',w,5_000_000)
  f=TTFont(w);f.flavor=None;f.save(ROOT/f'Andika-{variant}.ttf')
 before=api('/v1/organization').get('creditBalance');receipt['balance_before']=before
 assert isinstance(before,(int,float)) and before>=6,'Insufficient existing API credits; no topup'
 # Six short speech-only requests, one per real screen-recorded chapter.
 # Eleven v4 pricing is 5 credits/1000 characters, per-generation minimum 1.
 for i,(_,_,line) in enumerate(SCRIPT):
  task=api('/v1/text_to_speech',{'model':'eleven_v4','promptText':line,'voice':{'type':'runway-preset','presetId':'Eleanor'}})
  tid=task['id'];uuid.UUID(tid);receipt['tasks'].append({'id':tid,'scene':i,'state':'submitted'});print('Narration request accepted',i,flush=True)
  for n in range(100):
   t=api('/v1/tasks/'+tid);state=t.get('status','').upper()
   if state=='SUCCEEDED':break
   if state in ('FAILED','CANCELLED','CANCELED'):raise RuntimeError('Narration task '+str(i)+' '+state)
   time.sleep(3)
  else:raise RuntimeError('Narration still processing, do not resubmit')
  f=ROOT/f'speech{i}.mp3';download(t['output'][0],f)
  receipt['tasks'][-1].update({'state':'SUCCEEDED','sha256':hashlib.sha256(f.read_bytes()).hexdigest(),'seconds':duration(f)})
  print('Narration ready',i,round(duration(f),2),flush=True)
 after=api('/v1/organization').get('creditBalance');receipt['balance_after']=after;receipt['charged_credits']=before-after
 # Screen occupies 1080x1700 (88.5% of social video); elegant title and short caption.
 def font(size,bold=False):return ImageFont.truetype(str(ROOT/('Andika-Bold.ttf' if bold else 'Andika-Regular.ttf')),size)
 for i,(title,caption,line) in enumerate(SCRIPT):
  card=Image.new('RGB',(1080,1920),'#f5edda');d=ImageDraw.Draw(card)
  d.rectangle((0,0,1080,85),fill='#244e43');d.text((540,41),f'{i+1} / 6  ·  {title}',font=font(41,True),fill='white',anchor='mm')
  d.rectangle((0,1785,1080,1920),fill='#244e43');d.text((540,1816),caption,font=font(35,True),fill='white',anchor='mm')
  d.text((540,1869),'Hen & Bea’s Music House',font=font(30),fill='#f5e2a7',anchor='mm')
  card.save(ROOT/f'frame{i}.png')
  silent=ROOT/f'scene{i}.mp4';audio=ROOT/f'speech{i}.mp3';ad=duration(audio);vd=duration(silent)
  seconds=max(ad+.45,vd)
  # Screen actions are kept at normal speed, pad end with last real frame if needed.
  stretch=max(1.,seconds/vd)
  ff('-i',silent,'-i',audio,'-loop','1','-i',ROOT/f'frame{i}.png','-filter_complex',f'[0:v]setpts={stretch:.6f}*PTS,scale=1080:1700:flags=lanczos,setsar=1[v];[2:v][v]overlay=0:85:shortest=1,format=yuv420p,fps=24[vid];[1:a]adelay=180|180,apad,loudnorm=I=-16:TP=-1.5:LRA=9[aud]','-map','[vid]','-map','[aud]','-t',f'{seconds:.3f}','-c:v','libx264','-preset','fast','-crf','20','-c:a','aac','-b:a','160k','-movflags','+faststart',ROOT/f'final{i}.mp4')
 (ROOT/'concat.txt').write_text('\n'.join(f"file 'final{i}.mp4'" for i in range(6)))
 finalfile=ROOT/'Hen-and-Bea-Website-Walkthrough.mp4'
 ff('-f','concat','-safe','0','-i',ROOT/'concat.txt','-c','copy','-movflags','+faststart',finalfile)
 ff('-i',finalfile,'-f','null','-')
 receipt['video_sha256']=hashlib.sha256(finalfile.read_bytes()).hexdigest();receipt['video_bytes']=finalfile.stat().st_size;receipt['runtime']=duration(finalfile)
 print('Complete',receipt['runtime'],'seconds; credit delta',receipt['charged_credits'],flush=True)
except Exception as e:
 receipt['error']=str(e)[:400]; print('STOPPED',str(e)[:300],flush=True)
 raise
finally:
 # Repository is public. Only an encrypted artifact is uploaded; no key or private proof in Git.
 (ROOT/'receipt.json').write_text(json.dumps(receipt,indent=2))
 pub=ROOT/'public.pem';pub.write_text('''-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA0hv/OorOTDf5fP9mZrp9
bZrxZkqcQU/N8z9nFwVnCieJhQ1gVqBSaxbvezTa8uzgIMv1LEeA8jE9IecJB4T8
COS40ibLPAGBzEPfg58fYCBSr8TSK9BvZY555Cw2zFE/vJB4Vt4/pWxU+PCTh55P
+0ZsTahtz+fJsTOU1oLnD+rIsD0VtOViwU8D+l+bJxnj2FwWmix+e4ypK1x0sVXy
jYp7y09rNjzoezg8j63yOrXRI6b9tPzQbcHLQuaVcuD70h5WGNXVIr4GYFkbyuez
In1rNuPsl+mfHfsn0TkBZ7AsVoSEvisppyJjEryDfoQTKfXGSpIBWbhDllPI9vlH
pwIDAQAB
-----END PUBLIC KEY-----
''')
 secret=ROOT/'password';secret.write_text(os.urandom(32).hex());secret.chmod(0o600)
 for f in [ROOT/'receipt.json',ROOT/'Hen-and-Bea-Website-Walkthrough.mp4',*ROOT.glob('scene*-start.png'),*ROOT.glob('scene*-end.png'),*ROOT.glob('speech*.mp3'),*ROOT.glob('scene[0-9].mp4')]:
  if f.exists():subprocess.run(['openssl','enc','-aes-256-cbc','-pbkdf2','-iter','200000','-salt','-in',str(f),'-out',str(OUT/(f.name+'.enc')),'-pass','file:'+str(secret)],check=True)
 subprocess.run(['openssl','pkeyutl','-encrypt','-pubin','-inkey',str(pub),'-pkeyopt','rsa_padding_mode:oaep','-pkeyopt','rsa_oaep_md:sha256','-in',str(secret),'-out',str(OUT/'password.enc')],check=True)
 secret.unlink()
