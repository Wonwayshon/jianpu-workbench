// Store immutable attachment bytes separately from the frequently edited set list.
// Native clients keep PDF/image attachments in the OS vault directory; metadata stays in IndexedDB.
let db,fileMigration=null;
const nativeVault=()=>window.Platform?.storageMode==='native'?window.Platform.vault:null;
async function ensureNativeConcertFiles(){
 const v=nativeVault();
 if(!v)return;
 if(!fileMigration)fileMigration=(async()=>{
  if(await v.readText('meta/concert-files-v1.json')==='1')return;
  const conn=await open();
  const keys=await result(conn.transaction('files').objectStore('files').getAllKeys());
  for(const key of keys){
   const data=await result(conn.transaction('files').objectStore('files').get(key));
   if(data){
    await v.writeBlob('concerts/files/'+key,data instanceof Blob?data:new Blob([data]));
   }
   await new Promise((resolve,reject)=>{
    const tx=conn.transaction('files','readwrite');tx.objectStore('files').delete(key);
    tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
   });
  }
  await v.writeText('meta/concert-files-v1.json','1');
 })().catch(err=>{fileMigration=null;throw err});
 return fileMigration;
}
async function open(){
 if(db)return db;
 db=new Promise((resolve,reject)=>{
  const request=indexedDB.open('flute-concerts',3);
  request.onupgradeneeded=e=>{
   if(e.oldVersion<1)request.result.createObjectStore('plans',{keyPath:'id'});
   if(e.oldVersion<2)request.result.createObjectStore('files');
   request.result.createObjectStore('dav');
  };
  request.onsuccess=()=>{
   const connection=request.result;
   connection.onversionchange=()=>{connection.close();db=null};
   resolve(connection);
  };
  request.onerror=()=>reject(request.error);
  request.onblocked=()=>reject(Error('请关闭其他窗口中的旧版演出计划后重试。'));
 }).catch(error=>{db=null;throw error});
 return db;
}
function result(request){
 return new Promise((resolve,reject)=>{
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
 });
}
export async function plans(){
 const list=await result((await open()).transaction('plans').objectStore('plans').getAll());
 return list.sort((a,b)=>b.updated-a.updated);
}
// Staged files are invisible to the set list until the final transaction.
// Mark them so an interrupted app can reclaim abandoned downloads later.
function stageFiles(update){
 return open().then(connection=>new Promise((resolve,reject)=>{
  const tx=connection.transaction(['files','dav'],'readwrite');
  update(tx.objectStore('files'),tx.objectStore('dav'));
  tx.oncomplete=resolve;
  tx.onabort=()=>reject(tx.error||Error('演出附件暂存失败，请检查可用空间。'));
 }));
}
export async function stageFile(bytes,staged){
 const key=uid(),mark=['download',Date.now(),key];
 const v=nativeVault();
 if(v){
  await ensureNativeConcertFiles();
  await v.writeBlob('concerts/files/'+key,bytes instanceof Blob?bytes:new Blob([bytes]));
  await stageFiles((_files,dav)=>{dav.add(key,mark)});
 }else{
  await stageFiles((files,dav)=>{files.add(bytes,key);dav.add(key,mark)});
 }
 staged.push(mark);
 return key;
}
export async function discardFiles(staged){
 const v=nativeVault();
 await stageFiles((files,dav)=>{
  for(const mark of staged){if(!v)files.delete(mark[2]);dav.delete(mark)}
 });
 if(v)await Promise.all(staged.map(mark=>v.remove('concerts/files/'+mark[2]).catch(()=>{})));
}
export async function syncSnapshot(scope){
 const v=nativeVault(),staleKeys=[];
 await stageFiles((files,dav)=>{
  const stale=dav.openCursor(IDBKeyRange.bound(['download'],['download',Date.now()-86400000]));
  stale.onsuccess=()=>{
   const cursor=stale.result;
   if(cursor){if(v)staleKeys.push(cursor.value);else files.delete(cursor.value);cursor.delete();cursor.continue()}
  };
 });
 if(v&&staleKeys.length)await Promise.all(staleKeys.map(k=>v.remove('concerts/files/'+k).catch(()=>{})));
 const tx=(await open()).transaction(['plans','dav']);
 const [local,base]=await Promise.all([result(tx.objectStore('plans').getAll()),result(tx.objectStore('dav').get(scope))]);
 return {local,base:base||{versions:{},hashes:{}}};
}

