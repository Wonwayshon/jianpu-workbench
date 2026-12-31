import {group,tool,choice,node,field,modal,listing,button,run,row,grow} from './concert-ui.js';
import {attachment} from './concert-data.js';
import {notices} from './concert-markdown.js';

function lineInfo(line){
 const task=/^([ \t]*)([-*+])\s+\[([ xX])\](?:[ \t]+|$)/.exec(line);
 if(task)return {kind:'task',indent:task[1],prefix:task[0],marker:task[2]+' [ ]'};
 const match=/^([ \t]*)(#{1,6}|[-*+]|(\d{1,9})[.)]|>)(?:[ \t]+|$)/.exec(line);
 if(!match)return {kind:'body',prefix:'',indent:''};
 const [,indent,marker,number]=match;
 const kind=marker[0]==='#'?'h'+marker.length:number?'numbered':marker==='>'?'quote':'list';
 return {kind,prefix:match[0],indent,number,marker};
}
function lineStart(value,pos){
 return pos===0?0:value.lastIndexOf('\n',pos-1)+1;
}

// Use native text insertion to keep formatting edits in the same undo history as typing.
function replace(text,from,to,value,start,end=start){
 const direction=text.selectionDirection;
 text.focus({preventScroll:true});
 text.setSelectionRange(from,to);
 const before=text.value;
 const inserted=document.execCommand?.(value?'insertText':'delete',false,value);
 if(!inserted&&text.value===before){
  text.setRangeText(value,from,to,'end');
  text.dispatchEvent(new Event('input',{bubbles:true}));
 }
 text.setSelectionRange(start,end,direction);
}

function formatLines(text,kind){
 const {value,selectionStart:start,selectionEnd:end}=text;
 const from=lineStart(value,start);
 // A selection ending just after a newline doesn't include the following paragraph.
 const next=value.indexOf('\n',end>start&&value[end-1]==='\n'?end-1:end);
 const to=next<0?value.length:next;
 const lines=value.slice(from,to).split('\n');
 const toggle=lines.every(line=>!line.trim()||lineInfo(line).kind===kind)&&lines.some(line=>line.trim());
 let n=0,offset=from;
 const edits=[];
 const result=lines.map(line=>{
  const index=offset;
  offset+=line.length+1;
  if(lines.length>1&&!line.trim())return line;
  const {indent,prefix}=lineInfo(line);
  let marker='';
  if(!toggle&&kind!=='body'){
   if(kind==='numbered')marker=String(++n)+'. ';
   else if(kind==='list')marker='- ';
   else if(kind==='quote')marker='> ';
   else if(kind==='task')marker='- [ ] ';
   else marker='#'.repeat(Number(kind.slice(1)))+' ';
  }
  const newPrefix=indent+marker;
  edits.push({index,old:prefix.length,size:newPrefix.length});
  return newPrefix+line.slice(prefix.length);
 }).join('\n');
 function map(pos){
  let delta=0;
  for(const edit of edits){
   if(pos<edit.index)break;
   if(pos<=edit.index+edit.old)return edit.index+delta+edit.size;
   delta+=edit.size-edit.old;
  }
  return pos+delta;
 }
 if(result!==value.slice(from,to))replace(text,from,to,result,map(start),map(end));
 else text.focus();
}

function wrapped(value,start,end,mark){
 if(start<mark.length||value.slice(start-mark.length,start)!==mark||!value.startsWith(mark,end))return false;
 if(mark!=='*')return true;
 // Two stars are bold, three are bold + italic.
 return value.slice(start-2,start)!=='**'||value.slice(start-3,start)==='***';
}

function inline(text,mark){
 const {value,selectionStart:start,selectionEnd:end}=text;
 const selected=value.slice(start,end);
 if(wrapped(value,start,end,mark)){
  replace(text,start-mark.length,end+mark.length,selected,start,end);
 }else if(selected.length>2*mark.length&&wrapped(selected,mark.length,selected.length-mark.length,mark)&&!(mark==='*'&&selected.startsWith('**')&&!selected.startsWith('***'))){
  replace(text,start,end,selected.slice(mark.length,-mark.length),start,end-2*mark.length);
 }else{
  const content=selected||'文字',pos=start+mark.length;
  replace(text,start,end,mark+content+mark,pos,pos+content.length);
 }
}

function continueList(text,event){
 if(event.isComposing||event.defaultPrevented||text.selectionStart!==text.selectionEnd)return;
 const pos=text.selectionStart,from=lineStart(text.value,pos);
 const line=text.value.slice(from,pos);
 const {kind,prefix,number,marker,indent}=lineInfo(line);
 if(!['list','numbered','task'].includes(kind)||!/\s$/.test(prefix))return;
 event.preventDefault();
 if(!line.slice(prefix.length).trim()&&(!text.value[pos]||text.value[pos]==='\n')){
  replace(text,from,pos,'',from);
 }else{
  const next='\n'+indent+(number?String(Number(number)+1)+marker.at(-1):marker)+' ';
  replace(text,pos,pos,next,pos+next.length);
 }
}

export function cueTabs(split,showPreview,signal){
 const tabs=node('md-outlined-segmented-button-set','material-tabs cp-cue-tabs');
 tabs.setAttribute('aria-label','文稿视图');
 function select(mode){
  for(const tab of tabs.children){
   tab.selected=tab.dataset.mode===mode;
   tab.setAttribute('aria-pressed',String(tab.selected));
  }
  split.dataset.mode=mode;
  if(mode!=='edit')showPreview();
 }
 for(const [mode,label] of [['edit','编辑'],['preview','预览'],['both','对照']]){
  const button=node('md-outlined-segmented-button');
  button.noCheckmark=true;button.setAttribute('label',label);
  button.dataset.mode=mode;button.onclick=()=>select(mode);
  tabs.append(button);
 }
 select('edit');
 const compare=tabs.lastElementChild;
 // Changing the tab count can resize the observed editor in the same frame.
 let frame;
 const resize=new ResizeObserver(([entry])=>{
  const narrow=entry.contentRect.width<900;
  cancelAnimationFrame(frame);
  frame=requestAnimationFrame(()=>{
   if(narrow&&split.dataset.mode==='both')select('edit');
   if(narrow)compare.remove();else if(!compare.parentElement)tabs.append(compare);
  });
 });
 resize.observe(split);
 signal.addEventListener('abort',()=>{resize.disconnect();cancelAnimationFrame(frame)});
 return tabs;
}

function insertBlock(text,block,placeholder){
 const {value,selectionStart:start,selectionEnd:end}=text;
 // Insert below a selection instead of overwriting lines already written.
 const at=start===end?start:end;
 const before=value.slice(0,at),after=value.slice(at);
 const pad=s=>s.endsWith('\n\n')||!s?'':s.endsWith('\n')?'\n':'\n\n';
 const prefix=pad(before),suffix=after.startsWith('\n\n')?'':after.startsWith('\n')?'\n':'\n\n';
 const content=prefix+block+suffix;
 const pos=placeholder?at+prefix.length+block.indexOf(placeholder):at+content.length;
 replace(text,at,at,content,pos,pos+(placeholder?.length||0));
}

function tableDialog(text){
 const m=modal('插入表格');
 const size=(label,n,max)=>choice(label,String(n),Array.from({length:max},(_,i)=>[String(i+1),String(i+1)]),draw);
 const rows=size('数据行',2,10),cols=size('列数',3,6),preview=group('cp-grid-preview');
 function draw(){
  preview.style.gridTemplateColumns='repeat('+cols.value+',1fr)';
  preview.replaceChildren(...Array.from({length:(Number(rows.value)+1)*cols.value},(_,i)=>node('span',i<cols.value?'cp-grid-head':'')));
 }
 draw();
 m.body.append(row(grow('数据行'),rows,grow('列数'),cols),preview);
 m.foot.append(button('插入',()=>{
  const line=cell=>'| '+Array.from({length:Number(cols.value)},(_,i)=>cell(i)).join(' | ')+' |';
  const lines=[line(i=>'表头 '+(i+1)),line(()=>'---')];
  for(let i=0;i<Number(rows.value);i++)lines.push(line(()=>'  '));
  m.dismiss();insertBlock(text,lines.join('\n'),'表头 1');
 },'filled'));
}

function linkDialog(text){
 const m=modal('插入链接');
 const selected=text.value.slice(text.selectionStart,text.selectionEnd);
 const isUrl=/^https?:\/\//i.test(selected);
 const name=field('显示文字',isUrl?'':selected),url=field('网址',isUrl?selected:'','url');
 m.body.append(name,url);
 m.foot.append(button('插入',()=>{
  let href;
  try{href=new URL(url.value.trim())}catch{}
  if(!href||!['http:','https:'].includes(href.protocol)){
   url.error=true;url.errorText='请输入以 https:// 或 http:// 开头的网址';url.focus();return;
  }
  const label=(name.value.trim()||href.hostname).replace(/[\\[\]]/g,'\\$&');
  const link='['+label+'](<'+href.href+'>)',start=text.selectionStart;
  m.dismiss();replace(text,start,text.selectionEnd,link,start+link.length);
 },'filled'));
 url.focus();
}

function noticeDialog(text){
 const m=modal('高亮提示','cp-notice-picker');
 const start=text.selectionStart,end=text.selectionEnd;
 const selected=text.value.slice(start,end);
 for(const [kind,label] of Object.entries(notices)){
  const entry=listing(label,'',()=>{
   m.dismiss();
   const marker='> [!'+kind+']\n> ';
   if(!selected)return insertBlock(text,marker+'提示内容','提示内容');
   const prefix=start&&text.value[start-1]!=='\n'?'\n\n':'';
   const block=prefix+marker+selected.trimEnd().replaceAll('\n','\n> ');
   const suffix=end<text.value.length&&!text.value.slice(end).startsWith('\n\n')?'\n\n':'';
   const pos=start+prefix.length+marker.length;
   replace(text,start,end,block+suffix,pos,start+block.length);
  },kind.toLowerCase());
  entry.dataset.notice=kind;
  m.body.append(entry);
 }
 m.foot.remove();
}

function templates(text){
 const m=modal('环节模板');
 const items=[
  ['开场串词','问候、介绍与报幕','## 开场\n\n各位来宾，大家好！欢迎来到本场音乐会。\n\n## 节目介绍\n\n接下来请欣赏《曲名》，演奏：演奏者。\n\n> [!IMPORTANT]\n> 主持人退场，灯光渐亮。','曲名'],
  ['换场检查','上下场、舞台与音响','## 换场检查\n\n- [ ] 上一组演奏者退场\n- [ ] 调整座椅、谱架和话筒\n- [ ] 确认下一组演奏者就位\n\n> [!IMPORTANT]\n> 收到舞监手势后再报幕。','换场检查'],
  ['流程时间表','时间、环节与负责人','## 演出流程\n\n| 时间 | 环节 | 负责人 |\n| --- | --- | --- |\n| 19:00 | 开场 | 主持人 |\n| 19:05 | 第一曲 | 乐队 |\n| 19:15 | 换场 | 舞监 |','19:00']
 ];
 for(const [title,detail,block,focus] of items){
  m.body.append(listing(title,detail,()=>{m.dismiss();insertBlock(text,block,focus)},'cue'));
 }
}

export function cueWriting(text,item,{d:dialog,signal}){
 // Layout width controls the number of panes, input type controls where tools live.
 const viewport=window.visualViewport;
 function fit(){
  dialog.style.setProperty('--cue-height',(viewport?.height||innerHeight)+'px');
  dialog.style.setProperty('--cue-top',(viewport?.offsetTop||0)+'px');
 }
 function inputMode(touch){
  dialog.classList.toggle('cp-touch',touch);
  text.placeholder=touch?'请输入文稿正文':'输入“/”快速插入内容，或写下主持词、换场提示…';
  fit();
 }
 inputMode(matchMedia('(pointer:coarse) and (hover:none)').matches);
 dialog.addEventListener('pointerdown',event=>{
  if(event.target.closest('.cp-writing textarea,.cp-cue-title'))inputMode(event.pointerType==='touch');
 });
 dialog.addEventListener('pointermove',event=>{
  if(event.pointerType==='mouse'&&!event.buttons&&dialog.classList.contains('cp-touch')&&event.target===text)inputMode(false);
 });
 viewport?.addEventListener('resize',fit,{signal});
 viewport?.addEventListener('scroll',fit,{signal});
 const grip=group('cp-cue-grip');
 const menu=group('cp-insert-menu',grip),input=node('input');
 input.type='file';input.accept='image/jpeg,image/png,image/webp';input.hidden=true;input.multiple=true;
 input.onchange=run(()=>{
  const files=Array.from(input.files);input.value='';
  const added=files.map(attachment);
  if(added.some(f=>f.pdf||f.blob.type&&!/^image\/(png|jpeg|webp)$/.test(f.blob.type)))throw Error('请选择 JPG、PNG 或 WebP 图片。');
  if(!added.length)return;
  let n=1;
  const blocks=added.map(file=>{
   while(item.files.some(f=>f.ref==='cue-'+n)||text.value.includes('](cue-'+n+')'))n++;
   file.ref='cue-'+n++;
   return '!['+file.name.replace(/[\[\]\\\r\n]/g,'')+']('+file.ref+')';
  });
  item.files.push(...added);
  insertBlock(text,blocks.join('\n\n'));
 });
 const add=tool('插入内容','add',()=>menu.hidden?open():close());
 add.classList.add('cp-add-block');
 add.setAttribute('aria-haspopup','dialog');
 add.setAttribute('aria-expanded','false');
 add.onmousedown=e=>e.preventDefault();

 menu.setAttribute('role','dialog');menu.setAttribute('aria-label','插入内容');menu.hidden=true;
 dialog.append(menu);
 const marker=node('span','','\u200b'),mirror=node('div','cp-mirror');
 mirror.setAttribute('aria-hidden','true');
 const area=group('cp-writing',text,mirror,add,input);
 const touchAdd=tool('插入内容','add',()=>menu.hidden?open():close());
 touchAdd.setAttribute('aria-haspopup','dialog');
 const hide=tool('收起键盘','keyboard',()=>{text.blur();hide.focus({preventScroll:true})});
 const bar=cueToolbar(text);
 const tools=group('cp-cue-tools',touchAdd,bar,hide);
 const picture=tool('插入图片','photo',()=>input.click());
 const task=tool('待办清单','task',()=>formatLines(text,'task'));
 picture.classList.add('cp-shortcut');task.classList.add('cp-shortcut');
 bar.querySelector('.cp-type').after(picture,task);
 tools.addEventListener('mousedown',event=>{
  if(event.target.closest('md-icon-button')&&event.target!==hide)event.preventDefault();
 });
 let frame;
 function position(){
  frame=0;
  if(dialog.classList.contains('cp-touch'))return;
  const end=text.selectionDirection==='backward'?text.selectionStart:text.selectionEnd;
  mirror.style.width=text.clientWidth+'px';
  mirror.replaceChildren(text.value.slice(0,end),marker);
  const top=marker.offsetTop-text.scrollTop+(marker.offsetHeight-add.offsetHeight)/2;
  add.style.top=Math.max(0,Math.min(top,text.clientHeight-add.offsetHeight))+'px';
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(position)}
 const resize=new ResizeObserver(schedule);
 resize.observe(text);
 signal.addEventListener('abort',()=>{resize.disconnect();cancelAnimationFrame(frame)});
 for(const event of ['input','selectionchange','click','keyup','scroll','select'])text.addEventListener(event,schedule);
 let dragStart;
 grip.onpointerdown=event=>{
  dragStart=event.clientY;grip.setPointerCapture(event.pointerId);
 };
 grip.onpointermove=event=>{
  if(dragStart!==undefined)menu.style.translate='0 '+Math.max(0,event.clientY-dragStart)+'px';
 };
 grip.onpointerup=event=>{
  if(event.clientY-dragStart>54)close();
 };
 grip.onlostpointercapture=()=>{dragStart=undefined;menu.style.translate=''};
 function close(){
  menu.style.translate='';dragStart=undefined;
  menu.hidden=true;add.setAttribute('aria-expanded','false');touchAdd.setAttribute('aria-expanded','false');
 }
 function open(){
  menu.hidden=false;
  add.setAttribute('aria-expanded','true');touchAdd.setAttribute('aria-expanded','true');
  if(dialog.classList.contains('cp-touch')){
   text.blur();menu.scrollTop=0;
   window.AppControls?.animate(menu,[{opacity:0,translate:'0 24px'},{opacity:1,translate:'0 0'}],180);
   return;
  }
  const rect=add.getBoundingClientRect(),bounds=dialog.getBoundingClientRect();
  const x=rect.left-bounds.left,y=rect.top-bounds.top;
  menu.style.left=Math.max(8,Math.min(x+rect.width,dialog.clientWidth-menu.offsetWidth-8))+'px';
  menu.style.top=Math.max(8,Math.min(y+rect.height,dialog.clientHeight-menu.offsetHeight-8))+'px';
  menu.scrollTop=0;
  menu.querySelector('md-icon-button').focus({preventScroll:true});
 }
 dialog.addEventListener('pointerdown',e=>{
  if(!menu.hidden&&!menu.contains(e.target)&&!add.contains(e.target)&&!touchAdd.contains(e.target))close();
 });
 dialog.addEventListener('keydown',e=>{
  if(menu.hidden)return;
  if(e.key==='Escape'){
   e.preventDefault();e.stopPropagation();close();text.focus({preventScroll:true});
  }
 },true);
 dialog.addEventListener('cancel',e=>{
  if(menu.hidden)return;
  e.preventDefault();e.stopImmediatePropagation();close();
 },true);
 menu.onfocusout=e=>{if(e.relatedTarget&&!menu.contains(e.relatedTarget)&&e.relatedTarget!==add)close()};
 function apply(action){return ()=>{close();action()}}
 const basic=group('cp-basic');
 for(let i=1;i<=3;i++){
  const b=tool('标题 '+i,'cue',apply(()=>formatLines(text,'h'+i)));
  b.replaceChildren(node('span','','H'+i));basic.append(b);
 }
 for(const [label,kind] of [['编号列表','numbered'],['项目符号','list'],['引用','quote']]){
  basic.append(tool(label,kind,apply(()=>formatLines(text,kind))));
 }
 menu.append(node('small','cp-muted','基础'),basic,node('small','cp-muted','常用'));
 const actions=[
  ['待办清单','task',()=>formatLines(text,'task')],
  ['高亮提示','notice',()=>noticeDialog(text)],
  ['分隔线','divider',()=>insertBlock(text,'---')],
  ['表格','table',()=>tableDialog(text)],
  ['图片','photo',()=>input.click()],
  ['链接','link',()=>linkDialog(text)],
  ['环节模板','cue',()=>templates(text)]
 ];
 for(const [name,symbol,action] of actions){
  menu.append(listing(name,'',apply(action),symbol));
 }
 function slash(event){
  if(event.isComposing||!event.cancelable||text.selectionStart!==text.selectionEnd)return;
  const pos=text.selectionStart;
  if(text.value.slice(lineStart(text.value,pos),pos).trim())return;
  event.preventDefault();open();
 }
 text.addEventListener('keydown',event=>{
  if(event.key==='/'&&!event.ctrlKey&&!event.metaKey&&!event.altKey)slash(event);
 });
 text.addEventListener('beforeinput',event=>{
  if(event.inputType==='insertText'&&event.data==='/')slash(event);
 });
 return [tools,area];
}

function cueToolbar(text){
 const styles=node('md-menu','cp-style-menu');
 const styleButton=tool('段落样式','type',()=>styles.show());
 styleButton.className='cp-type';
 styleButton.setAttribute('aria-haspopup','menu');
 styles.positioning='popover';styles.anchorElement=styleButton;styles.skipRestoreFocus=true;
 for(const kind of ['body','h1','h2','h3','h4','h5']){
  const entry=node('md-menu-item'),label=node('span','',kind==='body'?'正文':kind.toUpperCase()+' 标题');
  entry.dataset.style=kind;
  label.slot='headline';entry.append(label);
  entry.onclick=()=>{styles.close();formatLines(text,kind)};
  styles.append(entry);
 }
 const bar=group('cp-format',styleButton,styles);
 bar.setAttribute('role','group');bar.setAttribute('aria-label','文稿格式');
 const buttons=new Map();
 function add(name,icon,action){
  const button=tool(name,icon,action);
  button.dataset.format=icon;
  button.onmousedown=e=>e.preventDefault();
  buttons.set(icon,button);
  bar.append(button);
 }
 const marks={bold:'**',italic:'*',strike:'~~'};
 add('项目符号','list',()=>formatLines(text,'list'));
 add('编号列表','numbered',()=>formatLines(text,'numbered'));
 bar.append(node('span','cp-format-divider'));
 for(const [icon,name] of [['bold','加粗'],['italic','斜体'],['strike','删除线']]){
  add(name,icon,()=>inline(text,marks[icon]));
 }
 add('引用','quote',()=>formatLines(text,'quote'));
 function sync(){
  const {value,selectionStart:start,selectionEnd:end}=text;
  const from=lineStart(value,start),next=value.indexOf('\n',start);
  const {kind}=lineInfo(value.slice(from,next<0?value.length:next));
  const style=/^h[1-5]$/.test(kind)?kind:'body';
  if(styleButton.dataset.style!==style){
   styleButton.dataset.style=style;
   styleButton.title='段落样式：'+(style==='body'?'正文':style.toUpperCase())+'（正文 / H1–H5）';
   for(const entry of styles.children)entry.setAttribute('aria-current',String(entry.dataset.style===style));
  }
  for(const [icon,button] of buttons){
   const mark=marks[icon];
   const on=mark?wrapped(value,start,end,mark):kind===icon;
   button.setAttribute('aria-pressed',String(on));
  }
 }
 for(const event of ['input','selectionchange','select','click','keyup'])text.addEventListener(event,sync);
 text.addEventListener('keydown',event=>{
  if(event.isComposing||event.altKey||event.shiftKey)return;
  if(event.ctrlKey||event.metaKey){
   const key=event.key.toLowerCase();
   if(key==='b'||key==='i'){
    event.preventDefault();inline(text,key==='b'?marks.bold:marks.italic);
   }
  }else if(event.key==='Enter')continueList(text,event);
 });
 text.addEventListener('beforeinput',event=>{
  if(event.inputType==='insertLineBreak'&&event.cancelable)continueList(text,event);
 });
 sync();
 return bar;
}
// Modified by AI on 2026-12-31 19:49:40
