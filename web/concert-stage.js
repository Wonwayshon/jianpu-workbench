import {node,group,grow,row,small,button,icon,tool,modal,field,choice,listing,itemTitle,toggle,movers,run,editorTabs} from './concert-ui.js';
import {editTags} from './concert-filters.js';
import {cueWriting} from './concert-cue.js';
import {renderCue,toggleTask} from './concert-markdown.js';
import {sources,drawScore,scoreFor,styleScore,showFile} from './concert-score.js';
import {mergeText,writeArchive,attachment,fileBlob,viewOf,resolveItem,visibleItems,hiddenItems} from './concert-data.js';

function showContent(host,item,source,signal,changeTask){
 host.replaceChildren();host.scrollTop=host.scrollLeft=0;
 if(!source){host.append(small('暂无乐谱，点击编辑可添加谱文或原谱。'));return}
 if(item.kind==='cue'){
  const body=node('article','cp-markdown');
  host.append(body);
  renderCue(body,item,signal,changeTask).catch(error=>{if(!signal.aborted)body.textContent=error.message});
  return;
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
function syncSources(trigger,options,active,select){
 trigger.hidden=options.length<2;
 trigger.onclick=null;
 if(trigger.hidden)return;
 let images=0,pdfs=0;
 const choices=options.map(source=>{
  const text=source.id==='text';
  const label=text?source.name:source.pdf?'PDF '+(++pdfs):'图片 '+(++images);
  return {source,label,text};
 });
 const current=choices.find(c=>c.source===active);
 trigger.querySelector('span').textContent=current.label;
 trigger.setAttribute('aria-label','切换乐谱，当前为'+current.label);
 trigger.title='切换乐谱 · '+active.name;
 trigger.onclick=()=>{
  const menu=modal('切换乐谱','cp-source-menu');
  for(const {source,label,text} of choices){
   const chosen=source===active;
   const entry=listing(text?'谱文 · '+label:label,text?'':source.name,()=>{
    menu.dismiss();
    if(!chosen)return select(source);
   },text?'music':source.pdf?'file':'photo',chosen);
   if(chosen){
    entry.classList.add('cp-current-source');
    const mark=small('当前');mark.slot='end';entry.append(mark);
   }
   menu.body.append(entry);
  }
  menu.body.querySelector('.cp-current-source')?.scrollIntoView({block:'nearest'});
 };
}

// Keep the score objects local to the performance. Their note nodes are the
// anchors used to move between a continuous sheet and measured pages.
function musicReader(view,item,signal){
 const {readerAnchor,restoreAnchor,packReflowPages,drawRows,paginateStaffLines}=ScoreReader;
 const {lines,options,kind,keyLabel}=scoreFor(item);
 let pages=[],revision=0;
 function clear(){
  for(const old of view.querySelectorAll('.cp-sheet,.cp-reader-page,.cp-reader-probe')){
   old._observer?.disconnect();old._staffObserver?.disconnect();clearTimeout(old._staffResizeTimer);
  }
  view.replaceChildren();view.scrollTop=0;
 }
 signal.addEventListener('abort',clear,{once:true});
 function drawOne(container,pageIndex){
  const host=group('cp-reader-page');
  container.append(host);
  styleScore(host,options,kind);
  if(kind==='staff'){
   Staff.render(host,pages[pageIndex],{...options,keyLabel,width:host.clientWidth,fitPage:true,shouldRender:()=>host.isConnected})
    .catch(e=>host.textContent=e.message);
  }else drawRows(host,pages[pageIndex],pageIndex===pages.length-1);
 }
 async function layout(mode){
  const anchor=readerAnchor(view),ticket=++revision;
  clear();
  if(mode==='scroll'){
   const host=group('viewer-sheet jp-score cp-sheet');
   view.append(host);
   styleScore(host,options,kind);
   if(kind==='staff')await Staff.render(host,lines,{...options,keyLabel,shouldRender:()=>host.isConnected});
   else Jianpu.render(host,lines,options);
   if(anchor&&ticket===revision&&!signal.aborted)restoreAnchor(view,anchor);
   return;
  }
  const spread=mode==='spread';
  const height=Math.max(1,view.clientHeight-24);
  const colWidth=spread?Math.max(320,Math.floor((view.clientWidth-36)/2)):Math.max(240,view.clientWidth);
  if(kind==='staff'){
   const per=Math.max(1,Math.floor(height/Math.max(80,colWidth*.13)));
   pages=paginateStaffLines(lines,per);
  }else{
   pages=[];
   const probe=group('viewer-sheet jp-score cp-reader-probe');
   if(spread)probe.style.width=colWidth+'px';
   view.append(probe);
   styleScore(probe,options,kind);
   Jianpu.render(probe,lines,{...options,manualOverlay:true});
   packReflowPages(probe,height,pages);
  }
  const step=spread?2:1;
  const rawIndex=anchor?pages.findIndex(p=>p.tokens?p.tokens.has(anchor):p.some(l=>l.tokens?.includes(anchor))):0;
  const index=Math.max(0,rawIndex);
  return {
   count:pages.length,index:step===2?index-(index%2):index,step,
   show(i){
    clear();
    if(step===2){
     const grid=group('cp-spread');
     view.append(grid);
     drawOne(grid,i);
     if(i+1<pages.length)drawOne(grid,i+1);
     else grid.append(group('cp-reader-page cp-page-blank'));
    }else drawOne(view,i);
   }
  };
 }
 return layout;
}

function fileReader(view,item,source,signal,select){
 const host=group('cp-files');view.append(host);
 const ready=showFile(host,source,signal);
 let revision=0;
 return async mode=>{
  const ticket=++revision;
  await ready;
  if(signal.aborted||ticket!==revision)return;
  const pages=[...host.children],top=view.getBoundingClientRect().top;
  const index=Math.max(0,pages.findIndex(p=>!p.hidden&&p.getBoundingClientRect().bottom>top+2));
  const paged=mode!=='scroll',spread=mode==='spread'&&source.pdf;
  view.classList.toggle('cp-fit',paged||!!item.display.fitPage);
  if(!paged){
   host.classList.remove('cp-spread');
   for(const page of pages)page.hidden=false;
   view.scrollTop+=pages[index].getBoundingClientRect().top-top;
   return;
  }
  view.scrollTop=0;
  if(!source.pdf){
   host.classList.remove('cp-spread');
   const images=item.files.filter(f=>!f.pdf);
   return {count:images.length,index:images.indexOf(source),step:1,show(i){if(images[i]!==source)select(images[i])}};
  }
  const step=spread?2:1;
  return {count:pages.length,index:step===2?index-(index%2):index,step,show(i){
   for(const [j,page] of pages.entries())page.hidden=step===2?(j!==i&&j!==i+1):j!==i;
   host.classList.toggle('cp-spread',step===2);
  }};
 };
}

const STAGE_SESSION_KEY='flute.concert.session.v1';
export function readStageSession(){
 try{
  const raw=JSON.parse(localStorage.getItem(STAGE_SESSION_KEY)||'null');
  return raw&&typeof raw.planId==='string'?raw:null;
 }catch{return null}
}
export function clearStageSession(){
 try{localStorage.removeItem(STAGE_SESSION_KEY)}catch{}
}
export function stage(getPlan,index,update,viewCtrl,initialPositions=null){
 const m=modal('演出','cp-stage'),view=group('cp-view'),bar=group('cp-bar');
 const savedPos=new Map();
 if(initialPositions&&typeof initialPositions==='object'){
  for(const [k,v] of Object.entries(initialPositions)){
   if(v&&typeof v==='object')savedPos.set(k,{page:Number(v.page)||0,scrollTop:Number(v.scrollTop)||0,hasPager:!!v.hasPager});
  }
 }
 const activeViewId=()=>viewCtrl?.getViewId?.()||'';
 const activeView=()=>viewOf(getPlan(),activeViewId());
 // Keep the persisted index in the original set list, even when some rows are skipped.
 function order(){
  const plan=getPlan(),hidden=hiddenItems(plan,activeViewId());
  return plan.items.flatMap((it,i)=>hidden.has(it.id)?[]:[i]);
 }
 function move(step){
  const sequence=order();
  const to=sequence[sequence.indexOf(index)+step];
  if(to!==undefined)go(to);
 }
 const posKey=(it,src)=>it?`${activeViewId()}:${it.id}:${src?.id||'cue'}`:'';
 let saveSessionTimer=0,exited=false;
 function persistSessionNow(){
  clearTimeout(saveSessionTimer);saveSessionTimer=0;
  const plan=getPlan();
  if(exited||!plan?.id||!m.d.open)return;
  try{
   const positions={};
   for(const [k,v] of savedPos)positions[k]=v;
   localStorage.setItem(STAGE_SESSION_KEY,JSON.stringify({
    planId:plan.id,planTitle:plan.title||'',index,viewId:activeViewId(),positions,updatedAt:Date.now()
   }));
  }catch{}
 }
 function scheduleSessionSave(){
  if(exited)return;
  clearTimeout(saveSessionTimer);
  saveSessionTimer=setTimeout(persistSessionNow,220);
 }
 let askingExit=false;
 async function requestExit(){
  if(askingExit||!m.d.open)return;
  askingExit=true;
  try{
   if(await AppDialogs.confirm({
    title:'退出演出？',
    message:'退出后将清除本场各曲目当前的阅读位置。',
    accept:'退出演出',
    cancel:'继续演出'
   })){
    exited=true;
    clearTimeout(saveSessionTimer);
    clearStageSession();
    savedPos.clear();
    m.dismiss();
   }
  }finally{askingExit=false}
 }
 m.close.onclick=requestExit;
 m.d.oncancel=e=>{e.preventDefault();requestExit()};
 const head=m.head;
 const sourceButton=node('md-filled-tonal-button','cp-source-btn');
 const arrow=icon('down');arrow.slot='icon';
 sourceButton.setAttribute('trailing-icon','');
 sourceButton.setAttribute('aria-haspopup','dialog');
 sourceButton.append(node('span'),arrow);
 const list=tool('演出目录','list',()=>{
  const plan=getPlan(),menu=modal(plan.title);
  order().forEach((i,n)=>{
   const entry=plan.items[i];
   menu.body.append(listing(itemTitle(entry,(n+1)+'　'),entry.kind==='cue'?'环节':'曲目',()=>{
    menu.dismiss();go(i);
   },entry.kind==='cue'?'cue':'music',index===i));
  });
  menu.body.querySelector('[aria-current]')?.scrollIntoView({block:'nearest'});
 });
 head.prepend(list);
 const prev=button('上一曲',()=>move(-1),'filled-tonal','back');
 const next=button('下一曲',()=>move(1),'filled','next');next.setAttribute('trailing-icon','');
 const position=small('');
 const settings=tool('显示设置','display',()=>displayOptions(item,async changed=>{await update(changed);go(index)},activeView()?.name||''));
 const edit=tool('编辑','edit',()=>editItem(item,async changed=>{await update(changed);go(index)},false,activeView()?.name||'',getPlan().items));
 const viewSelect=node('app-option-select','cp-stage-view');
 viewSelect.setAttribute('aria-label','切换声部视角');
 viewSelect.hidden=true;
 viewSelect.onchange=()=>{
  if(!viewCtrl?.setViewId)return;
  if(!visibleItems(getPlan(),viewSelect.value).length){
   viewSelect.value=activeViewId();
   AppDialogs.notice('该视角已隐藏全部节目，请先在节目单中恢复显示。','没有可演出的节目');
   return;
  }
  rememberPosition();
  viewCtrl.setViewId(viewSelect.value);
  go(index,true);
 };
 function syncStageViews(){
  const plan=getPlan(),views=plan.views||[];
  viewSelect.hidden=!views.length||!viewCtrl?.setViewId;
  if(viewSelect.hidden)return;
  const sig=views.map(v=>v.id+':'+v.name).join('|');
  if(viewSelect.dataset.sig!==sig){
   viewSelect.dataset.sig=sig;
   viewSelect.replaceChildren(...[{name:'默认',id:''},...views].map(v=>{
    const option=new Option('视角：'+v.name,v.id);
    option.dataset.display=v.name;
    return option;
   }));
  }
  viewSelect.value=activeViewId();
 }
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
 const readerTools=group('cp-row cp-reader-tools',viewSelect,bar);
 m.close.before(readerTools,settings,edit);
 const rail=group('cp-scrollbar'),thumb=group('cp-scrollbar-thumb');
 rail.hidden=true;rail.setAttribute('aria-hidden','true');rail.append(thumb);
 m.body.replaceChildren(view,rail);m.foot.append(prev,position,next);
 let item,active,render,layout,pager,readMode='scroll',lastSpreadCapable=false,pendingRestore=null;
 function syncRail(){
  const max=view.scrollHeight-view.clientHeight;
  if(pager||max<=8){rail.hidden=true;return}
  rail.hidden=false;
  const track=rail.clientHeight||Math.max(1,view.clientHeight-20);
  const thumbH=Math.max(36,Math.min(track-12,Math.round(track*(view.clientHeight/view.scrollHeight))));
  const top=Math.round((view.scrollTop/max)*(track-thumbH));
  thumb.style.height=thumbH+'px';
  thumb.style.transform=`translateY(${top}px)`;
 }
 let railDrag=null;
 const scrollToClientY=clientY=>{
  const rect=rail.getBoundingClientRect(),max=view.scrollHeight-view.clientHeight;
  if(max<=0||rect.height<=0)return;
  const thumbH=thumb.offsetHeight||36,span=Math.max(1,rect.height-thumbH);
  const ratio=Math.max(0,Math.min(1,(clientY-rect.top-thumbH/2)/span));
  view.scrollTop=ratio*max;syncRail();
 };
 rail.onpointerdown=e=>{
  if(e.button)return;
  e.preventDefault();rail.setPointerCapture(e.pointerId);
  railDrag=e.pointerId;rail.classList.add('dragging');
  scrollToClientY(e.clientY);
 };
 rail.onpointermove=e=>{if(railDrag===e.pointerId)scrollToClientY(e.clientY)};
 rail.onpointerup=rail.onpointercancel=e=>{if(railDrag===e.pointerId){railDrag=null;rail.classList.remove('dragging')}};
 function rememberPosition(immediate=false){
  const key=posKey(item,active);
  if(!key)return;
  savedPos.set(key,{page:pager?pager.index:0,scrollTop:view.scrollTop,hasPager:!!pager});
  if(immediate)persistSessionNow();else scheduleSessionSave();
 }
 view.addEventListener('scroll',()=>{if(item&&!pager){rememberPosition(false);syncRail()}},{passive:true,signal:m.signal});
 window.addEventListener('pagehide',()=>{if(item)rememberPosition(true)},{signal:m.signal});
 try{
  const saved=localStorage.getItem('flute.concert.paged');
  readMode=saved==='2'?'spread':saved==='1'?'page':'scroll';
 }catch{}
 const canSpread=()=>view.clientWidth>=820&&view.clientWidth>view.clientHeight;
 const effectiveMode=()=>readMode==='spread'&&!canSpread()?'page':readMode;
 const mode=ScoreReader.readerMode(readMode,value=>{
  readMode=value;
  try{localStorage.setItem('flute.concert.paged',value==='spread'?'2':value==='page'?'1':'0')}catch{}
  pendingRestore=null;
  refresh();
 });
 bar.append(sourceButton,mode.el,fit,annotate);
 const back=tool('上一页','back',()=>turn(-1)),forward=tool('下一页','next',()=>turn(1));
 const number=small(''),nav=group('viewer-nav',back,number,forward);
 nav.hidden=true;nav.setAttribute('aria-label','翻页');nav.setAttribute('role','group');
 position.after(nav);
 const track=small('');m.heading.after(track);
 function turn(step){
  if(!pager)return;
  const stride=pager.step||1;
  const maxStart=stride===2?Math.max(0,pager.count-(pager.count%2===0?2:1)):pager.count-1;
  const nextIndex=pager.index+step*stride;
  if(step&&(nextIndex<0||nextIndex>maxStart))return;
  pager.index=Math.max(0,Math.min(maxStart,nextIndex));
  const last=Math.min(pager.count,pager.index+stride);
  number.textContent=last>pager.index+1?`${pager.index+1}–${last} / ${pager.count}`:`${pager.index+1} / ${pager.count}`;
  back.disabled=pager.index===0;forward.disabled=last>=pager.count;
  pager.show(pager.index);
  rememberPosition(true);
  if(step)window.AppControls?.animate(view,[{translate:`${step>0?18:-18}px 0`,opacity:.45},{translate:'0 0',opacity:1}],180);
 }
 let ticket=0;
 async function refresh(){
  const id=++ticket;
  pager=null;
  const restore=pendingRestore;pendingRestore=null;
  const allowSpread=canSpread();
  lastSpreadCapable=allowSpread;
  mode.sync(readMode,allowSpread);
  const currentMode=layout?effectiveMode():'scroll';
  const pages=!!layout&&currentMode!=='scroll';
  const multiItem=order().length>1;
  view.classList.toggle('cp-paged',pages);
  nav.hidden=!pages;
  position.hidden=pages||!multiItem;
  track.hidden=!pages||!multiItem;
  fit.hidden=pages||annotate.hidden;
  if(!layout){
   if(restore?.scrollTop>0)requestAnimationFrame(()=>{if(id===ticket&&!m.signal.aborted){view.scrollTop=restore.scrollTop;syncRail()}});
   else requestAnimationFrame(()=>{if(id===ticket&&!m.signal.aborted)syncRail()});
   return;
  }
  try{
   const result=await layout(currentMode);
   if(id!==ticket||m.signal.aborted)return;
   if(!result){
    if(restore?.scrollTop>0)view.scrollTop=restore.scrollTop;
    requestAnimationFrame(()=>{if(id===ticket&&!m.signal.aborted)syncRail()});
    return;
   }
   // Each image is already its own source. Restoring a former image index
   // here would trigger another source switch when the pedal turns back.
   if((active.id==='text'||active.pdf)&&restore?.hasPager&&Number.isFinite(restore.page)){
    const stride=result.step||1;
    const maxStart=stride===2?Math.max(0,result.count-(result.count%2===0?2:1)):result.count-1;
    const clamped=Math.max(0,Math.min(maxStart,restore.page));
    result.index=stride===2?clamped-(clamped%2):clamped;
   }
   pager=result;turn(0);syncRail();
  }catch(e){if(id===ticket&&!m.signal.aborted)view.replaceChildren(small(e.message))}
 }
 let timer,resizeFrame;
 // Hiding the spread control can rewrap the toolbar and resize the score again.
 const resize=new ResizeObserver(()=>{
  cancelAnimationFrame(resizeFrame);
  resizeFrame=requestAnimationFrame(resizeStage);
 });
 function resizeStage(){
  syncRail();
  const spreadNow=canSpread();
  if(spreadNow!==lastSpreadCapable){
   lastSpreadCapable=spreadNow;
   mode.sync(readMode,spreadNow);
   if(readMode==='spread'){clearTimeout(timer);timer=setTimeout(refresh,120);return}
  }
  if(readMode!=='scroll'&&active?.id==='text'){clearTimeout(timer);timer=setTimeout(refresh,120)}
 }
 resize.observe(view);
 ScoreReader.bindSwipe(view,turn,m.signal);
 view.onclick=e=>{
  if(!pager||getSelection()?.toString())return;
  const box=view.getBoundingClientRect();
  turn(e.clientX<box.left+box.width/2?-1:1);
 };
 function go(to,switched=false){
  const plan=getPlan(),sequence=order();
  if(!sequence.length||!m.d.open)return;
  to=sequence.find(i=>i>=to)??sequence.at(-1);
  const at=sequence.indexOf(to);
  if(item&&!switched)rememberPosition();
  syncStageViews();
  const dir=item&&to!==index?(to>index?1:-1):0;
  index=to;item=resolveItem(plan,plan.items[index],activeViewId());
  m.heading.replaceChildren(itemTitle(item));position.textContent='节目 '+(at+1)+' / '+sequence.length;
  prev.disabled=at===0;next.disabled=at===sequence.length-1;
  const options=sources(item);active=options.find(s=>s.id===item.active)||options[0];
  pendingRestore=savedPos.get(posKey(item,active))||null;
  settings.hidden=item.kind==='cue'||!item.text.trim();
  const select=run(async source=>{
   if(source.id===active.id)return;
   rememberPosition();
   await update({...item,active:source.id});if(index===to)go(to);
  });
  syncSources(sourceButton,options,active,select);
  track.textContent=position.textContent;
  annotate.hidden=active?.pdf===undefined;
  fit.setAttribute('aria-pressed',String(!!item.display.fitPage));
  bar.hidden=!active||item.kind==='cue';
  readerTools.hidden=bar.hidden&&viewSelect.hidden;
  render?.abort();render=new AbortController();view.replaceChildren();view.scrollTop=view.scrollLeft=0;
  view.classList.remove('cp-fit');layout=null;
  try{
   if(bar.hidden)showContent(view,item,active,render.signal,async line=>{
    const cue=item,next={...cue,text:toggleTask(cue.text,line)};
    view.inert=true;
    try{await update(next);if(item===cue)item=next}
    finally{view.inert=false}
   });
   else layout=active.id==='text'?musicReader(view,item,render.signal):fileReader(view,item,active,render.signal,select);
  }catch(e){view.append(small(e.message))}
  refresh();
  persistSessionNow();
  if(dir)window.AppControls?.animate(view,[{translate:`${dir>0?22:-22}px 0`,opacity:.4},{translate:'0 0',opacity:1}],200);
 }
 m.signal.addEventListener('abort',()=>{clearTimeout(saveSessionTimer);resize.disconnect();cancelAnimationFrame(resizeFrame);clearTimeout(timer);render?.abort()});
 document.addEventListener('app-theme-change',()=>{if(item?.display?.highlights?.length&&active?.id==='text')refresh()},{signal:m.signal});
 // Disabling the last Next button can leave keyboard focus on the document body.
 const stageActive=()=>!document.querySelector('md-dialog[open]')&&Array.from(document.querySelectorAll('dialog[open]')).at(-1)===m.d;
 ScoreReader.bindPageKeys(stageActive,step=>{
  if(pager)turn(step);else view.scrollBy({top:view.clientHeight*.9*step});
 },m.signal);
 document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||!stageActive()||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.target.closest?.('app-option-select'))return;
  if(['ArrowLeft','ArrowRight'].includes(e.key)){
   e.preventDefault();move(e.key==='ArrowLeft'?-1:1);
  }
 },{signal:m.signal});
 go(index);
}

