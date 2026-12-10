"""Update the five existing public SATPIN pages without touching assets."""
import sys
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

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
        if entry.filename == "index.html":
            assert data.count(b'</footer>') == 1
            data = data.replace(b'</footer>', b' <a href="/grown-ups/">Hen &amp; Bea emails for grown-ups</a></footer>')
        updated.writestr(entry, data)
    assert pages == PAGES

    # Keep the opt-in code on the separate, adult-facing route only.
    assert 'grown-ups/index.html' not in original.namelist()
    updated.writestr('grown-ups/index.html', "<!doctype html><html lang=\"en-GB\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"description\" content=\"Optional Hen &amp; Bea email tips for parents and carers.\"><title>Hen &amp; Bea’s emails for grown-ups</title><link rel=\"stylesheet\" href=\"/style.css\"><style>\n.grown{max-width:720px;margin:auto}.signup{background:#e8f2ec;padding:clamp(18px,5vw,32px);border-radius:18px;margin:20px 0}.grown p{max-width:62ch}.reveal{min-height:44px;background:#185744;color:white;border:1px solid #185744;border-radius:9px;padding:10px 18px;font-weight:700;font-size:1rem}.reveal:focus-visible{outline:3px solid #a65320;outline-offset:4px}#signup-mount{max-width:580px;margin:14px 0}details{margin:20px 0}summary{cursor:pointer;font-weight:700}\n</style><script defer src=\"/grown-ups/signup.js\"></script></head><body><header><a href=\"/\" class=\"brand\"><span>HEN &amp; BEA</span> <small>SATPIN readers</small></a></header><main class=\"grown\"><section class=\"hero\"><p class=\"eyebrow\">FOR PARENTS AND CARERS</p><h1>Little things to try at home</h1><p>Get four short emails with free phonics activities, a rainy-day railway game and tips on choosing Hen &amp; Bea printables.</p></section><section class=\"signup\" aria-labelledby=\"signup-heading\"><h2 id=\"signup-heading\">Get the Hen &amp; Bea emails</h2><p>The optional signup form is provided by GetResponse. Opening it loads their service, which can use cookies and collect browser information. The free activities are open whether or not you sign up.</p><button type=\"button\" class=\"reveal\" id=\"show-signup\">Load the signup form</button><p id=\"signup-status\" role=\"status\"></p><div id=\"signup-mount\"></div><noscript><p>The optional form needs JavaScript. The free activity links still work.</p></noscript></section><details><summary>How we use your email</summary><p>Sapiver Press uses your email to confirm your signup and send Hen &amp; Bea phonics tips, activity ideas and occasional links to printables. Use a grown-up’s email, not a child’s. You can unsubscribe in any email. GetResponse processes the signup for Sapiver Press.</p><p>For privacy questions, email <a href=\"mailto:support@sapiverpress.co.uk\">support@sapiverpress.co.uk</a>.</p></details><p><a href=\"/\">Back to the free SATPIN activities</a></p></main><footer>Published by Sapiver Press.</footer></body></html>\n".encode(), compress_type=ZIP_DEFLATED)
    assert 'grown-ups/signup.js' not in original.namelist()
    updated.writestr('grown-ups/signup.js', "'use strict';\ndocument.getElementById('show-signup').addEventListener('click', function () {\n  const status = document.getElementById('signup-status');\n  const mount = document.getElementById('signup-mount');\n  this.disabled = true;\n  status.textContent = 'Loading the signup form…';\n  const form = document.createElement('getresponse-form');\n  form.setAttribute('form-id', 'ef1fcd38-1750-47d0-8ad3-e10798b1a0dc');\n  form.setAttribute('e', '1');\n  mount.replaceChildren(form);\n  window.__GetResponseAnalyticsObject = 'GrTracking';\n  window.GrTracking = window.GrTracking || function () {\n    (window.GrTracking.q = window.GrTracking.q || []).push(arguments);\n  };\n  const script = document.createElement('script');\n  script.async = true;\n  script.crossOrigin = 'use-credentials';\n  script.src = 'https://an.gr-wcon.com/script/cee216f7-1bf8-40f5-8682-95b101fb2e9e/ga.js';\n  script.addEventListener('load', () => { status.textContent = ''; });\n  script.addEventListener('error', () => {\n    status.textContent = 'The signup form couldn’t load. Please try again, or go back to the free activities.';\n    this.disabled = false;\n    script.remove();\n  });\n  document.head.append(script);\n});\n".encode(), compress_type=ZIP_DEFLATED)
