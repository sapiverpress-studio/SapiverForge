"""Update the five existing public SATPIN pages without touching assets."""
import sys
from pathlib import Path
from zipfile import ZipFile

EXTRA = ' <span class="shop-promo">For grown-ups: <a href="https://sapiverprints.etsy.com?coupon=WEB10">Shop printable books on Etsy (WEB10)</a></span>'
PAGES = {"index.html", *(
    f"books/{slug}/index.html" for slug in (
        "first-sounds", "sounds-side-by-side", "one-more-letter", "word-explorers"
    )
)}
anchor = b"About BSL</a></footer>"
with ZipFile(sys.argv[1]) as original, ZipFile(sys.argv[2], "w") as updated:
    pages = set()
    for entry in original.infolist():
        data = original.read(entry)
        if entry.filename in PAGES:
            assert data.count(anchor) == 1, entry.filename
            data = data.replace(anchor, b"About BSL</a>" + EXTRA.encode() + b"</footer>")
            pages.add(entry.filename)
        updated.writestr(entry, data)
    assert pages == PAGES