export function displayOptions(item,apply,viewName=''){
 const m=modal(viewName?'显示设置 · '+viewName:'显示设置','cp-display-dialog'),d={...item.display};
 if(viewName)m.body.append(small('当前配置仅作用于「'+viewName+'」视角，不影响其他乐器视角。'));
 const layout=choice('排版模板',d.edition||'classic',Object.entries(Jianpu.editions).map(([id,e])=>[id,e.name]),v=>d.edition=v);
 m.body.append(row(grow('排版模板'),layout));
 const switches=[['staff','五线谱'],['flow','自动换行',true],['numbers','小节号'],['rests','合并空小节'],['names','乐器名',true],
  ['rules','段落线',true],['repeats','反复记号配色'],['beats','节拍线'],['fingers','二胡弓指法'],['tuning','二胡定调']];
 const grid=group('cp-toggles');
 // Measure interval stepper (visible when 小节号 is enabled)
 d.interval=Math.max(1,Math.min(100,Math.floor(Number(d.interval)||4)));
 const stepLess=button('−',()=>setIntervalVal(d.interval-1),'icon');stepLess.textContent='−';stepLess.setAttribute('aria-label','减少小节间隔');
 const stepInput=field('',String(d.interval),'number');stepInput.setAttribute('aria-label','小节间隔');stepInput.min='1';stepInput.max='100';stepInput.inputMode='numeric';stepInput.className='cp-interval-input';
 const stepMore=button('+',()=>setIntervalVal(d.interval+1),'icon');stepMore.textContent='+';stepMore.setAttribute('aria-label','增加小节间隔');
 const intervalRow=row(grow(small('小节号间隔（每 N 小节）')),stepLess,stepInput,stepMore);intervalRow.classList.add('cp-interval-row');
 function setIntervalVal(v){
  d.interval=Math.max(1,Math.min(100,Math.floor(Number(v)||4)));
  stepInput.value=String(d.interval);
  stepLess.disabled=d.interval<=1;stepMore.disabled=d.interval>=100;
 }
 stepInput.onchange=()=>setIntervalVal(stepInput.value);
 setIntervalVal(d.interval);
 let parts=[],openingKey=0;
 try{
  const info=scoreFor({...item,display:{...d,hidden:[]}});
  parts=info.parts;
  openingKey=info.lines.find(l=>l.kind==='music')?.keyPc??0;
 }catch{/* Allow correcting display settings for incomplete drafts. */}
 // Erhu tuning selector & erhu part selector
 const tuningOpts=[['auto','自动 · '+ErhuFingering.tuningLabel(ErhuFingering.autoTuning(openingKey),openingKey)],
  ...ErhuFingering.TUNINGS.map(([label,val])=>[val.join(','),ErhuFingering.stringsName(val,openingKey)+' · '+label])];
 const tuningSelect=choice('二胡定弦',d.erhuTuning||'auto',tuningOpts,v=>d.erhuTuning=v);
 const tuningRow=row(grow(small('二胡定弦')),tuningSelect);tuningRow.classList.add('cp-erhu-row');
 const defaultErhu=parts.filter(p=>/二胡/.test(p.name)).map(p=>p.id);
 const erhuPartSet=new Set(Array.isArray(d.erhuParts)&&d.erhuParts.length?d.erhuParts:(defaultErhu.length?defaultErhu:parts.map(p=>p.id)));
 const erhuPartsBox=group('cp-erhu-parts');
 if(parts.length>1){
  erhuPartsBox.append(small('二胡指法适用声部'));
  const chips=group('cp-chip-grid');
  for(const part of parts){
   const chip=node('md-filter-chip');
   const name=part.name===part.id?part.id:`${part.id} · ${part.name}`;
   chip.label=name;chip.title=name;chip.selected=erhuPartSet.has(part.id);
   chip.onclick=()=>setTimeout(()=>{if(chip.selected)erhuPartSet.add(part.id);else erhuPartSet.delete(part.id)},0);
   chips.append(chip);
  }
  erhuPartsBox.append(chips);
 }
 function sync(){
  for(const el of grid.querySelectorAll('[data-numbered]'))el.hidden=!!d.staff;
  intervalRow.hidden=!d.numbers;
  tuningRow.hidden=!!d.staff||(!d.tuning&&!d.fingers);
  erhuPartsBox.hidden=parts.length<2||!!d.staff||!d.fingers;
 }
 for(const [id,name,initial=false] of switches){
  const control=toggle(name,d[id]??initial,value=>{d[id]=value;sync()});
  if(['beats','fingers','tuning'].includes(id))control.dataset.numbered='';
  grid.append(control);
 }
 m.body.append(grid,intervalRow,tuningRow,erhuPartsBox);
 const hidden=new Set(d.hidden);
 const highlights=new Set(Array.isArray(d.highlights)?d.highlights:[]);
 let soloMode=false;
 if(parts.length>1){
  const partHeadCount=small('');
  const soloChip=node('md-filter-chip');soloChip.label='单选';
  const selectAll=button('全选',()=>{soloMode=false;soloChip.selected=false;hidden.clear();syncParts()});
  const partSection=group('cp-part-section',row(grow(node('strong','','显示声部'),partHeadCount),soloChip,selectAll));
  const partGrid=group('cp-part-grid');
  const hlCount=small('');hlCount.className='part-highlight-badge';
  const hlChips=group('cp-hl-grid');
  const hlOnlyWrap=toggle('仅高亮声部显示辅助标记（节拍线、小节号、二胡指法）',!!d.highlightOnly,on=>{d.highlightOnly=on});
  hlOnlyWrap.classList.add('cp-hl-only');
  const hlSection=group('cp-hl-section',row(grow(node('strong','','声部高亮（强调色）')),hlCount),hlChips,hlOnlyWrap);
  const partBoxes=[];
  for(const part of parts){
   const name=part.name===part.id?part.id:`${part.id} · ${part.name}`;
   const wrap=toggle(name,!hidden.has(part.id),(on,box)=>{
    if(soloMode){
     hidden.clear();
     for(const p of parts)if(p.id!==part.id)hidden.add(p.id);
     syncParts();return;
    }
    if(!on&&parts.length-hidden.size<=1){box.checked=true;return}
    if(on)hidden.delete(part.id);else hidden.add(part.id);
    syncParts();
   },true);
   wrap.title=name;wrap.classList.add('cp-part-item');
   partBoxes.push({part,box:wrap.firstElementChild});
   partGrid.append(wrap);
  }
  soloChip.onclick=()=>setTimeout(()=>{soloMode=soloChip.selected;syncParts()},0);
  function syncParts(){
   const visibleCount=parts.filter(p=>!hidden.has(p.id)).length;
   partHeadCount.textContent=` ${visibleCount} / ${parts.length}`;
   selectAll.disabled=visibleCount===parts.length;
   for(const {part,box} of partBoxes){
    box.checked=!hidden.has(part.id);
    box.disabled=!soloMode&&box.checked&&visibleCount===1;
   }
   hlChips.replaceChildren();
   let activeHl=0;
   parts.forEach((part,idx)=>{
    if(hidden.has(part.id))return;
    const chip=node('md-filter-chip','part-highlight-chip');
    const name=part.name===part.id?part.id:`${part.id} · ${part.name}`;
    const role=window.AppTheme?.partHighlight?AppTheme.partHighlight(idx):{surface:`hsl(${((210+idx*137.508)%360).toFixed(2)} 42% 52%)`,ink:'currentColor',dot:'var(--accent)'};
    chip.label=name;chip.title=name;chip.selected=highlights.has(part.id);
    if(chip.selected)activeHl++;
    chip.style.setProperty('--part-hl-surface',role.surface);
    chip.style.setProperty('--part-hl-ink',role.ink);
    chip.style.setProperty('--part-hl-dot',role.dot);
    chip.innerHTML='<svg slot="icon" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="5"/></svg>';
    chip.onclick=()=>setTimeout(()=>{
     if(chip.selected)highlights.add(part.id);else highlights.delete(part.id);
     syncHighlightMeta();
    },0);
    hlChips.append(chip);
   });
   syncHighlightMeta();
  }
  function syncHighlightMeta(){
   const activeHl=parts.filter(p=>!hidden.has(p.id)&&highlights.has(p.id)).length;
   hlCount.textContent='已高亮 '+activeHl;
   hlCount.hidden=!activeHl;
   const sw=hlOnlyWrap.querySelector('md-switch');
   if(sw)sw.disabled=!activeHl;
  }
  partSection.append(partGrid);
  m.body.append(partSection,hlSection);
  syncParts();
 }
 sync();
 m.foot.append(button('应用到本曲',async()=>{
  if(parts.length&&parts.every(p=>hidden.has(p.id)))throw Error('请至少保留一个声部。');
  d.hidden=parts.filter(p=>hidden.has(p.id)).map(p=>p.id);
  d.highlights=parts.filter(p=>!hidden.has(p.id)&&highlights.has(p.id)).map(p=>p.id);
  d.highlightOnly=!!d.highlightOnly&&d.highlights.length>0;
  if(parts.length>1)d.erhuParts=parts.filter(p=>erhuPartSet.has(p.id)).map(p=>p.id);
  await apply({...item,display:d,active:'text'});m.dismiss();
 },'filled'));
}

