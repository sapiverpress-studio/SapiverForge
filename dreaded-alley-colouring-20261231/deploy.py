import os, json, urllib.request, urllib.error, urllib.parse, hashlib, subprocess, time, tempfile
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
site='ab2847e8-046f-416d-832c-e201634d92a1'
baseline='6aad1d294200a043818dcf2d'
public='https://the-dreaded-alley.netlify.app'
source=Path(__file__).parent
token=os.environ['NETLIFY_AUTH_TOKEN']
assert token and os.environ['GITHUB_REPOSITORY']=='sapiverpress-studio/SapiverForge'
class SafeRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        new=super().redirect_request(req,fp,code,msg,headers,newurl)
        if new is not None and urllib.parse.urlparse(newurl).hostname!='api.netlify.com':
            new.remove_header('Authorization')
        return new
opener=urllib.request.build_opener(SafeRedirect())
def api(path,method='GET',data=None,ctype='application/json',raw=False):
    req=urllib.request.Request('https://api.netlify.com/api/v1/'+path,data=data,method=method,headers={'Authorization':'Bearer '+token,'Content-Type':ctype})
    try:
        with opener.open(req,timeout=90) as res:
            b=res.read()
        return b if raw else json.loads(b)
    except urllib.error.HTTPError as e:
        raise RuntimeError(f'{method} Netlify {path.split("?")[0]} HTTP {e.code}') from None
def current():
    s=api('sites/'+site)
    assert s['name']=='the-dreaded-alley'
    return s['published_deploy']['id']
assert current()==baseline, 'Live baseline changed'
old=api('deploys/'+baseline)
assert not old.get('available_functions') and not old.get('edge_functions_present') and not old.get('server')
rows=api('deploys/'+baseline+'/files')
paths={r['path'].lstrip('/'):r for r in rows}
assert len(paths)==len(rows) and len(paths)>10 and 'index.html' in paths
print('Baseline file inventory:',len(paths),'files',flush=True)
assert '_redirects' in paths, 'Original redirect rules missing from deploy inventory; stopped before publishing'
def retrieve(p):
    row=paths[p]
    assert not p.startswith('/') and '..' not in p.split('/')
    uri='deploys/'+baseline+'/files/'+urllib.parse.quote(p,safe='/')+'?raw=true'
    b=api(uri,raw=True)
    assert hashlib.sha1(b).hexdigest()==row['sha'], f'Baseline file SHA mismatch for {p}'
    return b
root=Path(tempfile.mkdtemp())
# Only original HTML files need to be read; all other assets retained by exact digest.
for p in paths:
    if p.endswith('.html'):
        f=root/p;f.parent.mkdir(parents=True,exist_ok=True);f.write_bytes(retrieve(p))
redirects=retrieve('_redirects')
(root/'_redirects').write_bytes(redirects)
rules=[x for x in redirects.decode().splitlines() if x.strip() and not x.lstrip().startswith('#')]
assert len(rules)==2, 'Original redirect rule count differs'
subprocess.run(['python',str(source/'patch.py'),str(root)],check=True)
hashmap={p:r['sha'] for p,r in paths.items()}
changed={}
for f in root.rglob('*'):
    if not f.is_file():continue
    p=f.relative_to(root).as_posix(); b=f.read_bytes(); sha=hashlib.sha1(b).hexdigest()
    if hashmap.get(p)!=sha:
        changed[p]=b;hashmap[p]=sha
assert set(changed)-set(paths)=={'colouring/index.html','colouring/dreaded-alley-colouring.jpg','colouring/dreaded-alley-colouring.pdf'}
assert len(changed)>=8
assert '_redirects' not in changed
print('Changed paths:',sorted(changed),flush=True)
def ensure_ready(deploy):
    did=deploy['id']; print('Created deploy',did,flush=True)
    for i in range(80):
        d=api('deploys/'+did)
        if d['state']=='ready':return d
        if d['state'] in ('error','rejected'):raise RuntimeError('Deploy failed: '+d['state'])
        time.sleep(3)
    raise RuntimeError('Deploy not ready')
def release(draft):
    assert current()==baseline
    # Use digest manifest and preserve all original assets, with exact original redirect rules.
    response=api('sites/'+site+'/deploys','POST',json.dumps({'files':{'/'+p:v for p,v in hashmap.items()},'draft':draft,'async':False}).encode())
    did=response['id']
    candidates={}
    for p,b in changed.items():candidates[hashmap[p]]=(p,b)
    candidates[hashmap['_redirects']]=('_redirects',redirects)
    for h in response.get('required',[]):
        if h not in candidates:
            oldpath=next(p for p,r in paths.items() if r['sha']==h)
            candidates[h]=(oldpath,retrieve(oldpath))
    for h in response.get('required',[]):
        p,b=candidates[h]
        api('deploys/'+did+'/files/'+urllib.parse.quote(p,safe='/')+'?size='+str(len(b)),'PUT',b,'application/octet-stream')
    d=ensure_ready(response); assert d['site_id']==site
    inventory=api('deploys/'+did+'/files')
    got={v['path'].lstrip('/'):v['sha'] for v in inventory}
    assert got==hashmap, 'Deployment inventory mismatch'
    messages=d.get('summary',{}).get('messages',[])
    assert any('2 redirect rules' in x.get('title','') for x in messages), 'Prior redirects not confirmed'
    return d
def check(url,p):
    with urllib.request.urlopen(url+p,timeout=30) as r:
        b=r.read()
        assert r.status==200
        return b
def verify(url):
    for p in ['/','/timeline','/planting','/wishlist','/ideas','/colouring/']:
        b=check(url,p);assert b"href='/colouring/'" in b, 'Missing navigation on '+p
    assert b'Download A4 PDF (free)' in check(url,'/colouring/')
    for f in ['dreaded-alley-colouring.pdf','dreaded-alley-colouring.jpg']:
        assert check(url,'/colouring/'+f)==(source/f).read_bytes()
    print('All six routes, downloads and artwork verified',flush=True)
d=release(True)
assert current()==baseline,'Unexpected publish; no second deployment'
verify(d['deploy_ssl_url'])
print('Draft verified; existing files and redirects preserved',flush=True)
p=release(False)
assert current()==p['id']
verify(public)
print('PRODUCTION VERIFIED',p['id'],flush=True)
