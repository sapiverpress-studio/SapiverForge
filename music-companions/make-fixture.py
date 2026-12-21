from pathlib import Path
import sys
p=Path(sys.argv[1]); o=Path(sys.argv[2]);s=p.read_text()
def swap(a,b):
 global s
 assert s.count(a)==1,a
 s=s.replace(a,b)
swap("const {MUSIC_BOOKS}=await load('music-book-catalog');","const {MUSIC_BOOKS}=await load('music-book-catalog');\nconst {MUSIC_COMPANIONS}=await load('music-companion-catalog');\nassert.equal(MUSIC_COMPANIONS.length,14);")
swap('for(const p of MUSIC_BOOKS){',"""for(const p of MUSIC_COMPANIONS.filter(q=>!q.musicPair)){
 const f=p.files[0], b=readFileSync(join(pdf,p.slug+'.pdf'));
 assert.equal(H(b),f.sha);assert.equal(b.length,f.size);storeFiles.set(f.key,b);
}
for(const p of [...MUSIC_BOOKS,...MUSIC_COMPANIONS]){
 if(p.musicCompanion){assert.equal(p.pence,p.musicPair?699:199);assert.equal(p.files.length,p.musicPair?2:1);}""")
swap("assert.ok(markup.includes(p.bundle?'Seven interactive PDF books':'interactive PDF book'));","assert.ok(markup.includes(p.musicCompanion?(p.musicPair?'storybook and printable activity pack':'41-page A4 printable'):(p.bundle?'Seven interactive PDF books':'interactive PDF book')));")
swap("assert.ok(!str.includes('ZIP')&&!str.includes('A4'));","assert.ok(!str.includes('ZIP'));if(!p.musicCompanion)assert.ok(!str.includes('A4'));")
swap("assert.ok(emailText.includes(p.bundle?'seven separate interactive PDFs':'interactive PDF'));","assert.ok(emailText.includes(p.musicCompanion?(p.musicPair?'interactive storybook and printable activity pack':'printable Music Activity Pack'):(p.bundle?'seven separate interactive PDFs':'interactive PDF')));")
swap("assert.equal((await h(request(p,'download','&session_id='+sess+'&file=1',restored))).status,200);","""for(let i=1;i<=p.files.length;i++){
  const r=await h(request(p,'download','&session_id='+sess+'&file='+i,restored));
  assert.equal(r.status,200);assert.equal(H(Buffer.from(await r.arrayBuffer())),p.files[i-1].sha);
 }
 if(p.musicCompanion){
  const f=p.files.at(-1),save=storeFiles.get(f.key);storeFiles.delete(f.key);
  assert.equal((await start('yes')).status,503);assert.equal(writes.length,1);
  storeFiles.set(f.key,save);
  const savedSku=meta.sku;meta.sku='unmatched';assert.equal((await h(request(p,'download','&session_id='+sess+'&file=1',auth))).status,403);meta.sku=savedSku;
 }""")
o.write_text(s)
