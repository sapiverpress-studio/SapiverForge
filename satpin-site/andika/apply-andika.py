"""Install unchanged, hash-checked Andika 7 files for all static SATPIN pages."""
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile, ZIP_DEFLATED
import json,sys
here=Path(__file__).resolve().parent
assets=json.loads((here/'font-manifest.json').read_text())
url='https://software.sil.org/downloads/r/andika/Andika-7.000.zip'
blob=Path(sys.argv[3]).read_bytes() if len(sys.argv)>3 else urlopen(url,timeout=35).read()
with ZipFile(BytesIO(blob)) as fonts, ZipFile(sys.argv[1]) as src, ZipFile(sys.argv[2],'w',ZIP_DEFLATED) as out:
    count=0
    for entry in src.infolist():
        data=src.read(entry)
        if entry.filename.endswith('.html'):
            assert data.count(b'</head>')==1 and b'Andika.css' not in data
            data=data.replace(b'</head>',b'<link rel="stylesheet" href="/fonts/andika-7/Andika.css"></head>',1)
            count+=1
        out.writestr(entry,data)
    assert count==6
    for basename,hash in assets.items():
        matches=[n for n in fonts.namelist() if n.rsplit('/',1)[-1]==basename]
        assert len(matches)==1,basename
        data=fonts.read(matches[0])
        assert sha256(data).hexdigest()==hash,basename
        out.writestr('fonts/andika-7/'+basename,data)
    out.writestr('fonts/andika-7/Andika.css',(here/'Andika.css').read_bytes())
