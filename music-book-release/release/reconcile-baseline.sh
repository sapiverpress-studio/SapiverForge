#!/usr/bin/env bash
# Rebuild only the production bytes already served on this exact Netlify deployment.
set -Eeuo pipefail
trap 'echo "Music House baseline guard failed at line $LINENO" >&2' ERR
: "${MUSIC_BASELINE:?}"; : "${RUNNER_TEMP:?}"
test "$MUSIC_BASELINE" = 6b26555ee71c800430dd0b25
S="$GITHUB_WORKSPACE"
P="$S/production"
C="$S/current-source"
F="$S/verified-colouring/final-colouring-20261219"
sed "s/6afc2d79bbca04e34524f8bc/$MUSIC_BASELINE/" "$C/scripts/verify-companion-live-baseline.mjs" > "$RUNNER_TEMP/music-baseline.mjs"
node "$RUNNER_TEMP/music-baseline.mjs" "$P/public" --reconcile
mkdir -p "$P/lib/"{activity-house,phonics-live,physical-shop} "$P/test/"{physical-shop,phonics-live} "$P/scripts"
cp "$S/companion-source/lib/activity-house/"*.mjs "$P/lib/activity-house/"
cp "$S/companion-source/lib/companion-book-route.mjs" "$P/lib/"
cp "$S/companion-source/netlify/functions/companion-book.mjs" "$P/netlify/functions/"
cp "$C/lib/phonics-live/"*.mjs "$P/lib/phonics-live/"
cp "$C/netlify/functions/"*.mjs "$P/netlify/functions/"
cp "$C/test/phonics-live/"*.test.mjs "$P/test/phonics-live/"
cp "$S/verified-colouring/lib/physical-shop/"*.mjs "$P/lib/physical-shop/"
cp "$S/verified-colouring/test/physical-shop/"*.mjs "$P/test/physical-shop/"
cp "$S/verified-colouring/netlify/functions/library-bag.mjs" "$P/netlify/functions/"
rm -f "$P/netlify/functions/phonics-stock-import.mjs"
test ! -e "$P/netlify/functions/deploy-succeeded.mjs"
curl -fsSL --retry 2 --max-time 20 https://suite.sapiverpress.co.uk/shop/merch/library-bag/Andika-Regular.woff2 -o "$RUNNER_TEMP/music-andika.woff2"
printf '%s  %s\n' bd46cba17fb1ee30023f88376810cee1787c918d34933e0d761485375e2c1bcb "$RUNNER_TEMP/music-andika.woff2" | sha256sum -c -
python3 "$S/verified-colouring/notes/shop-navigation/isolate-navigation.py" shop "$P/public" --check
node "$S/reviewed-listing/notes/route-library-bag-webhook.mjs" "$P"
python3 - "$P" "$C" "$F" "$RUNNER_TEMP" <<'PY'
import json,sys
from pathlib import Path
p,c,f,stage=map(Path,sys.argv[1:])
add=json.loads((c/'release-transfer-20261217/release-catalog.json').read_text())['packs']
assert len(add)==2
catalog=p/'lib/phonics-live/activity-catalog.mjs'
s=catalog.read_text()
at=s.rfind('].map(p=>Object.freeze(')
assert at>0 and all('"'+x['slug']+'"' not in s for x in add)
catalog.write_text(s[:at].rstrip().rstrip(',')+',\n'+json.dumps(add,ensure_ascii=False,indent=2)[1:-1]+'\n'+s[at:])
# The exact current static bytes were fetched above. Rebuild runtime catalogue records
# only; do not try to reapply historical cover rewrites to already-correct HTML.
m=json.loads((f/'stock.json').read_text())
m['assets']=[]
(stage/'music-baseline-no-asset-rewrites.json').write_text(json.dumps(m))
PY
cd "$P"
npm ci --ignore-scripts --no-audit --no-fund
# These two snapshot tests were written before the two previously approved
# activity releases replayed above. Preserve the check, using the actual baseline.
python3 - <<'PYTEST'
from pathlib import Path
for name in ('activity-bundle.test.mjs','multi-pack.test.mjs'):
    p=Path('test/phonics-live')/name
    s=p.read_text()
    old='assert.equal(DIRECT_PACKS.length,19);'
    assert s.count(old)==1
    p.write_text(s.replace(old,'assert.equal(DIRECT_PACKS.length,21);'))
PYTEST
node --test test/physical-shop/*.test.mjs test/phonics-live/*.test.mjs
node "$F/restore-unchanged-dino-catalogue.mjs" "$S/verified-colouring/dino-colouring-20261219"
node "$F/catalogue_stage.mjs" "$F/prior-four-no-assets.json" "$P" "$F"
node "$F/catalogue_stage.mjs" "$RUNNER_TEMP/music-baseline-no-asset-rewrites.json" "$P" "$F"
cmp lib/companion-book-route.mjs "$F/route-original.mjs"
node "$F/test.mjs"
install "$F/route-updated.mjs" lib/companion-book-route.mjs
node --input-type=module -e "import {DIRECT_PACKS} from './lib/phonics-live/pack-catalog.mjs'; if(DIRECT_PACKS.length!==25)process.exit(1);"
echo 'MUSIC_OLD_PRODUCTION_REPLAY_VERIFIED'
