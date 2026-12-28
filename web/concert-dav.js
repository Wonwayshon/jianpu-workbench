import {syncSnapshot,applySync,stageFile,discardFiles,filesOf,fileBlob,uid} from './concert-data.js';

const idPattern=/^file-[\w-]{1,100}$/,hashPattern=/^[0-9a-f]{64}$/;
const validId=value=>typeof value==='string'&&idPattern.test(value);
const validHash=value=>typeof value==='string'&&hashPattern.test(value);
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const limit=80*1024*1024;
function check(ok){
 if(!ok)throw Error('演出计划或附件数据无效，请检查网盘上的 concerts 目录。');
}
function readIndex(text){
 const data=JSON.parse(text);
 check(data?.format==='flute-concerts'&&data.version===1&&object(data.plans)&&Object.keys(data.plans).length<=10000);
 for(const [id,r] of Object.entries(data.plans)){
  check(validId(id)&&(r===null||validId(r?.version)&&Array.isArray(r.files)&&r.files.every(validHash)));
 }
 return data.plans;
}
function checkPrint(print){
 const {layout,marks,ids:parts}=print;
 check(object(layout)&&object(marks)&&Object.values(marks).every(v=>typeof v==='boolean')&&
  (!parts||Array.isArray(parts)&&parts.every(id=>typeof id==='string'))&&
  Object.hasOwn(Jianpu.editions,layout.edition)&&['line','bracket','none'].includes(layout.ruleStyle)&&
  typeof layout.names==='boolean'&&Number.isFinite(layout.gap)&&layout.gap>=0&&layout.gap<=40);
 for(const field of ['size','title','meta','number']){
  const size=layout[field],weight=layout.weights?.[field],ratio=layout.ratios?.[field];
  check(Number.isFinite(size)&&size>0&&size<=100&&Number.isFinite(weight)&&weight>=50&&weight<=320&&
   (ratio==null||Number.isFinite(ratio)&&ratio>0&&ratio<=2)&&typeof layout.families?.[field]==='string');
 }
}
function checkPlan(plan,id,entry){
 check(plan?.id===id&&plan.version===entry.version&&Number.isSafeInteger(plan.updated)&&
  ['title','start','end','place','notes'].every(k=>typeof plan[k]==='string')&&Array.isArray(plan.items));
 check(plan.tags===undefined||(Array.isArray(plan.tags)&&plan.tags.every(t=>typeof t==='string'&&t.trim()&&t.length<=32)));
 const ids=new Set();
 for(const item of plan.items){
  check(validId(item?.id)&&!ids.has(item.id)&&['song','cue'].includes(item.kind)&&typeof item.title==='string'&&
   typeof item.text==='string'&&Array.isArray(item.files)&&object(item.display)&&object(item.settings)&&
   (item.display.hidden===undefined||Array.isArray(item.display.hidden))&&
   (item.base===undefined||typeof item.base==='string')&&
   (item.sourceId===undefined||typeof item.sourceId==='string'&&/^[\w-]{1,100}$/.test(item.sourceId)));
  if(item.print)checkPrint(item.print);
  ids.add(item.id);
  for(const f of item.files){
   check(validId(f?.id)&&!ids.has(f.id)&&(!f.original||object(f.original)&&!f.original.original));
   ids.add(f.id);
  }
 }
 if(plan.views!==undefined){
  check(Array.isArray(plan.views)&&plan.views.length<=32);
  const viewIds=new Set();
  for(const v of plan.views){
   check(object(v)&&validId(v.id)&&!viewIds.has(v.id)&&typeof v.name==='string'&&v.name.trim()&&v.name.length<=32&&object(v.overrides));
   viewIds.add(v.id);
   for(const [itemId,ov] of Object.entries(v.overrides)){
    check(validId(itemId)&&object(ov));
    if(ov.display!==undefined)check(object(ov.display)&&(ov.display.hidden===undefined||Array.isArray(ov.display.hidden)));
    if(ov.print!==undefined)checkPrint(ov.print);
    if(ov.active!==undefined)check(typeof ov.active==='string');
   }
  }
 }
 const hashes=new Set(entry.files);
 for(const f of filesOf(plan)){
  check(validId(f.id)&&typeof f.name==='string'&&typeof f.pdf==='boolean'&&typeof f.type==='string'&&
   !('blob' in f)&&!('key' in f)&&hashes.has(f.hash));
 }
}
async function digest(data){
 const hash=await crypto.subtle.digest('SHA-256',data);
 return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
const recordPath=(id,r)=>id+'-'+r.version+'.json';
const filePath=(id,hash)=>id+'-'+hash+'.bin';
const json={'Content-Type':'application/json; charset=utf-8'};
async function put(request,path,body,headers=json){
 if(body.text&&new Blob([body.text]).size>25*1024*1024)throw Error('演出计划文字超过 25 MB，请拆分后同步。');
 const res=await request('PUT',path,body,headers);
 if(res.status===412)throw Error('其他设备已修改演出计划，请重新同步。');
 if(res.status<200||res.status>=300)throw Error('上传演出计划失败，HTTP '+res.status);
}
async function get(request,path){
 const res=await request('GET',path);
 if(res.status!==200)throw Error('下载演出计划失败，HTTP '+res.status);
 return res;
}

export async function syncConcerts(scope,request,progress){
 const staged=[];
 try{return await transfer(scope,request,progress,staged)}
 finally{if(staged.length)await discardFiles(staged).catch(()=>{})}
}
async function transfer(scope,request,progress,staged){
 progress('读取演出计划');
 const snapshot=await syncSnapshot(scope),{versions,hashes}=snapshot.base;
 const local=new Map(snapshot.local.map(p=>[p.id,p]));
 const response=await request('GET','manifest.json');
 if(![200,404].includes(response.status))throw Error('读取演出计划清单失败，HTTP '+response.status);
 const text=response.status===200?await response.text():'';
 const remote=response.status===200?readIndex(text):{},index={...remote};
 const changes=[],next={versions:{},hashes:{}};
 const count={up:0,down:0,removed:0,conflicts:0};
 const version=p=>p.version||p.id; // Existing plans predate revision tokens.
 const remember=plan=>{
  next.versions[plan.id]=version(plan);
  for(const f of filesOf(plan))if(hashes[f.key])next.hashes[f.key]=hashes[f.key];
 };
 async function upload(plan,prior){
  const data=structuredClone(plan),known=new Set(prior?.files),files=new Set();
  data.version=version(plan);delete data.revision;
  for(const file of filesOf(data)){
   const key=file.key;
   let blob,hash=hashes[key];
   if(!hash||!known.has(hash)){
    blob=await fileBlob(file);
    if(blob.size>limit)throw Error('演出计划单个附件不能超过 80 MB。');
    hash??=await digest(await blob.arrayBuffer());
   }
   if(!known.has(hash)){
    progress('上传演出附件 · '+file.name);
    await put(request,filePath(plan.id,hash),{blob},{'Content-Type':'application/octet-stream'});
    known.add(hash);
   }
   next.hashes[key]=hash;files.add(hash);
   file.hash=hash;delete file.key;
  }
  const entry={version:data.version,files:[...files]};
  checkPlan(data,plan.id,entry);
  await put(request,recordPath(plan.id,entry),{text:JSON.stringify(data)});
  index[plan.id]=entry;remember(plan);count.up++;
 }
 async function download(id,entry,old,reuse){
  const res=await get(request,recordPath(id,entry)),plan=JSON.parse(await res.text());
  checkPlan(plan,id,entry);
  // Never trust remote IndexedDB keys. Reuse bytes only from the same local plan.
  const available=new Map();
  if(reuse)for(const f of filesOf(old)){
   const hash=hashes[f.key];
   if(!available.has(hash))available.set(hash,[]);
   available.get(hash).push(f.key);
  }
  for(const file of filesOf(plan)){
   const hash=file.hash;
   let key=available.get(hash)?.pop();
   if(!key){
    progress('下载演出附件 · '+file.name);
    const blob=await (await get(request,filePath(id,hash))).blob();
    if(blob.size>limit)throw Error('演出计划单个附件不能超过 80 MB。');
    const data=await blob.arrayBuffer();
    if(await digest(data)!==hash)throw Error('演出附件校验失败，请重新同步。');
    key=await stageFile(data,staged);
   }
   next.hashes[key]=hash;file.key=key;delete file.hash;
  }
  changes.push({old,next:plan});remember(plan);count.down++;
 }
 const ids=new Set([...local.keys(),...Object.keys(remote)]);
 let n=0;
 for(const id of ids){
  progress('同步演出计划 '+(++n)+'/'+ids.size);
  const plan=local.get(id),entry=remote[id],base=versions[id];
  if(!plan){
   if(!entry)continue;
   if(base===entry.version){index[id]=null;count.removed++;continue}
   if(base)count.conflicts++;
   await download(id,entry,null,false);continue;
  }
  const token=version(plan);
  if(entry?.version===token){remember(plan);continue}
  if(entry===undefined||entry&&entry.version===base){
   await upload(plan,entry);continue;
  }
  if(entry===null){
   if(base===token){changes.push({old:plan,next:null});count.removed++}
   else{await upload(plan,null);count.conflicts++}
   continue;
  }
  // Concurrent edits: keep the local rehearsal under a new ID and fetch the
  // other device's edition under the original ID. Neither overwrites the other.
  const conflict=base!==token;
  if(conflict){
   const copy={...plan,id:uid(),version:uid(),title:plan.title+' · 冲突副本'};
   changes.push({old:null,next:copy});
   await upload(copy,null);count.conflicts++;
  }
  await download(id,entry,plan,!conflict);
 }
 const changed=Object.keys(index).filter(id=>index[id]!==remote[id]);
 if(changed.length){
  progress('更新演出计划清单');
  check(Object.keys(index).length<=10000);
  const headers={...json};
  if(response.status===404)headers['If-None-Match']='*';
  else if(response.headers?.etag)headers['If-Match']=response.headers.etag;
  else if(await (await get(request,'manifest.json')).text()!==text)throw Error('演出计划清单已变化，请重新同步。');
  await put(request,'manifest.json',{text:JSON.stringify({format:'flute-concerts',version:1,plans:index})},headers);
 }
 if(changes.length||changed.length||JSON.stringify(versions)!==JSON.stringify(next.versions)){
  await applySync(scope,snapshot,next,changes,staged);
  staged.length=0;
 }
 // Retire only superseded objects after both sides have committed.
 for(const id of changed){
  const old=remote[id];
  if(!old)continue;
  const keep=new Set(index[id]?.files);
  const paths=[recordPath(id,old),...old.files.filter(hash=>!keep.has(hash)).map(hash=>filePath(id,hash))];
  for(const path of paths)await request('DELETE',path).catch(()=>{});
 }
 return count;
}
// Modified by AI on 2026-12-28 11:22:34
