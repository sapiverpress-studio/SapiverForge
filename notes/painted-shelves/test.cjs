const {chromium}=require('playwright-core');const assert=require('node:assert/strict');
const origin=process.argv[2], names=['Phonics','Activity Packs','Books','Accessories','Craft Box'], paths=['phonics-packs','activity-packs','books','accessories','for-grown-ups'];
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox'],headless:true});
try{for(const [width,height] of [[320,680],[390,844],[925,1640],[1366,850]]){
 const page=await browser.newPage({viewport:{width,height},isMobile:width<500,hasTouch:width<500});
 await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 for(let i=0;i<names.length;i++){
  const result=await page.goto(origin+'/shop/');assert.equal(result.status(),200);
  const scene=page.locator('svg.room-wall');assert.equal(await scene.count(),1);
  assert.equal(await scene.locator('a.shelf-book').count(),5);
  const link=scene.getByRole('link',{name:names[i],exact:true});
  const rect=await link.boundingBox();assert.ok(rect&&rect.width>=44&&rect.height>=44&&rect.y+rect.height<=height,'Book not usable on '+width+': '+names[i]);
  if(i===0){
    const art=await page.request.get(origin+'/shop/images/music-house-piano.webp');assert.equal(art.status(),200);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.evaluate(()=>document.fonts.ready);
    await page.screenshot({path:process.env.SHOP_SCREEN_DIR+'/painted-shop-'+width+'.png',fullPage:true});
  }
  if(i===0){await scene.locator('a.shelf-book').nth(i).focus();await page.keyboard.press('Enter');}
  else if(width<500){await link.tap();}
  else{await link.click();}
  await page.waitForURL(origin+'/shop/'+paths[i]+'/');
  assert.ok(await page.getByRole('heading',{level:1}).isVisible());
 }
 await page.close();
 console.log('PAINTED_SHELVES_PASS '+width+' keyboard and shelf navigation');
}}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});