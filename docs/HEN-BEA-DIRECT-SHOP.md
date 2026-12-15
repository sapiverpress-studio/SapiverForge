# Hen & Bea room storefront
The Music House scene is the shop entrance; the inventory is a separate list. Keep Etsy and Amazon links in the existing marketplaces catalogue. The direct shop does not advertise draft packs or books.

To add a genuine direct product, build its own checked product/checkout page first. Then add one record to `data/hen-bea-shop.json` with its real cover and amount represented on that product page. Categories are phonics, activities and books. Only explicitly published products appear. Empty sections are omitted, and a price mismatch or missing original cover stops the build.

Run `node scripts/build-hen-bea-room-shop.mjs` to regenerate the storefront, then `node scripts/build-hen-bea-room-shop.mjs --check`. Do not reroute the product link to Etsy or Amazon. First Sounds is the only direct product approved as of 15 December. The catalogue is not approval to publish the remaining items.