async function editFile(file){
 const blob=await fileBlob(file);
 const result=await window.editConcertFile(new File([blob],file.name,{type:blob.type}),file.pdf);
 if(!result)return;
 return {...attachment(result),id:file.id,original:file.original||file};
}

export function editItem(original,save,fresh=false,viewName='',items=[]){
 const cue=original.kind==='cue',item={...original,files:original.files.slice(),display:{...original.display},settings:{...original.settings}};
 const m=modal(cue?(item.title||'环节文稿'):((fresh?'添加':'编辑')+'曲目'),cue?'cp-edit cp-cue-dialog':'cp-edit cp-song-dialog');
 if(cue)m.d.dataset.motion='fullscreen';
 const title=cue?null:field('曲名',item.title);
 const text=node('textarea','cp-input');text.spellcheck=false;text.value=item.text;
 text.setAttribute('aria-label',cue?'Markdown 文稿':'排练谱文');if(!cue)text.placeholder='在这里输入或粘贴谱文，也可以只添加 PDF 和图片。';
 const preview=group('cp-view'),left=group('cp-write',text),split=group('cp-split',left,preview);
 const tools=group('cp-tools'),files=group('cp-row cp-song-files');
 let tabs;
 function previewSource(id){
  item.active=id;previewPending=true;
  if(split.dataset.mode==='edit')tabs.querySelector('[data-mode=preview]').click();
  else refresh();
  fileRows();
 }
 let timer,render,dirty=false,previewPending=false;
 function refresh(){
  clearTimeout(timer);timer=null;previewPending=false;
  render?.abort();render=new AbortController();
  const options=sources(item),source=options.find(s=>s.id===item.active)||options[0];
  const scroll=preview.scrollTop;
  const rendered=item.text;
  showContent(preview,item,source,render.signal,line=>{
   if(text.value!==rendered){refresh();return}
   const start=text.selectionStart,end=text.selectionEnd,top=text.scrollTop,position=preview.scrollTop;
   text.value=toggleTask(text.value,line);
   text.setSelectionRange(start,end);text.scrollTop=top;
   dirty=true;item.text=text.value;refresh();
   preview.scrollTop=position;
  });
  if(cue)preview.scrollTop=scroll;
 }
 function manageFiles(){
  const menu=modal('管理附件','cp-file-manager');
  const redraw=()=>{
   menu.body.replaceChildren();
   for(const [i,file] of item.files.entries()){
    const name=listing(file.name,'',()=>{menu.dismiss();previewSource(file.id)},file.pdf?'file':'photo',file.id===item.active);
    const remove=tool('移除附件','remove',async()=>{
     if(!await AppDialogs.confirm({title:'移除附件？',message:file.name,accept:'移除'}))return;
     item.files.splice(i,1);dirty=true;
     if(item.active===file.id)item.active=item.files[i]?.id||item.files.at(-1)?.id||'text';
     refresh();fileRows();
     if(item.files.length)redraw();else menu.dismiss();
    });
    remove.classList.add('cp-danger');
    const restore=file.original&&button('还原',async()=>{
     if(!await AppDialogs.confirm({title:'还原原谱？',message:'此附件的批注将被移除。',accept:'还原'}))return;
     item.files[i]={...file.original,id:file.id};dirty=true;redraw();fileRows();refresh();
    });
    menu.body.append(group('cp-file',name,restore,...movers(item.files,i,next=>{
     item.files=next;dirty=true;redraw();fileRows();
    }),remove));
   }
  };
  redraw();menu.foot.append(button('完成',menu.dismiss,'filled'));
 }
 function fileRows(){
  files.replaceChildren();
  if(cue||!item.files.length)return;
  const options=sources(item),active=options.find(s=>s.id===item.active)||options[0];
  const strip=group('cp-tools cp-source-strip');
  let images=0,pdfs=0;
  for(const source of options){
   const label=source.id==='text'?'谱文':source.pdf?'PDF '+(++pdfs):'图片 '+(++images);
   const tab=button(label,()=>previewSource(source.id),source===active?'filled-tonal':'text');
   tab.title=source.name;tab.setAttribute('aria-pressed',String(source===active));
   strip.append(tab);
  }
  files.append(strip);
  if(active.id!=='text')files.append(tool('手写批注','ink',async()=>{
   const result=await editFile(active);
   if(!result)return;
   item.files[item.files.indexOf(active)]=result;dirty=true;previewSource(active.id);
  }));
  files.append(tool('管理附件','list',manageFiles));
  requestAnimationFrame(()=>{
   const selected=strip.querySelector('[aria-pressed=true]');
   if(!selected||!strip.isConnected)return;
   const box=strip.getBoundingClientRect(),rect=selected.getBoundingClientRect();
   if(rect.right>box.right)strip.scrollLeft+=rect.right-box.right;
  });
 }
 if(!cue){
  const input=node('input');input.type='file';input.multiple=true;input.accept='application/pdf,image/jpeg,image/png,image/webp';input.hidden=true;
  input.onchange=run(async()=>{
   const chosen=Array.from(input.files);input.value='';
   if(!chosen.length)return;
   const added=chosen.map(attachment);
   item.files.push(...added);dirty=true;
   if(!title.value.trim())title.value=chosen[0].name.replace(/\.[^.]+$/,'');
   previewSource(added[0].id);
  });
  const display=()=>displayOptions(item,next=>{Object.assign(item,next);dirty=true;refresh();fileRows()},viewName);
  const add=button('图片 / PDF',()=>input.click(),'outlined','add');
  add.title='添加图片或 PDF';
  const sync=async()=>{
   if(dirty){
    if(!await AppDialogs.confirm({title:'先保存本曲？',message:'同步谱库前需要保存当前排练修改。',accept:'保存并继续'}))return;
    await persist();
   }else m.dismiss();
   await libraryActions(item,save);
  };
  const pitch=()=>{
   const form=modal('转谱设置'),s={...item.settings};
   for(const [key,label,initial,id] of [['key','原谱 1 =','0','songKey'],['octave','中音 1 在','4','tonicOctave'],['shift','音区调整','0','shift'],['spelling','变化音','auto','spelling']]){
    const opts=Array.from(document.getElementById(id).options,o=>[o.value,o.textContent.trim()]);
    form.body.append(row(grow(label),choice(label,s[key]??initial,opts,v=>s[key]=v)));
   }
   form.body.append(small('谱文中的 @key 和 @octave 优先。'));
   form.foot.append(button('应用',()=>{
    item.settings=s;item.active='text';dirty=true;form.dismiss();refresh();fileRows();
   },'filled'));
  };
  const actions=[['转谱设置','pitch',pitch],['显示设置','display',display]];
  if(!fresh)actions.push(['与谱库同步','library',sync]);
  tools.append(input,add);
  for(const [label,symbol,action] of actions){
   const b=button(label,action,'text',symbol);b.title=label;tools.append(b);
  }
  title.label='';title.placeholder='输入曲名';title.classList.add('cp-song-title');
  const pencil=icon('edit');pencil.slot='leading-icon';title.append(pencil);
  const tagButton=button('',()=>editTags(item,items,tags=>{
   item.tags=tags;dirty=true;syncTags();
  }),'text','tag');
  tagButton.setAttribute('aria-label','曲目标签');
  const tagLabel=node('span','cp-ellipsis');tagButton.append(tagLabel);
  function syncTags(){
   tagButton.title=item.tags?.join(' · ')||'曲目标签';
   tagLabel.textContent=item.tags?.length?item.tags[0]+(item.tags.length>1?' +'+(item.tags.length-1):''):'标签';
  }
  syncTags();
  const hint=small('仅保存到本场演出');
  m.heading.parentElement.replaceWith(title,tagButton,grow(),hint);
  m.body.append(split);
  preview.setAttribute('aria-label','乐谱预览');
  tabs=editorTabs(split,()=>{if(!render||previewPending)refresh()},m.signal,true);
  const extra=tool('更多设置','more',()=>{
   const menu=modal('曲目设置');
   for(const [label,symbol,action] of actions){
    menu.body.append(listing(label,'',()=>{menu.dismiss();return action()},symbol));
   }
  });
  extra.className='cp-song-more';tools.append(extra);
  m.body.prepend(group('cp-row cp-song-bar',tabs,tools),files);
  if(item.files.length&&!item.text.trim()&&split.dataset.mode==='edit')tabs.querySelector('[data-mode=preview]').click();
 }else{
  split.classList.add('cp-cue-editor');
  const renameCue=tool('重命名环节','edit',async()=>{
   const next=await AppDialogs.askName(item.title,{title:'重命名环节',label:'环节名称',accept:'确定',maxLength:80});
   if(next&&next!==item.title){item.title=next;m.heading.textContent=next;dirty=true}
  });
  renameCue.classList.add('cp-cue-rename');
  m.heading.parentElement.after(renameCue);
  m.close.before(editorTabs(split,()=>{
   if(previewPending){clearTimeout(timer);refresh()}
  },m.signal));
  left.append(...cueWriting(text,item,m));
  for(const [action,name] of [['undo','撤销'],['redo','重做']]){
   const b=tool(name,action,()=>{text.focus({preventScroll:true});document.execCommand(action)});
   b.className='cp-history';b.onmousedown=e=>e.preventDefault();
   m.close.before(b);
  }
  preview.setAttribute('aria-label','文稿预览');
 }
 function changed(){
  const switchSource=!cue&&item.files.length&&(item.active!=='text'||!!item.text.trim()!==!!text.value.trim());
  dirty=true;item.text=text.value;
  if(switchSource){item.active='text';fileRows()}
  clearTimeout(timer);previewPending=true;
  if(split.dataset.mode!=='edit')timer=setTimeout(refresh,180);
 }
 if(title)title.oninput=()=>dirty=true;
 text.oninput=changed;
 async function persist(){
  if(!cue)item.title=title.value.trim()||ArchiveWorkspace.titleField(text.value)?.name;
  else item.title=(item.title||'').trim()||ArchiveWorkspace.titleField(text.value)?.name;
  if(!item.title){title?.focus();throw Error('请填写名称。')}
  const retained=cue?item.files.filter(f=>!f.ref||text.value.includes(']('+f.ref+')')):item.files;
  await save({...item,text:text.value,files:retained});m.dismiss();
 }
 m.close.onclick=run(async()=>{
  if(!dirty||await AppDialogs.confirm({title:'放弃本次编辑？',message:cue?'尚未保存的环节文稿将被丢弃。':'尚未保存的曲名、标签、谱文和附件修改将被丢弃。',accept:'放弃'}))m.dismiss();
 });
 m.signal.addEventListener('abort',()=>{clearTimeout(timer);render?.abort()});
 if(cue)m.body.append(split);
 const saveButton=button('保存',persist,'filled');
 m.foot.remove();m.close.before(saveButton);
 fileRows();if(cue){previewPending=true;text.focus({preventScroll:true})}else if(fresh)title.focus();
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
// Modified by AI on 2027-01-01 11:55:35