// Commit the downloaded plans, their originals and the sync baseline together.
// A revision change while the network was busy must never replace a newer local edit.
export async function applySync(scope,snapshot,base,changes,staged){
 const v=nativeVault(),toDelete=[];
 if(v)await ensureNativeConcertFiles();
 const connection=await open();
 await new Promise((resolve,reject)=>{
  const tx=connection.transaction(['plans','files','dav'],'readwrite');
  const store=tx.objectStore('plans'),files=tx.objectStore('files'),dav=tx.objectStore('dav');
  const previous=dav.get(scope),read=store.getAll();
  read.onsuccess=()=>{
   if(previous.result?.stamp!==snapshot.base.stamp||read.result.length!==snapshot.local.length||
    read.result.some((plan,i)=>plan.id!==snapshot.local[i].id||plan.revision!==snapshot.local[i].revision)){
    tx.abort();reject(Error('演出计划在同步期间已变更，请重新同步。'));return;
   }
   const keep=new Set(changes.flatMap(c=>filesOf(c.next).map(f=>f.key)));
   for(const {old,next} of changes){
    for(const f of filesOf(old))if(!keep.has(f.key)){if(v)toDelete.push(f.key);else files.delete(f.key)}
    if(next)store.put({...next,revision:(old?.revision||0)+1});
    else store.delete(old.id);
   }
   for(const mark of staged)dav.delete(mark);
   dav.put({...base,stamp:uid()},scope);
  };
  tx.oncomplete=resolve;
  tx.onabort=()=>reject(tx.error||Error('演出计划同步写入失败，请检查存储空间。'));
 });
 if(v&&toDelete.length)await Promise.all(toDelete.map(k=>v.remove('concerts/files/'+k).catch(()=>{})));
 if(changes.length)window.dispatchEvent(new Event('concert-sync'));
}

// WebKit can reject IndexedDB Blobs. Keep immutable bytes separate so changing display
// options or switching between scores only writes the set list.
export function filesOf(plan){
 return plan?.items.flatMap(item=>item.files.flatMap(f=>f.original?[f,f.original]:[f]))||[];
}
export async function fileBlob(file){
 if(file.blob)return file.blob;
 const v=nativeVault();
 if(v){
  await ensureNativeConcertFiles();
  const blob=await v.readBlob('concerts/files/'+file.key,file.type);
  if(blob)return blob;
 }
 const read=(await open()).transaction('files').objectStore('files').get(file.key);
 return new Promise((resolve,reject)=>{
  read.onsuccess=()=>read.result?resolve(new Blob([read.result],{type:file.type})):reject(Error('附件已不可用，请重新添加'));
  read.onerror=()=>reject(read.error);
 });
}
export async function savePlan(plan,remove=false){
 const v=nativeVault();
 if(v)await ensureNativeConcertFiles();
 const next=structuredClone(plan),added=new Map(),keep=new Set(),writtenKeys=[],removedKeys=[];
 try{
  if(!remove)for(const file of filesOf(next)){
   if(file.blob){
    file.key=uid();file.type=file.blob.type;
    if(v){
     await v.writeBlob('concerts/files/'+file.key,file.blob);
     writtenKeys.push(file.key);
    }else{
     added.set(file.key,await file.blob.arrayBuffer());
    }
    delete file.blob;
   }
   keep.add(file.key);
  }
  const connection=await open();
  next.version=uid();next.revision=(plan.revision||0)+1;next.updated=Date.now();
  await new Promise((resolve,reject)=>{
   const tx=connection.transaction(['plans','files'],'readwrite'),store=tx.objectStore('plans'),files=tx.objectStore('files');
   const read=store.get(plan.id);
   read.onsuccess=()=>{
    if(read.result?.revision!==plan.revision){
     tx.abort();reject(Error('计划已在其他窗口变更，请重新加载后再编辑。'));return;
    }
    for(const file of filesOf(read.result))if(file.key&&!keep.has(file.key)){if(v)removedKeys.push(file.key);else files.delete(file.key)}
    for(const [key,data] of added)files.put(data,key);
    if(remove)store.delete(plan.id);else store.put(next);
   };
   tx.oncomplete=resolve;
   tx.onabort=()=>reject(tx.error||Error('计划保存失败，请检查本机存储空间。'));
  });
 }catch(err){
  if(v&&writtenKeys.length)await Promise.all(writtenKeys.map(k=>v.remove('concerts/files/'+k).catch(()=>{})));
  throw err;
 }
 if(v&&removedKeys.length)await Promise.all(removedKeys.map(k=>v.remove('concerts/files/'+k).catch(()=>{})));
 return next;
}
export const uid=()=>ScoreLibrary.newFileId();
export const song=()=>({id:uid(),kind:'song',title:'',text:'',files:[],display:window.scoreDisplayDefaults(),settings:{}});

