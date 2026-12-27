import {node,group,grow,row,small,button,tool,modal,field,choice,listing,toggle,movers,run} from './concert-ui.js';
import {sources,markdown,drawScore,scoreFor,showFile} from './concert-score.js';
import {mergeText,writeArchive,attachment,fileBlob} from './concert-data.js';

function showContent(host,item,source,signal){
 host.replaceChildren();host.scrollTop=host.scrollLeft=0;
 if(!source){host.append(small('暂无乐谱，点击编辑可添加谱文或原谱。'));return}
 if(item.kind==='cue'){
  const body=node('article','cp-markdown');body.innerHTML=markdown(item.text);host.append(body);return;
 }
 host.classList.toggle('cp-fit',!!item.display.fitPage);
 const target=group(source.id==='text'?'viewer-sheet jp-score cp-sheet':'cp-files');
 host.append(target);
 const work=source.id==='text'?drawScore(target,item):showFile(target,source,signal);
 signal.addEventListener('abort',()=>{
  target._observer?.disconnect();target._staffObserver?.disconnect();clearTimeout(target._staffResizeTimer);
 },{once:true});
 work.catch(error=>{if(!signal.aborted)host.replaceChildren(small(error.message))});
}
function sourceBar(item,active,select){
 const tabs=group('cp-tabs');
 const options=sources(item);
 tabs.hidden=options.length<2;
 let images=0,pdfs=0;
 options.forEach(source=>{
  const label=source.id==='text'?source.name:(source.pdf?'PDF '+(++pdfs):'图片 '+(++images));
  const b=button(label,()=>select(source),source.id===active?.id?'filled-tonal':'text');
  b.title=source.name;b.setAttribute('aria-pressed',String(active?.id===source.id));tabs.append(b);
 });
 return tabs;
}

export function stage(getPlan,index,update){
 const m=modal('演奏','cp-stage'),view=group('cp-view'),bar=group('cp-bar');
 const head=m.head;
 const list=tool('演出目录','list',()=>{
  const plan=getPlan(),menu=modal(plan.title);
  plan.items.forEach((entry,i)=>{
   menu.body.append(listing((i+1)+'　'+entry.title,entry.kind==='cue'?'环节':'曲目',()=>{
    menu.dismiss();go(i);
   },entry.kind==='cue'?'cue':'music',index===i));
  });
  menu.body.querySelector('[aria-current]')?.scrollIntoView({block:'nearest'});
 });
 head.prepend(list);
 const prev=button('上一曲',()=>go(index-1),'filled-tonal','back');
 const next=button('下一曲',()=>go(index+1),'filled','next');next.setAttribute('trailing-icon','');
 const position=small('');
 const settings=tool('显示设置','display',()=>displayOptions(item,async changed=>{await update(changed);go(index)}));
 const edit=tool('编辑','edit',()=>editItem(item,async changed=>{await update(changed);go(index)}));
 const fit=tool('整页 / 适宽','fit',async()=>{
  const at=index;
  await update({...item,display:{...item.display,fitPage:!item.display.fitPage}});
  if(at===index)go(at);
 });
 const annotate=tool('手写批注','ink',async()=>{
  const file=active;
  const result=await editFile(file);
  if(result){
   await update({...item,files:item.files.map(f=>f.id===file.id?result:f)});go(index);
  }
 });
 head.insertBefore(settings,m.close);head.insertBefore(edit,m.close);
 m.body.replaceChildren(bar,view);m.foot.append(prev,position,next);
 let item,active,render;
 function go(to){
  const plan=getPlan();
  if(!plan.items[to]||!m.d.open)return;
  index=to;item=plan.items[index];
  m.heading.textContent=item.title;position.textContent=(index+1)+' / '+plan.items.length;
  prev.disabled=index===0;next.disabled=index===plan.items.length-1;
  const options=sources(item);active=options.find(s=>s.id===item.active)||options[0];
  settings.hidden=item.kind==='cue'||!item.text.trim();
  const tabs=sourceBar(item,active,async source=>{
   if(source.id===active.id)return;
   await update({...item,active:source.id});if(index===to)go(to);
  });
  bar.replaceChildren(tabs);
  if(active?.pdf!==undefined){
   fit.setAttribute('aria-pressed',String(!!item.display.fitPage));
   bar.append(fit,annotate);
  }
  bar.hidden=tabs.hidden&&active?.pdf===undefined;
  requestAnimationFrame(()=>tabs.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'}));
  render?.abort();render=new AbortController();showContent(view,item,active,render.signal);
 }
 m.signal.addEventListener('abort',()=>render?.abort());
 // Disabling the last Next button can leave keyboard focus on the document body.
 document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||document.querySelector('md-dialog[open]')||Array.from(document.querySelectorAll('dialog[open]')).at(-1)!==m.d)return;
  if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
  if(['PageDown','PageUp','ArrowUp','ArrowDown'].includes(e.key)){
   e.preventDefault();
   view.scrollBy({top:view.clientHeight*(e.key==='PageUp'||e.key==='ArrowUp'?-.9:.9)});
  }
  if(['ArrowLeft','ArrowRight'].includes(e.key)){
   e.preventDefault();go(index+(e.key==='ArrowLeft'?-1:1));
  }
 },{signal:m.signal});
 go(index);
}

