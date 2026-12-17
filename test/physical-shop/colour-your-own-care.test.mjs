import test from 'node:test';
import assert from 'node:assert/strict';
import {colourYourOwnCareLink} from '../../lib/physical-shop/colour-your-own-care.mjs';
test('receipt care link goes to the owned neutral guide only for the bag',()=>{
 assert.equal(colourYourOwnCareLink('hen-bea-library-bag-natural-v1'),
 'Colouring and care, including washable fabric pen guidance: https://suite.sapiverpress.co.uk/shop/merch/library-bag/colouring-and-care/');
 assert.equal(colourYourOwnCareLink('hen-bea-first-sounds-a4-v1'),'');
 assert.equal(colourYourOwnCareLink('__proto__'),'');
});
