import {createHash} from 'node:crypto';
const sha=b=>createHash('sha256').update(b).digest('hex');
const areas=new Set(['math','spell','maze','music','bsl','hand','color']);
const fields=['area','page','variant','stage','title','words','jumbled','options','questions','maze','grid','locations','music','musicAge'];
export function bookData(raw,receipt){
 if(!raw||Buffer.byteLength(raw)>2_000_000||sha(raw)!==receipt.manifestHash)throw Error('Book manifest hash mismatch');
 const p=JSON.parse(Buffer.from(raw).toString('utf8'));
 if(!p||typeof p.title!=='string'||p.title.length>100||!p.title.trim()||!/^\d{1,2}[-–]\d{1,2}$/.test(p.age)||!Array.isArray(p.pages)||p.pages.length!==35||JSON.stringify(p.endMatter)!=='[36,37,38,39,40]')throw Error('Invalid book schema');
 const activities=p.pages.map((page,i)=>{
   if(page.page!==i+1||!areas.has(page.area)||typeof page.title!=='string'||page.title.length>100||typeof page.variant!=='string')throw Error('Invalid activity');
   const out=Object.fromEntries(fields.filter(k=>Object.hasOwn(page,k)).map(k=>[k,page[k]]));
   if(page.area==='math'&&(!Array.isArray(page.questions)||!page.questions.length||page.questions.some(q=>!Number.isFinite(q.answer))))throw Error('Invalid maths activity');
   if(page.area==='maze'){
     const m=page.maze;
     if(!m||!Number.isInteger(m.rows)||!Number.isInteger(m.cols)||m.rows<2||m.cols<2||m.rows*m.cols>400||!Array.isArray(m.walls)||m.walls.length!==m.rows*m.cols||m.walls.some(w=>!Array.isArray(w)||w.length!==4||w.some(v=>v!==0&&v!==1)))throw Error('Invalid maze');
     if(!Array.isArray(m.route)||m.route[0]!==0||m.route.at(-1)!==m.walls.length-1)throw Error('Invalid maze route');
     const ds=[[-1,0],[0,1],[1,0],[0,-1]];
     for(let j=1;j<m.route.length;j++){const a=m.route[j-1],b=m.route[j];if(!Number.isInteger(b)||b<0||b>=m.walls.length)throw Error('Invalid maze route');const d=ds.findIndex(([dy,dx])=>Math.floor(a/m.cols)+dy===Math.floor(b/m.cols)&&a%m.cols+dx===b%m.cols);if(d<0||m.walls[a][d]||m.walls[b][(d+2)%4])throw Error('Blocked maze route');}
   }
   if(page.variant==='search'){
     const g=page.grid;
     if(!Array.isArray(g)||!g.length||g.length>30||!Array.isArray(g[0])||!g[0].length||g[0].length>30||g.some(r=>!Array.isArray(r)||r.length!==g[0].length||r.some(c=>typeof c!=='string'||c.length!==1))||!Array.isArray(page.words)||!Array.isArray(page.locations)||page.locations.length!==page.words.length)throw Error('Invalid word search');
     for(const w of page.locations){if(!page.words.includes(w.word)||!Number.isInteger(w.row)||!Number.isInteger(w.col)||g[w.row]?.slice(w.col,w.col+w.word.length).join('')!==w.word)throw Error('Invalid word placement');}
   }
   return {...out,art:'../pages/'+String(i+1).padStart(2,'0')+'.jpg'};
 });
 return {schemaVersion:1,bookId:receipt.bookId,title:p.title,age:p.age,cover:'../pages/00.jpg',activities,endMatter:p.endMatter};
}
export function verifyHousePlan(raw,receipt){
 const expected='hb-'+sha('sapiver-book-v1\n'+receipt.manifestHash+'\n'+receipt.interiorHash).slice(0,32);
 if(receipt.bookId!==expected)throw Error('Invalid edition identity');
 return bookData(raw,receipt);
}
