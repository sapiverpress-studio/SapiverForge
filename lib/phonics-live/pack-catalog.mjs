import {FIRST_PRODUCT} from './seller-policy.mjs';
import {ACTIVITY_PACKS} from './activity-catalog.mjs';
import {PHONICS_BUNDLE} from './phonics-bundle.mjs';
export const DIRECT_PACKS=Object.freeze([FIRST_PRODUCT,...[
 {
  "slug": "sounds-side-by-side",
  "name": "Sounds Side by Side",
  "sku": "hen-bea-sounds-side-by-side-a4-v1",
  "productId": "prod_VoZTAQY7x8hw4G",
  "priceId": "price_1UmwK9GqWG2kPHFEB6bJa0vG",
  "pence": 224,
  "size": 14965732,
  "sha": "bcbd67268376a537e524f051e2456e8f03d45c31e130b842eb995beee1861187",
  "legacy": [
   "ff277d524b113fea9aad87cd96e270788bfc2ba8a9ca098e868c03a54d327178"
  ],
  "legacyRoute": false,
  "pages": 25,
  "version": "sounds-side-by-side-2026-12-15-v1"
 },
 {
  "slug": "one-more-letter",
  "name": "One More Letter",
  "sku": "hen-bea-one-more-letter-a4-v1",
  "productId": "prod_VoZVL4NUt2tX6Z",
  "priceId": "price_1UmwM1GqWG2kPHFEcJ753Efu",
  "pence": 224,
  "size": 14928848,
  "sha": "efba7bce6b1838f5bb4d2bcbd920dbf7b6b3ffb37211235360d517c1f03b7841",
  "legacy": [
   "653262c318b4bf8268d866b4367ea0d1752d6061652ac81fa26a87da6bc55641"
  ],
  "legacyRoute": false,
  "pages": 25,
  "version": "one-more-letter-2026-12-15-v1"
 },
 {
  "slug": "satpin-word-explorers",
  "name": "SATPIN Word Explorers",
  "sku": "hen-bea-satpin-word-explorers-a4-v1",
  "productId": "prod_VoZVAvKE1IUM9A",
  "priceId": "price_1UmwM5GqWG2kPHFEyQErIWQ6",
  "pence": 224,
  "size": 16708750,
  "sha": "849344c731830ca27c180e519628fabb72403493901e0e8060cd31a97622ae85",
  "legacy": [
   "7d55cd303e7694bdd28c16ed751e73a880fa439bde3a18f507d4e446e6ab57c9"
  ],
  "legacyRoute": false,
  "pages": 25,
  "version": "satpin-word-explorers-2026-12-15-v1"
 }
].map(Object.freeze),...ACTIVITY_PACKS,PHONICS_BUNDLE]);
export const findPack=slug=>DIRECT_PACKS.find(p=>p.slug===slug);
export const findSku=sku=>DIRECT_PACKS.find(p=>p.sku===sku);
