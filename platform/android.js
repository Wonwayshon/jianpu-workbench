'use strict';
(() => {
const registry=window.FlutePlatformAdapters||(window.FlutePlatformAdapters={});
const capacitor=window.Capacitor?.getPlatform?.()==='android',plugin=capacitor?window.Capacitor.Plugins.FluteNative:null;
const metadata=new Map(),TOKEN='__FLUTE_STORED_CREDENTIAL__',call=(action,...args)=>plugin.invoke({action,args}).then(r=>r.value);
const capNative=plugin?Object.fromEntries(['httpRequest','httpFetch','uploadChunk','releaseTransfer','takeIncomingFile','takeIncomingShare','vaultList','vaultReadText','vaultWriteText','vaultCommitUpload','vaultRemove','saveTransfer','copyText','readClipboard','printScore','printScoreTitled','setImmersive','setTheme','systemTheme','openExternal'].map(action=>[action,(...args)=>call(action,...args)])):null;
const native=()=>capNative||window.AndroidTools;
const ready=plugin?call('credentialList').then(entries=>{for(const e of entries)metadata.set(e.id,e)}):Promise.resolve();ready.catch(()=>{});
const credentials=plugin?{
 store(id,kind,url,user,secret){const old=metadata.get(id);return secret===TOKEN&&!!old&&old.kind===kind&&new URL(old.url).href===new URL(url).href&&old.user===user},
 async prepare(id,kind,url,user,secret){await ready;if(!await call('storeCredential',id,kind,url,user,secret))throw Error('凭据安全保存失败');metadata.set(id,{id,kind,url:new URL(url).href,user});return TOKEN},
 has:id=>metadata.has(id),remove:id=>!metadata.has(id),
 async removeAsync(id){await ready;if(!await call('deleteCredential',id))throw Error('凭据删除失败');metadata.delete(id)}
}:{store:(...args)=>native().storeCredential(...args),has:key=>native().hasCredential(key),remove:key=>native().deleteCredential(key)};
const pending=new Map(),id=prefix=>prefix+Date.now().toString(36)+Math.random().toString(36).slice(2,10);
window.__nativeFetchDone=(key,status,headers,error)=>{const p=pending.get(key);if(!p)return;pending.delete(key);error?p.reject(new Error(error)):p.resolve({status,headers:JSON.parse(headers||'{}')})};
window.__nativeHttpDone=(key,status,body)=>{const p=pending.get(key);if(!p)return;pending.delete(key);status?p.resolve({status,body}):p.reject(new Error(body||'网络请求失败'))};
function wait(key,ms){return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(key);Promise.resolve(native().releaseTransfer?.(key)).catch(()=>{});reject(new Error('网络请求超时'))},ms);pending.set(key,{resolve:value=>{clearTimeout(timer);resolve(value)},reject:error=>{clearTimeout(timer);Promise.resolve(native().releaseTransfer?.(key)).catch(()=>{});reject(error)}})})}
function dispatch(key,ms,operation){const done=wait(key,ms);Promise.resolve().then(operation).catch(error=>{const p=pending.get(key);if(p){pending.delete(key);p.reject(error)}});return done}
async function upload(key,blob){for(let at=0;at<blob.size;at+=768*1024){const bytes=new Uint8Array(await blob.slice(at,at+768*1024).arrayBuffer());let text='';for(let i=0;i<bytes.length;i+=32768)text+=String.fromCharCode(...bytes.subarray(i,i+32768));if(!await native().uploadChunk(key,btoa(text)))throw new Error('文件缓存失败，请检查文件大小与存储空间')}if(!blob.size)await native().uploadChunk(key,'')}
async function request(method,url,headers={},body=null,options={}){
 await ready;const key=id('t');
 // httpRequest uses Android's proxy-aware URLConnection. The DAV transport opens a direct TLS socket.
 if(options.model||options.updateCheck){
  const res=await dispatch(key,options.timeout||250000,()=>native().httpRequest(key,method,url,JSON.stringify(headers),body?.text||''));
  if(options.updateCheck&&new Blob([res.body]).size>options.maxBytes)throw Error('更新信息过大。');
  return {status:res.status,headers:{},text:async()=>res.body,blob:async()=>new Blob([res.body])};
 }
 try{if(body?.blob)await upload(key,body.blob);const res=await dispatch(key,200000,()=>native().httpFetch(key,method,url,JSON.stringify(headers),body?.blob?'upload':body?.text!=null?'text':'none',body?.text||''));let cached;
 const load=async()=>{if(!cached){try{cached=await (await fetch(new URL(`/transfer/${key}.down`,location.href))).blob()}finally{await native().releaseTransfer(key)}}return cached};
 if(res.status>=300||['PUT','MKCOL','DELETE'].includes(method))await load();
 return {status:res.status,headers:res.headers,blob:load,text:async()=>{const b=await load();if(b.size>(options.textLimit||25*1024*1024))throw new Error('文字响应超过大小限制');return b.text()}};
 }catch(e){await native().releaseTransfer(key);throw e}
}
async function saveBlob(blob,name,mime){const key=id('save');try{await upload(key,blob);await native().saveTransfer(key,name,mime||blob.type||'application/octet-stream');return true}catch(e){await native().releaseTransfer(key);throw e}}
async function takeIncomingFile(){
 if(!native()?.takeIncomingFile)return null;
 const raw=await native().takeIncomingFile();if(!raw)return null;
 const meta=JSON.parse(raw);if(!meta?.key)return null;
 try{
  const blob=await (await fetch(new URL(`/transfer/${meta.key}.down`,location.href))).blob();
  const type=meta.mime||blob.type||'application/octet-stream',name=meta.name||'incoming';
  return typeof File==='function'?new File([blob],name,{type}):Object.assign(new Blob([blob],{type}),{name});
 }finally{await native().releaseTransfer?.(meta.key)}
}
let incomingCb=null,incomingShareCb=null;
window.__nativeIncomingFile=()=>{if(!incomingCb)return;takeIncomingFile().then(file=>{if(file)incomingCb?.(file)}).catch(()=>{})};
function onIncomingFile(cb){incomingCb=cb;return ()=>{if(incomingCb===cb)incomingCb=null}}
async function takeIncomingShare(){
 if(!native()?.takeIncomingShare)return null;
 const raw=await native().takeIncomingShare();
 return raw&&typeof raw==='string'&&raw.trim()?raw.trim():null;
}
window.__nativeIncomingShare=()=>{if(!incomingShareCb)return;takeIncomingShare().then(code=>{if(code)incomingShareCb?.(code)}).catch(()=>{})};
function onIncomingShare(cb){incomingShareCb=cb;return ()=>{if(incomingShareCb===cb)incomingShareCb=null}}
const vault={
 list:async prefix=>JSON.parse((await native().vaultList(prefix))||'[]'),
 readText:async path=>{const v=await native().vaultReadText(path);return v==null?null:String(v)},
 writeText:async(path,text)=>{await native().vaultWriteText(path,text);return true},
 async readBlob(path,type='application/octet-stream'){
  const res=await fetch(new URL('/vault/'+path,location.href));
  if(res.status===404)return null;
  if(!res.ok)throw new Error('读取本机文件失败');
  const blob=await res.blob();
  return type&&blob.type!==type?new Blob([blob],{type}):blob;
 },
 async writeBlob(path,blob){
  const key=id('v');
  try{await upload(key,blob);await native().vaultCommitUpload(path,key);return true}
  catch(e){await native().releaseTransfer?.(key);throw e}
 },
 remove:async path=>!!(await native().vaultRemove(path))
};
async function shareConcertZip(file){
 const key=id('concert');
 try{await upload(key,file);await call('shareConcertZip',key,file.name)}
 finally{await native().releaseTransfer(key).catch(()=>{})}
}
registry.android={shareConcertZip:plugin?shareConcertZip:undefined,addCalendarEvent:plugin?event=>call('addCalendarEvent',event):undefined,kind:'android',storageMode:'native',vault,available:()=>!!native(),ready,request,saveBlob,takeIncomingFile,onIncomingFile,takeIncomingShare,onIncomingShare,copyText:async text=>{await native().copyText(text);return true},readClipboard:async()=>(await native().readClipboard())||'',printScore:async title=>title&&native().printScoreTitled?native().printScoreTitled(String(title)):native().printScore(),setImmersive:async on=>native().setImmersive(on),setTheme:async scheme=>native().setTheme?.(scheme==='dark'),systemTheme:async()=>native().systemTheme?.(),openExternal:async url=>{if(native().openExternal)native().openExternal(url);else location.href=url},
 lanTransfer:plugin?(action,id='')=>plugin.lanTransfer({action,id}).then(result=>result.value):undefined,
 updateAbi:plugin?()=>call('updateAbi'):undefined,
 installUpdate:plugin?async({version,installer},onProgress)=>{
  const listener=await plugin.addListener('updateProgress',onProgress);
  try{await plugin.installUpdate({version,size:installer.size,hash:installer.hash,universal:installer.universal})}finally{await listener.remove().catch(()=>{})}
 }:undefined,
 showMetronomeOverlay:plugin?(settings,dark)=>call('showMetronomeOverlay',settings,dark):undefined,
 showErhuOverlay:plugin?(rows,dark,onlyIfOpen=false)=>call('showErhuOverlay',rows,dark,onlyIfOpen):undefined,
 credentials};
})();
// Modified by AI on 2027-01-01 00:42:01
