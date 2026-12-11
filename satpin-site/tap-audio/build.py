"""Add licensed phonics audio to the existing static companion release."""
from pathlib import Path
from urllib.request import urlopen, Request
from urllib.parse import quote
from concurrent.futures import ThreadPoolExecutor
from zipfile import ZipFile, ZIP_DEFLATED
import hashlib, re, sys, json, base64
here=Path(__file__).resolve().parent
expected=json.loads((here/'provider-media.json').read_text())
local=Path(sys.argv[3]) if len(sys.argv)>3 else None

def fetch(url):
    with urlopen(Request(url,headers={'User-Agent':'Sapiver Press phonics build'}),timeout=14) as res:
        return res.read()

if not local:
    public=fetch('https://phonicademy.com/phonemes').decode()
    chunks=set(re.findall(r'/_next/static/chunks/[^"<>]+\.js',public))
    def config(path):
        try:
            return re.search(r'let t="(phonicademy-[a-z0-9]+\.firebasestorage\.app)",r="([a-f0-9-]+)"',fetch('https://phonicademy.com'+path).decode())
        except Exception:
            return None
    with ThreadPoolExecutor(max_workers=8) as workers:
        signatures=[m for m in workers.map(config,chunks) if m]
    assert signatures, 'Phonicademy public media location changed'
    bucket,token=signatures[0].groups()

def provider_clip(entry):
    rel,digest=entry
    kind,key=rel.split('/')
    name=f'phonemes/{key}.mp3' if kind=='sounds' else f'words/{key}-uk.mp3'
    if local:
        data=(local/kind/(key+'.mp3')).read_bytes()
    else:
        data=fetch('https://firebasestorage.googleapis.com/v0/b/'+bucket+'/o/'+quote('assets/audio/'+name,safe='')+'?alt=media&token='+token)
    assert hashlib.sha256(data).hexdigest()==digest, 'Public Phonicademy clip changed: '+key
    return kind,key,data

def audio_uri(value):
    assert len(value)>500 and (value.startswith(b'ID3') or value[0]==255)
    return 'data:audio/mpeg;base64,'+base64.b64encode(value).decode('ascii')

credit=' <span class="audio-credit">Phonics sounds: <a href="https://phonicademy.com">Phonicademy</a>. Some spoken words use <a href="https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_GB/cori/medium/MODEL_CARD">Piper’s British English Cori voice</a> (<a href="https://www.openslr.org/109/">NVIDIA Hi-Fi TTS</a>, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>).</span>'
slugs=['first-sounds','sounds-side-by-side','one-more-letter','word-explorers']
with ZipFile(sys.argv[1]) as original, ZipFile(sys.argv[2],'w',ZIP_DEFLATED) as updated:
    words=sum(map(json.loads,re.findall(r'"words": (\[[^\]]*\])',original.read('books.js').decode())),[])
    assert len(words)==len(set(words))==64
    assert 'grown-ups/index.html' in original.namelist()
    clips={'words':{},'sounds':{}}
    with ThreadPoolExecutor(max_workers=8) as workers:
        for kind,key,data in workers.map(provider_clip,expected.items()):
            clips[kind][key]=audio_uri(data)
    with ZipFile(here/'fallback.zip') as generated:
        assert generated.testzip() is None
        for f in generated.namelist():
            key, suffix=f.split('.')
            assert key in words and suffix=='mp3' and key not in clips['words']
            clips['words'][key]=audio_uri(generated.read(f))
    assert set(clips['words'])==set(words) and set(clips['sounds'])==set('satpin')
    credit_pages={'index.html',*[f'books/{slug}/index.html' for slug in slugs]}
    for item in original.infolist():
        name=item.filename
        data=original.read(name)
        if name in credit_pages:
            text=data.decode()
            assert text.count('</footer>')==1 and 'WEB10' in text
            text=text.replace('</footer>',credit+'</footer>')
            if name!='index.html':
                assert '/app.js' in text
                text=text.replace('/app.js','/app-audio.js').replace('/style.css','/style-audio.css')
            data=text.encode()
        updated.writestr(name,data)
    updated.writestr('app-audio.js',(here/'site/app.js').read_bytes())
    updated.writestr('style-audio.css',(here/'site/style.css').read_bytes())
    updated.writestr('audio.js',(here/'site/audio.js').read_bytes())
    updated.writestr('audio-bank.js','export default '+json.dumps(clips,separators=(',',':'))+';\n')
    print('Ready: all 64 word clips and 6 letter sounds; adult signup retained.')