// Per-instrument view profiles share the plan's setlist/score text while storing
// independent per-song display, PDF print preset, and active-source overrides.
const VIEW_KEY='flute.concert.view.v1';
function viewPrefs(){try{return JSON.parse(localStorage.getItem(VIEW_KEY)||'{}')||{}}catch{return {}}}
export function savedViewId(planId){return planId?String(viewPrefs()[planId]||''):''}
export function saveViewId(planId,viewId){
 if(!planId)return;
 try{
  const prefs=viewPrefs();
  if(viewId)prefs[planId]=viewId;else delete prefs[planId];
  localStorage.setItem(VIEW_KEY,JSON.stringify(prefs));
 }catch{}
}
export function viewOf(plan,viewId){
 if(!viewId||!Array.isArray(plan?.views))return null;
 return plan.views.find(v=>v.id===viewId)||null;
}
export function resolveItem(plan,item,viewId){
 if(!item||item.kind!=='song')return item;
 const view=viewOf(plan,viewId);
 const ov=view?.overrides?.[item.id];
 if(!ov)return item;
 return {
  ...item,
  display:ov.display?{...item.display,...structuredClone(ov.display)}:{...item.display},
  print:ov.print!==undefined?structuredClone(ov.print):item.print,
  active:ov.active!==undefined?ov.active:item.active
 };
}
// Keep whole-program visibility separate from hidden instrument parts.
export function hiddenItems(plan,viewId){
 return new Set((viewOf(plan,viewId)||plan).hiddenItems||[]);
}
export function visibleItems(plan,viewId){
 const hidden=hiddenItems(plan,viewId);
 return plan.items.filter(i=>!hidden.has(i.id));
}
export function toggleVisibility(plan,viewId,itemId){
 const ids=hiddenItems(plan,viewId);
 if(ids.has(itemId))ids.delete(itemId);else ids.add(itemId);
 if(!viewId)return {...plan,hiddenItems:[...ids]};
 return {...plan,views:plan.views.map(v=>v.id===viewId?{...v,hiddenItems:[...ids]}:v)};
}
export function pruneViewOverrides(plan){
 const ids=new Set(plan.items.map(i=>i.id));
 const prune=v=>v.hiddenItems?{...v,hiddenItems:v.hiddenItems.filter(id=>ids.has(id))}:v;
 if(!plan.views?.length)return prune(plan);
 return {
  ...prune(plan),
  views:plan.views.map(v=>{
   const next={};
   for(const [k,val] of Object.entries(v.overrides||{}))if(ids.has(k))next[k]=val;
   return {...prune(v),overrides:next};
  })
 };
}
export function applyItemUpdate(plan,changed,viewId){
 const has=plan.items.some(i=>i.id===changed.id);
 const view=changed.kind==='song'?viewOf(plan,viewId):null;
 const items=has?plan.items.map(i=>{
  if(i.id!==changed.id)return i;
  if(!view)return changed;
  // Shared song fields update globally; display/print/active stay scoped to the active view.
  return {...changed,display:i.display,print:i.print,active:i.active};
 }):plan.items.concat(changed);
 if(!view)return {...plan,items};
 const ov={display:structuredClone(changed.display)};
 if(changed.print!==undefined)ov.print=structuredClone(changed.print);
 if(changed.active!==undefined)ov.active=changed.active;
 const views=plan.views.map(v=>v.id===view.id?{...v,overrides:{...(v.overrides||{}),[changed.id]:ov}}:v);
 return {...plan,items,views};
}
// Apply a batch in a single plan transaction. Never copy a preview song's
// voice IDs, notation, tuning, highlights or source selection to another song.
export function applyPrintFormat(plan,viewId,ids,preset,{syncStage=false,allViews=false}={}){
 const {layout,marks}=preset;
 const {numbers,rests,beats,tuning,fingers,continuous,repeats,highlight}=marks;
 const symbols={numbers,rests,beats,tuning,fingers,repeats};
 function format(item){
  const staff=item.print?.marks.staff??!!item.display.staff;
  const print={...item.print,layout,marks:{...item.print?.marks,...symbols,continuous,highlight,staff}};
  if(!syncStage)return {print};
  const display={...item.display,...symbols,edition:layout.edition,names:layout.names,
   rules:layout.ruleStyle!=='none',concertLayout:layout};
  return {print,display};
 }
 const selected=item=>item.kind==='song'&&ids.has(item.id)&&!!item.text.trim();
 const baseHidden=hiddenItems(plan,'');
 const changeBase=item=>(allViews||!viewId)&&selected(item)&&!baseHidden.has(item.id);
 const items=plan.items.map(item=>changeBase(item)?{...item,...format(item)}:item);
 const views=plan.views?.map(view=>{
  const hidden=hiddenItems(plan,view.id),overrides={...view.overrides};
  for(const item of plan.items){
   if(!selected(item))continue;
   const own=overrides[item.id]||{};
   if((allViews||view.id===viewId)&&!hidden.has(item.id)){
    overrides[item.id]={...own,...format(resolveItem(plan,item,view.id))};
   }else if(changeBase(item)){
    // An inherited default must not change the other views incidentally.
    const old=resolveItem(plan,item,view.id);
    const preserved={...own,print:old.print??null};
    if(syncStage)preserved.display={
     edition:'classic',names:true,rules:true,numbers:false,rests:false,beats:false,
     tuning:false,fingers:false,repeats:false,concertLayout:null,...old.display
    };
    overrides[item.id]=preserved;
   }
  }
  return {...view,overrides};
 });
 return {...plan,items,views};
}

