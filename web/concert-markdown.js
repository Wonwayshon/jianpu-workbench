import {fileBlob} from './concert-data.js';
import {node,icon} from './concert-ui.js';

export const notices={
 IMPORTANT:'重要',NOTE:'说明',TIP:'提示',WARNING:'注意',CAUTION:'警告'
};

// Only the local attachment references created by the editor may load images.
const md=window.markdownit({html:false,breaks:true,linkify:false}).disable('autolink');
md.renderer.rules.image=(tokens,i)=>{
 const token=tokens[i],src=token.attrGet('src');
 const alt=md.utils.escapeHtml(token.content);
 return /^cue-\d+$/.test(src)?'<img data-ref="'+src+'" alt="'+alt+'">':alt;
};
md.renderer.rules.link_open=(tokens,i)=>{
 const href=tokens[i].attrGet('href');
 return /^https?:\/\//i.test(href)?'<a target="_blank" rel="noopener noreferrer" href="'+md.utils.escapeHtml(href)+'">':'<a>';
};
md.core.ruler.after('inline','cue-blocks',state=>{
 const tokens=state.tokens;
 for(let i=2;i<tokens.length;i++){
  const inline=tokens[i],block=tokens[i-2];
  if(inline.type!=='inline'||tokens[i-1].type!=='paragraph_open')continue;
  const first=inline.children[0];
  if(first?.type!=='text')continue;
  if(block.type==='list_item_open'&&/^\[[ xX]\](?:\s|$)/.test(first.content)){
   block.attrSet('data-task',String(block.map[0]));
   block.attrSet('data-done',String(first.content[1]!==' '));
   first.content=first.content.slice(3).trimStart();
  }
  if(block.type==='blockquote_open'){
   const kind=/^\[!([a-z]+)\]\s*$/i.exec(first.content)?.[1].toUpperCase();
   if(!Object.hasOwn(notices,kind))continue;
   block.attrSet('class','cp-notice');
   block.attrSet('data-notice',kind);
   inline.children.splice(0,['softbreak','hardbreak'].includes(inline.children[1]?.type)?2:1);
  }
 }
});

export function toggleTask(value,index){
 const lines=value.split('\n');
 lines[index]=lines[index].replace(/^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])\]/,(_,prefix,mark)=>prefix+(mark===' '?'x':' ')+']');
 return lines.join('\n');
}

export async function renderCue(body,item,signal,changeTask){
 body.innerHTML=md.render(item.text);
 for(const block of body.querySelectorAll('.cp-notice')){
  const kind=block.dataset.notice;
  const title=node('div','cp-notice-title',notices[kind]);
  title.prepend(icon(kind.toLowerCase()));
  block.prepend(title);
 }
 for(const li of body.querySelectorAll('li[data-task]')){
  const done=li.dataset.done==='true';
  if(!changeTask){
   li.prepend(done?'☑  ':'☐  ');continue;
  }
  const box=document.createElement('md-checkbox');
  box.checked=done;
  box.setAttribute('aria-label',li.textContent.trim().slice(0,80)||'待办事项');
  box.onchange=async()=>{
   const previously=li.dataset.done==='true';
   box.disabled=true;
   try{
    await changeTask(Number(li.dataset.task));
    li.dataset.done=String(box.checked);
   }catch(error){
    box.checked=previously;await AppDialogs.notice(error.message,'未能更新任务');
   }finally{box.disabled=false}
  };
  li.prepend(box);
 }
 await Promise.all([...body.querySelectorAll('img[data-ref]')].map(async img=>{
  const file=item.files.find(f=>f.ref===img.dataset.ref&&!f.pdf);
  let url;
  try{
   if(!file)throw Error('图片不存在');
   const blob=await fileBlob(file);
   if(signal.aborted)return;
   url=URL.createObjectURL(blob);
   img.src=url;
   await img.decode();
  }catch{
   if(signal.aborted)return;
   if(!changeTask)throw Error('无法导出图片：'+(file?.name||img.alt));
   img.replaceWith('〔图片不可用：'+img.alt+'〕');
  }finally{
   if(url){
    if(signal.aborted)URL.revokeObjectURL(url);
    else signal.addEventListener('abort',()=>URL.revokeObjectURL(url),{once:true});
   }
  }
 }));
}
// Modified by AI on 2026-12-28 15:28:51
