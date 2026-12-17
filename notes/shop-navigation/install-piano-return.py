from pathlib import Path
import re
import sys

page = Path(sys.argv[1])
original = page.read_bytes().decode('utf-8')
assert 'data-shop-return' not in original
hero = r'<section\b[^>]*class="[^"]*\bkeyboard-hero\b[^"]*"[^>]*>'
script = "<script data-shop-return>\n(() => {\n  if (window.self !== window.top || !document.referrer) return;\n  const from = new URL(document.referrer);\n  const shopOrigin = 'https://suite.sapiverpress.co.uk';\n  if (from.origin !== shopOrigin || (from.pathname !== '/' && !from.pathname.startsWith('/shop/'))) return;\n  const back = document.createElement('a');\n  back.id = 'return-to-hen-bea-shop';\n  back.className = 'button secondary';\n  back.style.marginBottom = '0.875rem';\n  back.href = shopOrigin + '/shop/';\n  back.textContent = '← Back to Hen & Bea Shop';\n  document.currentScript.before(back);\n})();\n</script>"
new, matched = re.subn(hero, lambda m: m[0] + script, original)
assert matched == 1 and new.replace(script, '', 1) == original
page.write_bytes(new.encode('utf-8'))
