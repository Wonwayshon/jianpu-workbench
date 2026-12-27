// Keep each set list, including its local originals, atomic and independent of library sync.
let db;
export async function plans(){
 const request=indexedDB.open('flute-concerts',2);
 db=await new Promise((resolve,reject)=>{
  request.onupgradeneeded=e=>{
   if(e.oldVersion<1)request.result.createObjectStore('plans',{keyPath:'id'});
   request.result.createObjectStore('files');
  };
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
 });
 const list=db.transaction('plans').objectStore('plans').getAll();
 return new Promise((resolve,reject)=>{
  list.onsuccess=()=>resolve(list.result.sort((a,b)=>b.updated-a.updated));
  list.onerror=()=>reject(list.error);
 });
}

// WebKit can reject IndexedDB Blobs. Keep immutable bytes separate so changing display
// options or switching between scores only writes the set list.
function filesOf(plan){
 return plan?.items.flatMap(item=>item.files.flatMap(f=>f.original?[f,f.original]:[f]))||[];
}
export async function fileBlob(file){
 if(file.blob)return file.blob;
 const read=db.transaction('files').objectStore('files').get(file.key);
 return new Promise((resolve,reject)=>{
  read.onsuccess=()=>read.result?resolve(new Blob([read.result],{type:file.type})):reject(Error('附件已不可用，请重新添加'));
  read.onerror=()=>reject(read.error);
 });
}
export async function savePlan(plan,remove=false){
 const next=structuredClone(plan),added=new Map(),keep=new Set();
 if(!remove)for(const file of filesOf(next)){
  if(file.blob){
   file.key=uid();file.type=file.blob.type;
   added.set(file.key,await file.blob.arrayBuffer());delete file.blob;
  }
  keep.add(file.key);
 }
 next.revision=(plan.revision||0)+1;next.updated=Date.now();
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(['plans','files'],'readwrite'),store=tx.objectStore('plans'),files=tx.objectStore('files');
  const read=store.get(plan.id);
  read.onsuccess=()=>{
   if(read.result?.revision!==plan.revision){
    tx.abort();reject(Error('计划已在其他窗口变更，请重新加载后再编辑。'));return;
   }
   for(const file of filesOf(read.result))if(file.key&&!keep.has(file.key))files.delete(file.key);
   for(const [key,data] of added)files.put(data,key);
   if(remove)store.delete(plan.id);else store.put(next);
  };
  tx.oncomplete=()=>resolve(next);
  tx.onabort=()=>reject(tx.error||Error('计划保存失败，请检查本机存储空间。'));
 });
}
export const uid=()=>ScoreLibrary.newFileId();
export const song=()=>({id:uid(),kind:'song',title:'',text:'',files:[],display:{},settings:{}});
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
// Modified by AI on 2026-12-27 19:03:40