export function attachment(file){
 const pdf=file.type==='application/pdf'||/\.pdf$/i.test(file.name);
 if(!pdf&&!/\.(png|webp|jpe?g)$/i.test(file.name)&&!/^image\/(png|jpeg|webp)$/.test(file.type))throw Error('请选择 PDF、JPG、PNG 或 WebP 文件');
 return {id:uid(),name:file.name,pdf,blob:file};
}
export async function fromArchive(record){
 const text=ArchiveWorkspace.bind(record).text;
 const item={...song(),sourceId:record.id,title:record.title,text,settings:record.settings||{},base:text};
 if(record.fileId){
  const file=await ScoreLibrary.getFile(record.fileId);
  if(file?.blob&&(/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(file.type)||/\.(pdf|png|webp|jpe?g)$/i.test(file.name))){
   item.files.push(attachment(new File([file.blob],file.name,{type:file.type})));
  }
 }
 if(!text.trim()&&!item.files.length)throw Error(record.title+' 没有可用的谱文或原谱');
 return item;
}

export async function writeArchive(item,record,title){
 const now=new Date().toISOString();
 if(!item.text.trim())throw Error('请先填写要存入谱库的谱文。');
 let result;
 if(record){
  const binding=ArchiveWorkspace.bind(record);
  if(!binding.rows.length)throw Error('原存档没有可覆盖的谱文，请另存。');
  result=ArchiveWorkspace.merge(record,binding,item.text,item.settings,'',now);
 }else{
  result={title,createdAt:now,updatedAt:now,sourceName:'演出计划',settings:item.settings,
   results:[{page:1,text:item.text,method:'排练副本'}]};
 }
 const saved=PdfWorkbenchCore.checkedRecord(result,!record);
 await ScoreLibrary.putRecord(saved,'演出排练写回前',record?.updatedAt);
 await PdfWorkbenchCore.refreshArchives();
 return {...item,sourceId:saved.id,base:ArchiveWorkspace.bind(saved).text};
}

export async function mergeText(item,remote){
 const {diff3Merge}=await import('./vendor/concert/merge.mjs');
 const lines=s=>s.replace(/\r\n?/g,'\n').split('\n');
 return diff3Merge(lines(item.text),lines(item.base),lines(remote));
}

function fold(line){
 const encoder=new TextEncoder();
 let result='',length=0;
 for(const char of line){
  const bytes=encoder.encode(char).length;
  if(length+bytes>75){result+='\r\n ';length=1}
  result+=char;length+=bytes;
 }
 return result;
}
export const filename=title=>title.replace(/[\\/:*?"<>|\u0000-\u001F]/g,'_').slice(0,100);
export async function calendar(plan){
 const start=Date.parse(plan.start),end=plan.end?Date.parse(plan.end):start+3600000;
 const event={title:plan.title,place:plan.place,notes:plan.notes,start,end};
 if(Platform.addCalendarEvent){
  try{await Platform.addCalendarEvent(event);return}catch{/* A device without a calendar app can still export iCalendar. */}
 }
 const date=t=>new Date(t).toISOString().replace(/[-:]/g,'').replace(/\.\d+Z/,'Z');
 const escape=value=>value.replace(/[\\;,]/g,'\\$&').replace(/\r\n?|\n/g,'\\n');
 const text=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//FluteKeyLab//Concert//ZH','BEGIN:VEVENT',
  'UID:'+plan.id+'@flutekeylab','DTSTAMP:'+date(Date.now()),'DTSTART:'+date(start),'DTEND:'+date(end),
  'SUMMARY:'+escape(plan.title),'LOCATION:'+escape(plan.place),'DESCRIPTION:'+escape(plan.notes),
  'END:VEVENT','END:VCALENDAR',''].map(fold).join('\r\n');
 const saved=await Platform.saveBlob(new Blob([text],{type:'text/calendar;charset=utf-8'}),filename(plan.title)+'.ics','text/calendar');
 if(saved!==false)await AppDialogs.notice('用系统日历打开保存的 .ics 文件，确认添加日程。','添加到日历');
}
// Modified by AI on 2027-01-01 11:55:21