function displayOptions(item,apply){
 const m=modal('显示设置'),d={...item.display};
 const layout=choice('排版模板',d.edition||'classic',Object.entries(Jianpu.editions).map(([id,e])=>[id,e.name]),v=>d.edition=v);
 m.body.append(row(grow('排版模板'),layout));
 const switches=[['staff','五线谱'],['flow','自动换行',true],['numbers','小节号'],['rests','合并空小节'],['names','乐器名',true],
  ['rules','段落线',true],['repeats','反复记号配色'],['beats','节拍线'],['fingers','二胡弓指法'],['tuning','二胡定调']];
 const grid=group('cp-toggles');
 function sync(){
  for(const el of grid.querySelectorAll('[data-numbered]'))el.hidden=!!d.staff;
 }
 for(const [id,name,initial=false] of switches){
  const control=toggle(name,d[id]??initial,value=>{d[id]=value;sync()});
  if(['beats','fingers','tuning'].includes(id))control.dataset.numbered='';
  grid.append(control);
 }
 sync();
 m.body.append(grid);
 let parts=[];
 try{parts=scoreFor({...item,display:{...d,hidden:[]}}).parts}catch{/* Allow correcting display settings for incomplete drafts. */}
 const hidden=new Set(d.hidden);
 if(parts.length>1){
  m.body.append(node('strong','','显示声部'));
  for(const part of parts)m.body.append(toggle(part.name,!hidden.has(part.id),on=>on?hidden.delete(part.id):hidden.add(part.id),true));
 }
 m.foot.append(button('应用到本曲',async()=>{
  if(parts.length&&parts.every(p=>hidden.has(p.id)))throw Error('请至少保留一个声部。');
  d.hidden=parts.filter(p=>hidden.has(p.id)).map(p=>p.id);
  await apply({...item,display:d,active:'text'});m.dismiss();
 },'filled'));
}

async function editFile(file){
 const blob=await fileBlob(file);
 const result=await window.editConcertFile(new File([blob],file.name,{type:blob.type}),file.pdf);
 if(!result)return;
 return {...attachment(result),id:file.id,original:file.original||file};
}

