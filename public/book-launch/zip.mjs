// Narrow ZIP reader: no extraction to disk, no script execution, no network.
const MAX=100_000_000, ENTRY=50_000_000,TOTAL=200_000_000;
const decode=new TextDecoder('utf-8',{fatal:true});
const fail=()=>{throw Error('Invalid, unsupported or oversized complete book ZIP');};
export function zipDirectory(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<22||bytes.length>MAX)fail();
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let end=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(v.getUint32(i,true)===0x06054b50&&i+22+v.getUint16(i+20,true)===bytes.length){end=i;break;}
 if(end<0||v.getUint16(end+4,true)||v.getUint16(end+6,true))fail();
 const count=v.getUint16(end+10,true),size=v.getUint32(end+12,true),offset=v.getUint32(end+16,true);
 if(!count||count>100||v.getUint16(end+8,true)!==count||offset+size!==end)fail();
 let p=offset,total=0;const files=new Map(),names=new Set(),ranges=[];
 for(let i=0;i<count;i++){
  if(p+46>end||v.getUint32(p,true)!==0x02014b50)fail();
  const flags=v.getUint16(p+8,true),method=v.getUint16(p+10,true),compressed=v.getUint32(p+20,true),raw=v.getUint32(p+24,true),nl=v.getUint16(p+28,true),xl=v.getUint16(p+30,true),cl=v.getUint16(p+32,true),disk=v.getUint16(p+34,true),local=v.getUint32(p+42,true),kind=(v.getUint32(p+38,true)>>>16)&0xf000;
  if(p+46+nl+xl+cl>end||local+30>offset||disk||flags&1||![0,8].includes(method)||raw>ENTRY||raw/Math.max(1,compressed)>100||(total+=raw)>TOTAL||![0,0x4000,0x8000].includes(kind))fail();
  const name=decode.decode(bytes.subarray(p+46,p+46+nl)),key=name.toLowerCase();
  if(!name||name.length>200||name.startsWith('/')||/[\\\x00-\x1f]/.test(name)||name.replace(/\/$/,'').split('/').some(s=>!s||s==='.'||s==='..')||names.has(key))fail();
  names.add(key);
  if(v.getUint32(local,true)!==0x04034b50||v.getUint16(local+6,true)!==flags||v.getUint16(local+8,true)!==method)fail();
  const ln=v.getUint16(local+26,true),lx=v.getUint16(local+28,true),start=local+30+ln+lx,finish=start+compressed;
  if(finish>offset||decode.decode(bytes.subarray(local+30,local+30+ln))!==name||ranges.some(([a,b])=>local<b&&finish>a))fail();
  ranges.push([local,finish]);
  if(!name.endsWith('/'))files.set(name,{start,finish,raw,method});
  p+=46+nl+xl+cl;
 }
 if(p!==end)fail();
 return files;
}
export async function zipEntry(bytes,files,name){
 const f=files.get(name);if(!f)throw Error('Complete ZIP is missing '+name);
 const compressed=bytes.subarray(f.start,f.finish);
 if(f.method===0){if(compressed.length!==f.raw)fail();return compressed;}
 const reader=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
 let size=0;const chunks=[];
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>f.raw||size>ENTRY)fail();chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
 if(size!==f.raw)fail();
 const out=new Uint8Array(size);let i=0;for(const chunk of chunks){out.set(chunk,i);i+=chunk.length;}return out;
}
export const hex=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
export async function inspectCompleteBook(bytes){
 const dir=zipDirectory(bytes),manifest=await zipEntry(bytes,dir,'BOOK_PLAN.json'),interior=await zipEntry(bytes,dir,'KDP/KDP_40_Page_Interior_A4.pdf');
 if(manifest.length>2_000_000||decode.decode(interior.subarray(0,5))!=='%PDF-')fail();
 const plan=JSON.parse(decode.decode(manifest)),areas=new Set(['math','spell','maze','music','bsl','hand','color']);
 if(typeof plan.title!=='string'||!plan.title.trim()||plan.title.length>100||!/^\d{1,2}[-–]\d{1,2}$/.test(plan.age)||!Array.isArray(plan.pages)||plan.pages.length!==35||plan.pages.some((p,i)=>p.page!==i+1||!areas.has(p.area))||JSON.stringify(plan.endMatter)!=='[36,37,38,39,40]')fail();
 const manifestHash=await hex(manifest),interiorHash=await hex(interior),bookId='hb-'+(await hex(new TextEncoder().encode('sapiver-book-v1\n'+manifestHash+'\n'+interiorHash))).slice(0,32);
 return {plan,manifestHash,interiorHash,bookId,dir};
}
