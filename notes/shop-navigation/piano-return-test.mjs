import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)(process.env.RUNNER_TEMP+'/piano-qa/node_modules/playwright-core');
const origin='https://henandbeas-musichouse.netlify.app';
const shop='https://suite.sapiverpress.co.uk/shop/';
const url=origin+'/keyboard/';
const staged=process.argv[2]?fs.readFileSync(process.argv[2],'utf8'):null;
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox']});
try{
 for(const viewport of [{width:390,height:844},{width:1366,height:850}]){
  const isMobile=viewport.width<500;
  const page=await browser.newPage({viewport,isMobile,hasTouch:isMobile});
  if(staged)await page.route(url,route=>route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:staged}));
  await page.goto(url,{waitUntil:'domcontentloaded'});
  assert.equal(await page.locator('#return-to-hen-bea-shop').count(),0,'Direct visitors must not see a shop link');
  await page.goto(shop,{waitUntil:'domcontentloaded'});
  const entry=page.getByRole('link',{name:'Play the full Music House piano',exact:true});
  await entry.scrollIntoViewIfNeeded();
  const point=await entry.locator('path').evaluate(el=>new DOMPoint(945,1320).matrixTransform(el.getScreenCTM()).toJSON());
  if(isMobile)await page.touchscreen.tap(point.x,point.y);
  else await page.mouse.click(point.x,point.y);
  await page.waitForURL(url,{waitUntil:'domcontentloaded'});
  const back=page.getByRole('link',{name:'← Back to Hen & Bea Shop',exact:true});
  await back.waitFor({state:'visible'});
  await page.evaluate(()=>document.fonts.ready);
  const rect=await back.boundingBox();
  assert.ok(rect && rect.y>=0 && rect.y+rect.height<=viewport.height && rect.height>=36,'Return link is not visible near the top');
  assert.equal(await back.getAttribute('href'),shop);
  assert.ok(await page.getByRole('button',{name:'Play C, octave 4',exact:true}).isVisible());
  if(isMobile)await back.tap();else {await back.focus();await page.keyboard.press('Enter');}
  await page.waitForURL(shop,{waitUntil:'domcontentloaded'});
  assert.equal(await page.locator('a.shelf-book').count(),5);
  await page.close();
  console.log('PIANO_SHOP_ROUND_TRIP '+viewport.width);
 }
}finally{await browser.close();}