export function editItem(original,save,fresh=false){
 const cue=original.kind==='cue',item={...original,files:original.files.slice(),display:{...original.display},settings:{...original.settings}};
 const m=modal((fresh?'添加':'编辑')+(cue?'环节':'曲目'),'cp-edit');
 const title=field(cue?'环节名称':'曲名',item.title);
 const text=node('textarea','cp-input');text.spellcheck=false;text.value=item.text;
 text.setAttribute('aria-label',cue?'Markdown 文稿':'排练谱文');text.placeholder=cue?'用 Markdown 写下主持词、走位和换场提示…':'在这里输入或粘贴谱文，也可以只添加 PDF 和图片。';
 const preview=group('cp-view'),left=group('cp-write',text),split=group('cp-split',left,preview);
 const tools=group('cp-tools'),files=group('cp-attachments');
 let timer,render,dirty=false;
 function refresh(){
  render?.abort();render=new AbortController();
  const source=sources(item).find(s=>s.id===item.active)||sources(item)[0];
  showContent(preview,item,source,render.signal);
 }
 function fileRows(){
  files.replaceChildren();
  if(cue)return;
  for(const [i,file] of item.files.entries()){
   const view=button(file.name,()=>{item.active=file.id;refresh();fileRows()},file.id===item.active?'filled-tonal':'text');
   view.classList.add('cp-file-name');view.title=file.name;
   view.setAttribute('aria-pressed',String(file.id===item.active));
   const ink=tool('手写批注','ink',async()=>{
    const result=await editFile(file);
    if(result){item.files[i]=result;item.active=result.id;dirty=true;fileRows();refresh()}
   });
   const remove=tool('移除附件','remove',async()=>{
    if(!await AppDialogs.confirm({title:'移除附件？',message:file.name,accept:'移除'}))return;
    item.files.splice(i,1);dirty=true;fileRows();refresh();
   });
   const restore=file.original&&button('还原',async()=>{
    if(!await AppDialogs.confirm({title:'还原原谱？',message:'此附件的批注将被移除。',accept:'还原'}))return;
    item.files[i]={...file.original,id:file.id};dirty=true;fileRows();refresh();
   });
   files.append(group('cp-file',view,restore,...movers(item.files,i,next=>{item.files=next;dirty=true;fileRows()}),ink,remove));
  }
  requestAnimationFrame(()=>{
   const selected=files.querySelector('[aria-pressed=true]')?.parentElement;
   if(!selected)return;
   const top=selected.offsetTop,bottom=top+selected.offsetHeight;
   if(top<files.scrollTop)files.scrollTop=top;
   else if(bottom>files.scrollTop+files.clientHeight)files.scrollTop=bottom-files.clientHeight;
  });
 }
 if(!cue){
  const input=node('input');input.type='file';input.multiple=true;input.accept='application/pdf,image/jpeg,image/png,image/webp';input.hidden=true;
  input.onchange=run(async()=>{
   const chosen=Array.from(input.files);input.value='';
   if(!chosen.length)return;
   const added=chosen.map(attachment);
   item.files.push(...added);item.active=added[0].id;dirty=true;
   if(!title.value.trim())title.value=chosen[0].name.replace(/\.[^.]+$/,'');
   fileRows();refresh();
  });
  const notation=button('谱文',()=>{item.active='text';refresh();fileRows();text.focus()},'filled-tonal','music');
  const display=tool('显示设置','display',()=>displayOptions(item,next=>{Object.assign(item,next);dirty=true;refresh();fileRows()}));
  tools.append(input,notation,button('图片 / PDF',()=>input.click(),'outlined','add'),display);
  if(!fresh)tools.append(tool('与谱库同步','library',async()=>{
   if(dirty){
    if(!await AppDialogs.confirm({title:'先保存本曲？',message:'同步谱库前需要保存当前排练修改。',accept:'保存并继续'}))return;
    await persist();
   }else m.dismiss();
   await libraryActions(item,save);
  }));
  const pitch=tool('转谱设置','pitch',()=>{
   const form=modal('转谱设置'),s={...item.settings};
   for(const [key,label,initial,id] of [['key','原谱 1 =','0','songKey'],['octave','中音 1 在','4','tonicOctave'],['shift','音区调整','0','shift'],['spelling','变化音','auto','spelling']]){
    const opts=Array.from(document.getElementById(id).options,o=>[o.value,o.textContent.trim()]);
    form.body.append(row(grow(label),choice(label,s[key]??initial,opts,v=>s[key]=v)));
   }
   form.body.append(small('谱文中的 @key 和 @octave 优先。'));
   form.foot.append(button('应用',()=>{
    item.settings=s;item.active='text';dirty=true;form.dismiss();refresh();fileRows();
   },'filled'));
  });
  tools.insertBefore(pitch,display);
  left.prepend(tools,files);
 }else left.prepend(small('Markdown 文稿'));
 function changed(){
  dirty=true;item.text=text.value;
  if(item.active!=='text'){item.active='text';fileRows()}
  clearTimeout(timer);timer=setTimeout(refresh,180);
 }
 title.oninput=()=>dirty=true;text.oninput=changed;
 async function persist(){
  item.title=title.value.trim()||ArchiveWorkspace.titleField(text.value)?.name;
  if(!item.title){title.focus();throw Error('请填写名称。')}
  await save({...item,text:text.value});m.dismiss();
 }
 m.close.onclick=run(async()=>{
  if(!dirty||await AppDialogs.confirm({title:'放弃本次编辑？',message:'尚未保存的谱文、附件和手写修改将被丢弃。',accept:'放弃'}))m.dismiss();
 });
 m.signal.addEventListener('abort',()=>{clearTimeout(timer);render?.abort()});
 m.body.append(title,split);m.foot.append(grow(small(cue?'环节文稿':'仅保存到本场演出')),button('保存',persist,'filled'));
 fileRows();refresh();if(fresh)title.focus();
}


