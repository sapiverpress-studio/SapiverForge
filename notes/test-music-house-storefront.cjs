const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const root=process.argv[2];
const names=['Phonics','Activity Packs','Books','Accessories','Craft Box'];
const paths=['/shop/phonics-packs/','/shop/activity-packs/','/shop/books/','/shop/accessories/','/shop/for-grown-ups/'];
(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
try{
 for(const width of [320,390,925,1366]){
 const page=await browser.newPage({viewport:{width,height:width===925?1640:width===1366?900:680},isMobile:width<500,deviceScaleFactor:1,hasTouch:width<500});
 await page.route('**/*',route=>new URL(route.request().url()).origin===root?route.continue():route.abort());
 for(let i=0;i<names.length;i++){
   const start=await page.goto(root+'/shop/');
   assert.equal(start.status(),200);
   const nav=page.getByRole('navigation',{name:'Shop departments',exact:true});
   assert.equal(await nav.getByRole('link').count(),5);
   if(i===0){
     assert.equal(await nav.locator('.hb-wood-shelf').count(),2);
     assert.equal(await nav.locator('.hb-stock-object').count(),5);
     await page.locator('.hb-room-mural img').evaluate(img=>img.decode());
     await Promise.all((await nav.locator('img').all()).map(img=>img.evaluate(async e=>{try{await e.decode();}catch{throw Error('Shelf cover did not load: '+e.getAttribute('src'));}})));
     for(const tile of await nav.getByRole('link').all()){
       const art=await tile.locator('.hb-stock-object').boundingBox();
       const label=await tile.locator('.hb-stock-label').boundingBox();
       assert.ok(art&&label&&art.y+art.height<=label.y+1&&label.height>=13,'Cover obscures its shelf label at '+width);
       for(const im of await tile.locator('img').all()){
         const ib=await im.boundingBox();
         assert.ok(ib&&ib.y+ib.height<=label.y+1&&ib.height<=86,'Cover hangs over label at '+width);
       }
     }
     const bg=await page.locator('.hb-room-mural').boundingBox();
     const view=page.viewportSize();
     assert.ok(bg&&bg.x===0&&bg.width>=view.width&&bg.height>=view.height-1,'Mural must reach all edges and fill the screen');
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Shop entrance overflows horizontally');
     await page.screenshot({path:process.env.SHOP_SCREEN_DIR+'/storefront-'+width+'.png',fullPage:true});
   }
   const link=nav.getByRole('link',{name:new RegExp('^'+names[i])});
   const box=await link.boundingBox();
   assert.ok(box&&box.y>=0&&box.y+box.height<=page.viewportSize().height&&box.x>=0&&box.x+box.width<=width&&box.height>=44,'Off-screen or small '+names[i]+' at '+width);
   await link.click();
   await page.waitForURL(root+paths[i]);
   assert.ok(await page.getByRole('heading',{level:1}).isVisible());
   assert.equal(await page.locator('nav[aria-label="Shop departments"] a[aria-current="page"]').count(),1);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal overflow on '+paths[i]+' at '+width);
   if(i===0)assert.equal(await page.locator('main a[href^="/shop/phonics/"]').count(),5);
   if(i===1)assert.equal(await page.locator('main a[href^="/shop/activity/"]').count(),16);
   if(i===2)assert.equal(await page.locator('#coming-soon').count(),1);
   if(i===3)assert.ok(await page.getByRole('link',{name:'View the library bag'}).isVisible());
   if(i===4)assert.ok(await page.getByRole('heading',{name:'Pens, crayons & colouring books'}).isVisible());
 }
 await page.close();
 console.log('SHOP_NAVIGATION_PASS viewport='+width+' all five departments without scrolling');
 }
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});