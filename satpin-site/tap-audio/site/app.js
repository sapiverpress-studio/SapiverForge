import {books,means} from './books.js';
import {createPlayer,soundCard} from './audio.js';
import audioBank from './audio-bank.js';
const $=id=>document.getElementById(id),book=books.find(b=>b.id===Number(document.body.dataset.book)),card=$('card'),notice=$('notice');
const prev=$('prev'),next=$('next'),count=$('counter'),modeButtons=[...document.querySelectorAll('[data-mode]')];
let i=0,mode='read',guess='',uncovered=false;
const audio=createPlayer(Audio,()=>{notice.textContent='Sound could not play. Tap again to retry.'});
const alphabet='satpin',n=book.words.length;
const button=(label,act,cls)=>{const a=document.createElement('button');a.type='button';a.textContent=label;if(cls)a.className=cls;a.addEventListener('click',act);return a};
const node=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt)e.textContent=txt;if(cls)e.className=cls;return e};
const position=(idx,div)=>((idx%div)*100/(div-1))+'% '+(div===4?Math.floor(idx/4)*100/3:0)+'%';
function scene(w,accessible=true){
 const e=node('span','', 'scene');e.style.backgroundImage='url(/art/book'+book.id+'.webp)';e.style.backgroundPosition=position(book.words.indexOf(w),4);
 if(accessible){e.setAttribute('role','img');e.setAttribute('aria-label','Illustration: '+means[w]);}else e.setAttribute('aria-hidden','true');return e;
}
function reset(){audio.stop();guess='';uncovered=false;notice.textContent='';render();}
function render(){
 const w=book.words[i]; card.replaceChildren();
 prev.disabled=i===0;next.disabled=i===n-1;count.textContent=(i+1)+' of '+n;
 for(const b of modeButtons)b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
 if(mode==='read'){
  card.append(node('p','Read the word before you look at the picture.'));
  const recording=soundCard(w,audioBank);
  if(recording){
    const play=src=>{notice.textContent='';audio.play(src);};
    const whole=button(w,()=>play(recording.src),'word audio-word');
    whole.setAttribute('aria-label','Hear the whole word '+w);
    const row=node('div','','letter-bank audio-letters');
    row.setAttribute('role','group');
    row.setAttribute('aria-label','Tap a letter to hear its sound');
    for(const [index,{letter,src}] of recording.letters.entries()){
      const key=button(letter,()=>play(src));
      key.setAttribute('aria-label','Hear the sound for '+letter+', letter '+(index+1));
      row.append(key);
    }
    card.append(whole,row,node('p','Tap a letter to hear its sound. Tap the word to hear it read.'));
  }else card.append(node('p',w,'word'));
  if(uncovered){card.append(scene(w),node('p',means[w]+'.'));}else card.append(button('Show the picture',()=>{uncovered=true;render();card.querySelector('.scene').focus?.();},'primary'));
 }else if(mode==='build'){
  card.append(node('p','Look at the picture. Tap the letters in order.'),scene(w),node('p',means[w]+'.'));
  const row=node('div','','letter-answer');row.setAttribute('aria-label','Your spelling: '+(guess||'empty'));for(let j=0;j<w.length;j++)row.append(node('span',guess[j]||''));
  const letters=node('div','','letter-bank');
  const pool=book.id===1?alphabet.slice(0,Math.max(3,...[...w].map(k=>alphabet.indexOf(k)+1))):alphabet;
  for(const k of pool)letters.append(button(k,()=>{
   if(guess.length>=w.length)return;
   guess+=k;render();
   const msg=guess===w?'You built '+w+'.':guess.length===w.length?'Not quite. Clear the letters and try again.':'';
   notice.textContent=msg;
   const target=[...card.querySelectorAll('.letter-bank button')].find(x=>x.textContent===k);target?.focus();
  }));
  card.append(row,letters,button('Clear letters',()=>{guess='';notice.textContent='';render();card.querySelector('.letter-bank button')?.focus()}));
 }else if(mode==='match'){
  card.append(node('p','Read the word. Then tap the matching picture.'),node('p',w,'word'));
  const row=node('div','','scenes');
  const options=[w,book.words[(i+5)%n],book.words[(i+9)%n]];
  for(const v of options.slice(i%3).concat(options.slice(0,i%3))){
    const btn=button('',()=>{notice.textContent=v===w?'That’s right! '+means[w]+'.':'Not that one. Read the word again and try another picture.'},'scene-choice');
    btn.setAttribute('aria-label',means[v]);btn.append(scene(v,false));row.append(btn);
  }
  card.append(row);
 }else{
  card.append(node('p','These handshapes show the letters, not the sounds. Copy them from left to right if you’d like.'),node('p',w,'word'));
  const row=node('div','','hand-row');
  for(const l of w){
   const e=node('span','','hand-label'),h=node('span','','hand');h.style.backgroundPosition=position(alphabet.indexOf(l),6);
   h.setAttribute('role','img');h.setAttribute('aria-label','BSL fingerspelling handshape for '+l);
   e.append(h,node('b',l));row.append(e);
  }
  card.append(row,node('p','Fingerspelling is just one part of British Sign Language.'));
 }
}
for(const b of modeButtons)b.addEventListener('click',()=>{mode=b.dataset.mode;reset()});
prev.addEventListener('click',()=>{if(i>0){i--;reset()}});
next.addEventListener('click',()=>{if(i<n-1){i++;reset()}});
async function printSheet(){
 const ctrl=$('print'),area=$('printsheet');ctrl.disabled=true;
 try{
  const atlas=new Image();atlas.src='/art/book'+book.id+'.webp';await atlas.decode();
  area.replaceChildren(node('p','HEN & BEA   /   SATPIN READERS'),node('h1',book.title),node('p','Read each word. Colour the picture, then write the word on the line.'));
  const start=i-i%4;
  for(let j=start;j<start+4;j++){
   const row=node('div','','sheetrow'),picture=new Image(),crop=document.createElement('canvas');crop.width=288;crop.height=288;
   crop.getContext('2d').drawImage(atlas,(j%4)*288,Math.floor(j/4)*288,288,288,0,0,288,288);
   picture.alt=means[book.words[j]];picture.src=crop.toDataURL();await picture.decode();
   row.append(picture,node('b',book.words[j]),node('i'));area.append(row);
  }
  window.print();
 }catch{notice.textContent='The practice sheet could not load. Try Print again.'}
 finally{ctrl.disabled=false}
}
$('print').addEventListener('click',printSheet);render();
$('print-colour').addEventListener('click',async()=>{
 const ctl=$('print-colour'),w=book.words[i],area=$('printsheet');ctl.disabled=true;
 try{
  const pic=new Image();pic.alt=means[w];pic.src='/art/colour/'+w+'.png';await pic.decode();
  const panel=node('div','','colour-print');
  panel.append(node('p','HEN & BEA  /  SATPIN READERS  /  '+book.title),node('h1',w),node('p','Read the word. Then colour the scene.'),pic);
  area.replaceChildren(panel);window.print();
 }catch{notice.textContent='The colouring sheet could not load. Try Print again.'}
 finally{ctl.disabled=false}
});
