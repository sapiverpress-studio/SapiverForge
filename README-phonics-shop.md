# First Sounds direct shop
The preview route lives at /shop/phonics/. It shows the new cover proof and five actual page excerpts, and keeps the free companion linked. It is noindex, not added to navigation and not deployed to production. GBP 2.24 is the test amount, matching the agreed 10% direct-shop saving from the £2.49 Etsy list price.

## Test preview
1. Deploy this branch only to an isolated HTTPS preview. Do not use the production origin.
2. In Stripe test mode create a one-time GBP 2.24 price. Set Functions-only secrets on the test deployment: STRIPE_PHONICS_TEST_KEY (test key only), STRIPE_PHONICS_TEST_PRICE, PHONICS_TEST_ORIGIN (exact preview https origin, no trailing slash), PHONICS_TEST_BLOB_KEY, PHONICS_TEST_CHECKOUT=true. Never put the key in source, HTML or chat.
3. Using an authenticated Netlify CLI against the preview's private store, seed the original First_Sounds_Etsy_A4.pdf into private-phonics-downloads under first-sounds-<sha256>.pdf. Confirm the uploaded byte count and digest. Do not put the PDF in public or source control.
4. Run node test/phonics-checkout-contract.mjs. On the real Stripe test page check happy path, rejected card, cancellation, a mobile return and download. Compare the actual downloaded PDF with the original SHA-256. Test on a fresh browser that the order URL cannot download without the checkout cookie. Disable or remove the preview after testing.

## Before production
This code rejects live Stripe keys and sessions. Do not remove that gate just to launch. Confirm merchant account and payout onboarding, target territories and tax-inclusive display price; publish the seller information, terms, privacy, refund and digital delivery disclosures; capture required digital-delivery consent; and add signed webhook-driven fulfilment with durable idempotent order records and a buyer email/redownload route. Do not opt customers into marketing. Verify payment/refund/download on a staging domain, including file size/streaming limits, and only then link the shop publicly. Production confirmation must never be inferred from a redirect alone.
