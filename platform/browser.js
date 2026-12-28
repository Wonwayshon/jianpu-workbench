'use strict';
(() => {
const registry=window.FlutePlatformAdapters||(window.FlutePlatformAdapters={});
async function request(method,url,headers={},body=null,options={}){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),options.timeout||200000);
 const abort=()=>controller.abort();
 if(options.signal?.aborted)abort();
 else options.signal?.addEventListener('abort',abort,{once:true});
 try{
  const res=await fetch(url,{method,headers,body:body?.blob??body?.text,signal:controller.signal});
  const blob=res.body?await SecurityLimits.readStream(res.body,options.maxBytes||300*1024*1024,options.timeout||180000):new Blob([]),all={};res.headers.forEach((v,k)=>all[k]=v);
  return {status:res.status,headers:all,blob:async()=>blob,text:async()=>{if(blob.size>(options.textLimit||25*1024*1024))throw new Error('文字响应过大');return blob.text()}};
 }finally{clearTimeout(timer);options.signal?.removeEventListener('abort',abort)}
}
// The page title becomes the suggested PDF file name; restore it once printing is over.
const withTitle=async(title,fn)=>{const old=document.title;if(title)document.title=String(title).slice(0,80);const restore=()=>{document.title=old};addEventListener('afterprint',restore,{once:true});setTimeout(restore,120000);return fn()};
async function copyText(text){try{await navigator.clipboard.writeText(text);return true}catch{}
 const area=document.createElement('textarea');area.value=text;area.style.position='fixed';area.style.opacity='0';document.body.append(area);area.select();let ok=false;try{ok=document.execCommand('copy')}finally{area.remove()}return ok;
}
async function saveBlob(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);return true}
let reference, pipWindow;
function positionReference(x,y){
 const box=reference.getBoundingClientRect();
 reference.style.left=Math.max(0,Math.min(x,innerWidth-box.width))+'px';
 reference.style.top=Math.max(0,Math.min(y,innerHeight-box.height))+'px';
}
function bindReference(){
 reference=document.getElementById('erhuReference');
 const header=reference.querySelector('header');
 header.querySelector('[data-close]').onclick=()=>{reference.hidden=true};
 const pin=header.querySelector('[data-pin]');
 pin.hidden=!window.documentPictureInPicture;
 pin.onclick=async()=>{
  pin.disabled=true;
  try{await pinReference(reference.querySelector('tbody').rows.length)}
  catch{reference.querySelector('[role=status]').textContent='浏览器未允许画中画置顶。'}
  finally{pin.disabled=false}
 };
 header.onpointerdown=event=>{
  if(event.button!==0||event.target.closest('button'))return;
  const box=reference.getBoundingClientRect(),dx=event.clientX-box.left,dy=event.clientY-box.top;
  header.setPointerCapture(event.pointerId);
  header.onpointermove=move=>positionReference(move.clientX-dx,move.clientY-dy);
  header.onlostpointercapture=()=>{header.onpointermove=null};
 };
 window.addEventListener('resize',()=>{
  if(reference.hidden||pipWindow)return;
  const box=reference.getBoundingClientRect();
  positionReference(box.x,box.y);
 });
}
async function pinReference(rowCount){
 const win=await window.documentPictureInPicture.requestWindow({width:220,height:40+rowCount*32});
 const doc=win.document,style=doc.createElement('link');
 style.rel='stylesheet';style.href=new URL('erhu-reference.css',document.baseURI).href;
 doc.head.append(style);doc.title='二胡弦法';doc.documentElement.dataset.erhuPip='';
 doc.documentElement.dataset.theme=document.documentElement.dataset.theme;
 reference.querySelector('[role=status]').textContent='';
 pipWindow=win;doc.body.append(reference);
 win.addEventListener('pagehide',()=>{
  reference.hidden=true;document.body.append(reference);pipWindow=null;
 },{once:true});
}
async function showErhuOverlay(rows,dark,onlyIfOpen=false){
 if(onlyIfOpen&&(!reference||reference.hidden))return 'closed';
 if(!reference)bindReference();
 if(reference.hidden&&!onlyIfOpen&&window.documentPictureInPicture){
  try{await pinReference(rows.length)}catch{/* Keep the reference available on the page. */}
 }
 if(pipWindow)pipWindow.document.documentElement.dataset.theme=dark?'dark':'light';
 const body=reference.querySelector('tbody');
 body.replaceChildren();
 for(const values of rows){
  const row=body.insertRow();
  const heading=document.createElement('th'),key=document.createElement('span');
  heading.scope='row';key.className='tuning-key';key.textContent=values[0];
  heading.append(key);row.append(heading);
  for(const value of values.slice(1))row.insertCell().textContent=value;
 }
 reference.hidden=false;
 if(pipWindow)return 'pip';
 const box=reference.getBoundingClientRect();
 positionReference(box.x,box.y);
 return 'inline';
}
registry.browser={kind:'browser',storageMode:'browser',showErhuOverlay,available:()=>true,ready:Promise.resolve(),request,copyText,readClipboard:()=>navigator.clipboard.readText(),saveBlob,printScore:async title=>withTitle(title,()=>window.print()),setImmersive:async()=>{},openExternal:async url=>window.open(url,'_blank','noopener')};
})();
// Modified by AI on 2026-12-28 16:52:00