export async function libraryActions(item,save){
 const source=item.sourceId&&await ScoreLibrary.getRecord(item.sourceId);
 const m=modal('与谱库同步');
 const local=item.text.trim();
 if(source&&!source.deleted){
  const remote=ArchiveWorkspace.bind(source).text;
  m.body.append(node('strong','',source.title),small(remote===item.base?'谱库自上次同步后没有修改':'谱库谱文已有新修改'));
  if(remote!==item.text){
   m.body.append(listing('合并到排练副本','自动合并不同的行，同一处改动由你选择。',async()=>{
    const chunks=await mergeText(item,remote);
    const dialog=modal('检查合并结果','cp-merge');
    const result=node('textarea','cp-input');
    result.setAttribute('aria-label','合并结果');
    const unresolved=chunks.filter(c=>c.conflict);
    const apply=button('保存合并结果',async()=>{
     await save({...item,text:result.value,base:remote});dialog.dismiss();m.dismiss();
    },'filled');
    function render(){
     apply.disabled=unresolved.some(c=>!c.ok);
     result.hidden=apply.disabled;
     if(!apply.disabled)result.value=chunks.flatMap(c=>c.ok).join('\n');
    }
    for(const [i,chunk] of unresolved.entries()){
     const groupBox=group('cp-set',node('strong','','冲突 '+(i+1)+' / '+unresolved.length));
     const controls=row();
     for(const [label,part] of [['排练','a'],['谱库','b']]){
      groupBox.append(small(label),node('pre','',chunk.conflict[part].join('\n')||'（删除此段）'));
      const keep=button('采用'+label,()=>{
       chunk.ok=chunk.conflict[part];controls.replaceChildren(small('已采用'+label+'版本'));render();
      },'filled-tonal');
      controls.append(keep);
     }
     groupBox.append(controls);dialog.body.append(groupBox);
    }
    dialog.body.append(result);dialog.foot.append(apply);render();
   },'edit'));
   m.body.append(listing('以谱库覆盖排练谱文','保留本场绑定的附件和显示设置',async()=>{
    if(!await AppDialogs.confirm({title:'替换排练谱文？',message:'本曲的排练谱文将被谱库版本覆盖。',accept:'替换'}))return;
    await save({...item,text:remote,base:remote,settings:source.settings});m.dismiss();
   },'down'));
   if(local)m.body.append(listing('以排练谱文覆盖谱库','原谱文会进入谱库历史版本',async()=>{
    if(!await AppDialogs.confirm({title:'覆盖谱库中的「'+source.title+'」？',message:(remote!==item.base?'谱库已有新改动，建议先合并。':'')+'此操作会替换谱库谱文。',accept:'覆盖谱库'}))return;
    await save(await writeArchive(item,source));m.dismiss();
   },'up'));
  }else m.body.append(small('两边谱文一致。'));
 }else m.body.append(small(item.sourceId?'原档已删除，可以另存到谱库。':'本曲还未关联谱库存档。'));
 if(local)m.body.append(listing('另存为新存档','本曲将关联到新的谱库存档',async()=>{
  const title=await AppDialogs.askName(item.title+' · 排练版',{title:'另存到谱库'});
  if(title){await save(await writeArchive(item,null,title));m.dismiss()}
 },'add'));
 m.body.append(small('同步只处理谱文。图片、PDF 和手写批注保留在本场演出中。'));
}
// Modified by AI on 2026-12-27 19:17:16
