const {chromium}=require('playwright-core');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const shop='https://suite.sapiverpress.co.uk/shop/';
const out=process.argv[2];
const design=fs.readFileSync('notes/shop-footer-preview.css','utf8');
const extra=String.raw`
<section class="hb-free-shelf" aria-labelledby="hb-free-title">
 <div class="hb-free-inner">
  <p class="hb-free-kicker">A little something to try</p>
  <h2 id="hb-free-title">Play before you pick a pack</h2>
  <p>Two free ways to get started with Hen &amp; Bea.</p>
  <div class="hb-free-links">
   <a class="hb-free-card hb-free-phonics" href="https://hen-bea-satpin.netlify.app/books/first-sounds/"><span class="hb-free-icon" aria-hidden="true">s a t</span><strong>Try first sounds</strong><span>Tap a letter, hear its sound and play.</span><b aria-hidden="true">›</b></a>
   <a class="hb-free-card hb-free-music" href="https://henandbeas-musichouse.netlify.app/music-stories/"><span class="hb-free-icon" aria-hidden="true">♪</span><strong>Play at the Music House</strong><span>Try the piano and explore the music games.</span><b aria-hidden="true">›</b></a>
  </div>
 </div>
</section>
`;
(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,headless:true,args:['--no-sandbox']});
try{
  for(const [width,height] of [[390,844],[925,1640],[1366,900]]){
    const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1});
    const res=await context.request.get(shop);
    const source=await res.text();
    assert.ok(res.ok()&&source.includes('hb-departments hb-doors')&&!source.includes('hb-room-mural'),'Live layout does not match the restored shop');
    const patched=source.replace('</head>','<style>'+design+'</style></head>').replace(/<body\b[^>]*>/,m=>m.slice(0,-1)+' data-hb-bottom-preview>').replace(/<footer\b/,extra+'<footer');
    const page=await context.newPage();
    await page.route(shop,route=>route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:patched}));
    await page.goto(shop);
    const links=page.getByRole('region',{name:'Play before you pick a pack'}).getByRole('link');
    assert.equal(await links.count(),2);
    assert.equal(await page.getByRole('navigation',{name:'Shop departments'}).getByRole('link').count(),5);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.evaluate(()=>document.fonts.ready);
    await page.screenshot({path:out+'/hen-bea-bottom-preview-'+width+'.png',fullPage:true});
    await context.close();
  }
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
