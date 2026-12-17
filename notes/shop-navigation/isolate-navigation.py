"""Keep navigation within each Hen & Bea site without changing content or assets."""
import argparse
from html.parser import HTMLParser
from pathlib import Path
import re
from urllib.parse import urljoin, urlsplit

SUITE = 'suite.sapiverpress.co.uk'
MUSIC = 'henandbeas-musichouse.netlify.app'
SUITE_ALIASES = {SUITE, 'sapiver-suite.netlify.app'}
PRESS = {'sapiverpress.co.uk', 'www.sapiverpress.co.uk'}
PUBLISHER_SHOP = {'sapiverprints.etsy.com'}

def route(mode, base, href):
    url = urlsplit(urljoin(base, href.strip()))
    if url.scheme not in ('http', 'https'):
        return None
    path = url.path.rstrip('/').casefold()
    if mode == 'music':
        if (url.hostname in SUITE_ALIASES or
            url.hostname in PUBLISHER_SHOP or
            url.hostname in (PRESS | {MUSIC}) and path.split('/')[1:2] in [['shop'], ['store']]):
            return 'drop'
        return None
    if url.hostname not in SUITE_ALIASES | PRESS:
        return None
    if path == '/shop' or path.startswith(('/shop/', '/api/')):
        return None
    if path in ('', '/index', '/index.html'):
        return 'home'
    if url.hostname in SUITE_ALIASES:
        return 'drop'
    return None

class Navigation(HTMLParser):
    def __init__(self, source, mode, base):
        super().__init__(convert_charrefs=True)
        self.source, self.mode, self.base = source, mode, base
        self.line = [0, *(m.end() for m in re.finditer('\n', source))]
        self.open = None
        self.edits = []
        self.feed(source)
        self.close()
        if self.open:
            raise ValueError('Unclosed matching anchor at '+base)

    def position(self):
        line, col = self.getpos()
        return self.line[line-1]+col

    def handle_starttag(self, tag, attrs):
        if tag != 'a':
            return
        if self.open:
            raise ValueError('Nested anchor at '+self.base)
        href = dict(attrs).get('href') or dict(attrs).get('xlink:href')
        action = route(self.mode, self.base, href) if href else None
        if action:
            self.open = (self.position(), self.get_starttag_text(), action)

    def handle_endtag(self, tag):
        if tag != 'a' or not self.open:
            return
        start, opener, action = self.open
        endtag = self.position()
        end = self.source.index('>', endtag)+1
        inner = self.source[start+len(opener):endtag]
        if action == 'home':
            home = re.sub(r'''\bhref\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)''', 'href="/shop/"', opener, count=1, flags=re.I)
            assert home != opener and 'href="/shop/"' in home
            label = re.sub(r'Sapiver\s+(?:Press|Suite)', 'Hen &amp; Bea Shop', inner, flags=re.I)
            new = home+label+'</a>'
        elif self.mode == 'music':
            middle = re.search(r'''\s*<span aria-hidden="true">·</span>\s*$''', self.source[:start])
            if middle:
                start = middle.start()
            new = ''
        else:
            new = inner if ('<img' in inner or '<svg' in inner) else ''
        self.edits.append((start, end, new))
        self.open = None

def transform(source, mode, base):
    changes = Navigation(source, mode, base).edits
    for start, end, new in reversed(changes):
        source = source[:start]+new+source[end:]
    if changes:
        assert not Navigation(source, mode, base).edits
    return source, len(changes)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('mode', choices=['shop', 'music'])
    ap.add_argument('root', type=Path)
    ap.add_argument('--check', action='store_true')
    args = ap.parse_args()
    mount = args.root/'shop' if args.mode == 'shop' else args.root
    host = SUITE if args.mode == 'shop' else MUSIC
    files = sorted(mount.rglob('*.html'))
    assert files and (mount/'index.html').is_file(), 'Wrong site directory'
    pages, removals = 0, 0
    for file in files:
        name = file.relative_to(args.root).as_posix()
        source = file.read_bytes().decode('utf-8')
        url = 'https://'+host+'/'+name
        output, count = transform(source,args.mode,url)
        if count:
            print(name, count)
            if not args.check:
                file.write_bytes(output.encode('utf-8'))
            pages += 1
            removals += count
    print(f'NAV_LINK_AUDIT mode={args.mode} scanned={len(files)} changed={pages} links={removals}')
    if args.check and removals:
        raise SystemExit(1)

if __name__=='__main__':
    main()
