import {plans,uid,savePlan,song,fromArchive,calendar,savedViewId,saveViewId,viewOf,resolveItem,pruneViewOverrides,applyItemUpdate} from './concert-data.js';
import {planFilters,planTags} from './concert-filters.js';
import {sources} from './concert-score.js';
import {node,group,grow,row,small,icon,button,tool,modal,field,choice,listing,toggle,movers} from './concert-ui.js';
import {stage,editItem,libraryActions,displayOptions,readStageSession,clearStageSession} from './concert-stage.js';

const root=document.getElementById('concertPanel');
let all=[],current=null,loading=false,detail=false,ordering=false,shownPlanId=null,shownDetail=false;
const when=p=>p.start?p.start.replace('T',' '):'时间待定';
const serial=i=>String(i+1).padStart(2,'0');
function currentViewId(){
 if(!current)return '';
 const id=savedViewId(current.id);
 return viewOf(current,id)?id:'';
}
function selectView(id){
 if(!current)return;
 saveViewId(current.id,viewOf(current,id)?id:'');
 render();
}
function summary(item){
 if(item.kind==='cue')return '环节 · Markdown';
 const parts=[];
 if(item.text.trim()){
  parts.push(item.display?.staff?'五线谱':'谱文');
  const hl=item.display?.highlights?.length||0;
  const hidden=item.display?.hidden?.length||0;
  if(hidden)parts.push('已选声部');
  if(hl)parts.push('高亮 '+hl+' 声部');
 }
 const pdfs=item.files.filter(f=>f.pdf).length,imgs=item.files.filter(f=>!f.pdf).length;
 if(pdfs)parts.push(pdfs+' 份 PDF');
 if(imgs)parts.push(imgs+' 张图片');
 return parts.join(' · ')||'待添加乐谱';
}

async function commit(plan,remove=false){
 const saved=await savePlan(plan,remove);
 if(remove||plan.id!==current?.id||plan.items.length<2)ordering=false;
 all=all.filter(p=>p.id!==plan.id);
 if(!remove)all.unshift(saved);
 if(!remove&&!filters.select([saved]).length)filters.reset();
 current=remove?filters.select(all)[0]:saved;detail=!remove;render();
}
function setItems(items){return commit(pruneViewOverrides({...current,items}))}
function update(item,viewId=currentViewId()){
 return commit(applyItemUpdate(current,item,viewId));
}
function perform(index=0,restorePositions=null){
 stage(()=>current,index,changed=>update(changed,currentViewId()),{
  getViewId:currentViewId,
  setViewId:id=>{if(current){saveViewId(current.id,viewOf(current,id)?id:'');render()}}
 },restorePositions);
}
function viewForm(editing=null){
 const m=modal(editing?'重命名视角':'新建声部视角');
 const nameInput=field('视角名称',editing?.name||'');
 nameInput.setAttribute('maxlength','32');
 nameInput.placeholder='例如：二胡、竹笛、古筝、总谱';
 const activeId=currentViewId(),viewsList=current.views||[];
 let copyFrom=activeId||'__default__';
 const sourceOpts=[['__none__','不复制（使用默认）'],['__default__','默认'],...viewsList.map(v=>[v.id,v.name])];
 const sourceSelect=!editing?choice('从已有视角开始',copyFrom,sourceOpts,v=>{copyFrom=v}):null;
 if(sourceSelect)sourceSelect.classList.add('cp-view-source');
 const copyRow=sourceSelect?row(grow(small('初始配置来源')),sourceSelect):null;
 if(copyRow)copyRow.classList.add('cp-view-source-row');
 const message=small(editing?'':'每个视角共用曲目和谱文，独立保存每首歌的声部显示、高亮与排版设置。');
 m.body.append(...[nameInput,copyRow,message].filter(Boolean));
 m.foot.append(grow(),button('取消',m.dismiss),button('保存',async()=>{
  const name=nameInput.value.trim();
  if(!name){message.textContent='请填写视角名称';nameInput.focus();return}
  if(name==='默认'){message.textContent='「默认」为内置视角名，请换一个名称';nameInput.focus();return}
  const views=(current.views||[]).slice();
  if(views.some(v=>v.id!==editing?.id&&v.name===name)){message.textContent='已存在同名视角';nameInput.focus();return}
  if(editing){
   const next=views.map(v=>v.id===editing.id?{...v,name}:v);
   await commit({...current,views:next});
   m.dismiss();return;
  }
  const overrides={};
  if(copyFrom!=='__none__'){
   const srcId=copyFrom==='__default__'?'':copyFrom;
   for(const it of current.items){
    if(it.kind!=='song')continue;
    const resolved=resolveItem(current,it,srcId);
    const ov={display:structuredClone(resolved.display)};
    if(resolved.print!==undefined)ov.print=structuredClone(resolved.print);
    if(resolved.active!==undefined)ov.active=resolved.active;
    overrides[it.id]=ov;
   }
  }
  const created={id:uid(),name,overrides};
  views.push(created);
  saveViewId(current.id,created.id);
  await commit({...current,views});
  m.dismiss();
 },'filled'));
 nameInput.focus();
}
async function deleteView(view){
 if(!await AppDialogs.confirm({title:'删除「'+view.name+'」视角？',message:'仅删除此视角的独立显示与排版设置，曲目和谱文会保留。',accept:'删除'}))return;
 const views=(current.views||[]).filter(v=>v.id!==view.id);
 if(savedViewId(current.id)===view.id)saveViewId(current.id,'');
 const next={...current};
 if(views.length)next.views=views;else delete next.views;
 await commit(next);
}
function empty(title,description,symbol){
 return group('cp-empty',icon(symbol),node('h3','',title),small(description));
}
const results=group('cp-results');
const filters=planFilters(()=>{
 ordering=false;detail=false;
 results.scrollTop=0;render();
});
const create=button('新建计划',()=>planForm(),'filled','add');
const list=group('cp-plans',row(grow(node('h1','','演出计划')),create),filters.el,results);
root.append(list);

let openSwipe=null,planMenu=null;
function closeSwipe(){
 if(!openSwipe)return;
 openSwipe.classList.remove('cp-swiped');
 openSwipe.querySelector('.cp-plan-fg')?.style.removeProperty('transform');
 openSwipe=null;
}
function closePlanMenu(){
 if(!planMenu)return;
 planMenu.cleanup();planMenu=null;
}
function editPlanFromList(p){
 closeSwipe();closePlanMenu();
 current=p;ordering=false;detail=true;render();
 planForm(p);
}
async function deletePlanWithConfirm(p){
 closeSwipe();closePlanMenu();
 if(await AppDialogs.confirm({title:'删除演出计划？',message:'将删除「'+p.title+'」及其所有排练副本和批注。启用演出计划同步后，删除也会同步到其他设备。',accept:'删除'})){
  await commit(p,true);
  return true;
 }
 return false;
}
function openPlanMenu(p,x,y){
 closePlanMenu();closeSwipe();
 const menu=group('cp-context-menu app-popup');
 menu.setAttribute('role','menu');menu.setAttribute('aria-label',p.title+' 操作');
 const editBtn=listing('编辑计划','修改名称、时间与地点',()=>editPlanFromList(p),'edit');
 const delBtn=listing('删除计划','移出演出计划及排练副本',()=>deletePlanWithConfirm(p),'remove');
 delBtn.classList.add('cp-danger');
 menu.append(editBtn,delBtn);
 document.body.append(menu);
 const rect=menu.getBoundingClientRect(),pad=8;
 menu.style.left=Math.max(pad,Math.min(x,window.innerWidth-rect.width-pad))+'px';
 menu.style.top=Math.max(pad,Math.min(y,window.innerHeight-rect.height-pad))+'px';
 const onOutside=e=>{if(!menu.contains(e.target))closePlanMenu()};
 const onKey=e=>{if(e.key==='Escape'){e.preventDefault();closePlanMenu()}};
 const onScroll=()=>closePlanMenu();
 setTimeout(()=>{
  document.addEventListener('pointerdown',onOutside,true);
  document.addEventListener('keydown',onKey,true);
  window.addEventListener('scroll',onScroll,true);
  window.addEventListener('resize',onScroll);
 },0);
 planMenu={
  el:menu,
  cleanup(){
   document.removeEventListener('pointerdown',onOutside,true);
   document.removeEventListener('keydown',onKey,true);
   window.removeEventListener('scroll',onScroll,true);
   window.removeEventListener('resize',onScroll);
   menu.remove();
  }
 };
}
function planRow(p){
 const SWIPE_W=132;
 const wrap=group('cp-plan-swipe');
 const editAct=node('button','cp-swipe-btn cp-swipe-edit','编辑');editAct.type='button';
 editAct.onclick=e=>{e.stopPropagation();editPlanFromList(p)};
 const delAct=node('button','cp-swipe-btn cp-swipe-delete','删除');delAct.type='button';
 delAct.onclick=e=>{e.stopPropagation();deletePlanWithConfirm(p)};
 const tray=group('cp-plan-actions',editAct,delAct);
 let drag=null,wheelAcc=0,wheelTimer=0,swipedAt=0;
 const line=listing(p.title,[when(p),p.place||p.items.length+' 项',...(p.tags||[]).map(t=>'#'+t)].join(' · '),()=>{
  if(Date.now()-swipedAt<280)return;
  if(openSwipe){closeSwipe();return}
  current=p;ordering=false;detail=true;render();root.querySelector('.cp-items').scrollTop=0;
 },'calendar',current===p);
 const more=tool('更多操作','more',e=>{
  e.stopPropagation();
  const box=more.getBoundingClientRect();
  openPlanMenu(p,box.right-200,box.bottom+4);
 });
 more.classList.add('cp-plan-more');
 if(window.Platform?.kind==='android')more.classList.add('cp-more-always');
 const fg=group('cp-plan-fg',line,more);
 wrap.append(tray,fg);
 wrap.oncontextmenu=e=>{e.preventDefault();openPlanMenu(p,e.clientX,e.clientY)};
 // Touch / pointer horizontal swipe left reveals Edit + Delete; macOS trackpad 2-finger swipe works too.
 fg.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button||e.target.closest('.cp-plan-more'))return;
  if(openSwipe&&openSwipe!==wrap)closeSwipe();
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,base:wrap.classList.contains('cp-swiped')?-SWIPE_W:0,dx:0,active:false};
 });
 fg.addEventListener('pointermove',e=>{
  if(!drag||e.pointerId!==drag.id)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(!drag.active){
   if(Math.max(Math.abs(dx),Math.abs(dy))<10)return;
   if(Math.abs(dy)>=Math.abs(dx)){drag=null;return}
   drag.active=true;fg.classList.add('cp-swiping');
   try{fg.setPointerCapture(drag.id)}catch{}
  }
  e.preventDefault();
  drag.dx=Math.max(-SWIPE_W-16,Math.min(0,drag.base+dx));
  fg.style.transform=`translateX(${drag.dx}px)`;
 },{passive:false});
 const endSwipe=e=>{
  if(!drag||e.pointerId!==drag.id)return;
  const d=drag;drag=null;
  if(!d.active)return;
  swipedAt=Date.now();
  fg.classList.remove('cp-swiping');
  try{fg.releasePointerCapture(d.id)}catch{}
  const open=d.dx<-SWIPE_W*0.42;
  fg.style.transform=open?`translateX(${-SWIPE_W}px)`:'';
  wrap.classList.toggle('cp-swiped',open);
  openSwipe=open?wrap:null;
 };
 fg.addEventListener('pointerup',endSwipe);
 fg.addEventListener('pointercancel',endSwipe);
 wrap.addEventListener('wheel',e=>{
  if(Math.abs(e.deltaX)<=Math.abs(e.deltaY)||Math.abs(e.deltaX)<4)return;
  e.preventDefault();
  if(openSwipe&&openSwipe!==wrap)closeSwipe();
  wheelAcc+=e.deltaX;
  clearTimeout(wheelTimer);
  wheelTimer=setTimeout(()=>{wheelAcc=0},240);
  if(wheelAcc>26&&!wrap.classList.contains('cp-swiped')){
   fg.style.transform=`translateX(${-SWIPE_W}px)`;
   wrap.classList.add('cp-swiped');openSwipe=wrap;wheelAcc=0;
  }else if(wheelAcc<-26&&wrap.classList.contains('cp-swiped')){
   closeSwipe();wheelAcc=0;
  }
 },{passive:false});
 return wrap;
}
document.addEventListener('pointerdown',e=>{
 if(openSwipe&&!openSwipe.contains(e.target))closeSwipe();
},{passive:true});

function render(){
 filters.updateTags(all);
 const matches=filters.select(all);
 const selected=matches.includes(current);
 if(!selected){current=matches[0];detail=false;ordering=false}
 const scroll=selected?root.querySelector('.cp-items')?.scrollTop||0:0;
 const listScroll=results.scrollTop;
 filters.el.hidden=!all.length;
 closeSwipe();closePlanMenu();
 results.replaceChildren();
 for(const p of matches)results.append(planRow(p));
 results.scrollTop=listScroll;
 root.querySelector('.cp-main')?.remove();
 root.classList.toggle('cp-first',!all.length);
 root.classList.toggle('cp-detail',!!current&&detail);
 const planChanged=current?.id!==shownPlanId,detailChanged=(!!current&&detail)!==shownDetail;
 shownPlanId=current?.id||null;shownDetail=!!current&&detail;
 if(!current){
  if(!all.length)results.append(empty('安排一场演出','从谱库选曲，或直接添加图片、PDF 和串场文稿。','music'));
  else{
   const blank=empty('没有匹配的计划','试试其他关键词或时间范围。','search');
   blank.append(button('清空筛选',()=>{filters.reset();render()},'text'));
   results.append(blank);
   root.append(group('cp-main',empty('未选择演出','调整筛选条件，或新建一场演出。','calendar')));
  }
  return;
 }
 const main=group('cp-main');
 const back=tool('全部计划','back',()=>{ordering=false;detail=false;render()});back.classList.add('cp-mobile');
 const title=node('h2','cp-ellipsis',current.title);title.title=current.title;
 const info=grow(title,small([when(current),current.end?('至 '+(current.end.slice(0,10)===current.start.slice(0,10)?current.end.slice(11):when({start:current.end}))):'',current.place].filter(Boolean).join('  ')));
 const settings=tool('编辑计划','edit',()=>planForm(current));
 const date=tool('添加到系统日历','calendar',async()=>{
  if(!current.start)return planForm(current,true);
  await calendar(current);
 });
 const arrange=button(ordering?'完成':'排序',()=>{ordering=!ordering;render()},ordering?'filled':'text');
 const output=button('导出 PDF',exportDialog,'outlined','save');
 output.title='导出整场 PDF';output.className='cp-export-button';
 const play=button('开始演出',()=>perform(),'filled','play');
 const actions=group('cp-row cp-actions',output,play);
 for(const b of actions.children)b.disabled=!current.items.length;
 const metaTools=group('cp-row cp-meta-tools',date,settings);
 const hero=group('cp-hero',group('cp-hero-top',row(back,info,metaTools),actions));
 if(current.tags?.length){
  const tags=group('cp-tags cp-plan-tags');
  for(const label of current.tags)tags.append(node('span','',label));
  hero.append(tags);
 }
 if(current.notes)hero.append(node('p','cp-note',current.notes));
 const activeId=currentViewId(),activeView=viewOf(current,activeId);
 const views=current.views||[];
 const profileChips=group('cp-profile-chips');
 const defChip=node('md-filter-chip');
 defChip.label='默认';defChip.selected=!activeId;
 defChip.onclick=()=>setTimeout(()=>selectView(''),0);
 profileChips.append(defChip);
 for(const v of views){
  const chip=node('md-filter-chip');
  chip.label=v.name;chip.title=v.name;chip.selected=activeId===v.id;
  chip.onclick=()=>setTimeout(()=>selectView(v.id),0);
  profileChips.append(chip);
 }
 const addViewBtn=button('添加视角',()=>viewForm(),'text','add');
 addViewBtn.className='cp-add-view';
 const viewTools=group('cp-profile-tools',addViewBtn);
 if(activeView){
  const renameBtn=tool('重命名视角','edit',()=>viewForm(activeView));
  const delViewBtn=tool('删除视角','remove',()=>deleteView(activeView));
  delViewBtn.classList.add('cp-danger');
  viewTools.append(renameBtn,delViewBtn);
 }
 const profileBar=group('cp-profile-bar',row(profileChips,viewTools));
 const songs=current.items.filter(i=>i.kind==='song').length;
 const cues=current.items.length-songs;
 const countText=cues?`${songs} 曲 · ${cues} 环节`:`${songs} 曲`;
 const setlistTools=group('cp-tools',
  current.items.length>1&&arrange,
  !ordering&&button('添加环节',addCueForm,'outlined','cue'),
  !ordering&&button('添加曲目',addSong,'filled-tonal','add')
 );
 const setlistBar=group('cp-setlist-bar',row(grow(node('strong','','节目单'),node('span','cp-count-pill',countText)),setlistTools));
 const items=group('cp-items');
 if(!current.items.length)items.append(empty('还没有节目','可以先加入曲目，再用环节安排开场和串词。','list'));
 current.items.forEach((item,i)=>{
  const resolved=resolveItem(current,item,activeId);
  const number=node('b','cp-number',serial(i));
  const line=listing(resolved.title,summary(resolved),()=>perform(i),number);
  const more=tool('更多操作','more',()=>itemActions(i));
  const controls=ordering?movers(current.items,i,async next=>{
   const prevIndex=i;
   await setItems(next);
   const position=next.indexOf(item);
   const moved=root.querySelectorAll('.cp-entry')[position];
   moved?.scrollIntoView({block:'nearest'});
   if(moved&&position!==prevIndex)window.AppControls?.animate(moved,[{translate:`0 ${position<prevIndex?14:-14}px`,opacity:.7},{translate:'0 0',opacity:1}],170);
  }):[
   item.kind==='song'&&item.text.trim()&&tool('显示设置','display',()=>displayOptions(resolved,changed=>update(changed,activeId),activeView?.name||'')),
   tool('编辑'+(item.kind==='cue'?'环节':'曲目'),'edit',()=>editItem(resolved,changed=>update(changed,activeId),false,activeView?.name||'')),
   more
  ].filter(Boolean);
  const entry=group('cp-entry',line,...controls);
  if(item.kind==='cue')entry.classList.add('cp-cue');
  entry.dataset.index=String(i);
  items.append(entry);
 });
 if(current.items.length>1)bindSetlistDrag(items);
 main.append(hero,profileBar,setlistBar,items);root.append(main);items.scrollTop=scroll;
 if(detailChanged&&window.innerWidth<900){
  window.AppControls?.animate(detail?main:list,[{translate:`${detail?20:-20}px 0`,opacity:.35},{translate:'0 0',opacity:1}],210);
 }else if(planChanged&&!root.hidden){
  window.AppControls?.animate(main,[{translate:'0 8px',opacity:0},{translate:'0 0',opacity:1}],200);
 }
}

function bindSetlistDrag(container){
 let pressTimer=0,drag=null,suppressClick=false;
 container.addEventListener('click',e=>{
  if(suppressClick){suppressClick=false;e.preventDefault();e.stopImmediatePropagation()}
 },true);
 container.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button||e.target.closest('md-icon-button,md-text-button,md-filled-button,md-outlined-button'))return;
  const entry=e.target.closest('.cp-entry');
  if(!entry||!container.contains(entry))return;
  const startX=e.clientX,startY=e.clientY,pointerId=e.pointerId;
  const rows=[...container.querySelectorAll(':scope > .cp-entry')];
  const from=rows.indexOf(entry);
  if(from<0||rows.length<2)return;
  const clearPress=()=>{clearTimeout(pressTimer);pressTimer=0};
  const cancelBeforeDrag=ev=>{
   if(ev.pointerId!==pointerId)return;
   if(Math.hypot(ev.clientX-startX,ev.clientY-startY)>8){clearPress();cleanupWait()}
  };
  const endBeforeDrag=ev=>{if(ev.pointerId===pointerId){clearPress();cleanupWait()}};
  const cleanupWait=()=>{
   window.removeEventListener('pointermove',cancelBeforeDrag);
   window.removeEventListener('pointerup',endBeforeDrag);
   window.removeEventListener('pointercancel',endBeforeDrag);
  };
  window.addEventListener('pointermove',cancelBeforeDrag);
  window.addEventListener('pointerup',endBeforeDrag);
  window.addEventListener('pointercancel',endBeforeDrag);
  pressTimer=setTimeout(()=>{
   cleanupWait();
   const rects=rows.map(r=>r.getBoundingClientRect());
   const stepH=rects[from].height+4;
   drag={pointerId,entry,rows,rects,from,to:from,startY,stepH};
   navigator.vibrate?.(12);
   container.classList.add('cp-reordering');
   entry.classList.add('cp-dragging');
   try{entry.setPointerCapture(pointerId)}catch{}
  },260);
 });
 container.addEventListener('pointermove',e=>{
  if(!drag||e.pointerId!==drag.pointerId)return;
  e.preventDefault();
  const dy=e.clientY-drag.startY;
  drag.entry.style.transform=`translateY(${dy}px) scale(1.015)`;
  const center=drag.rects[drag.from].top+drag.rects[drag.from].height/2+dy;
  let target=drag.from;
  for(let i=0;i<drag.rects.length;i++){
   const mid=drag.rects[i].top+drag.rects[i].height/2;
   if(i<drag.from&&center<mid){target=i;break}
   if(i>drag.from&&center>mid)target=i;
  }
  drag.to=target;
  for(let i=0;i<drag.rows.length;i++){
   if(i===drag.from)continue;
   let shift=0;
   if(drag.from<target&&i>drag.from&&i<=target)shift=-drag.stepH;
   else if(drag.from>target&&i>=target&&i<drag.from)shift=drag.stepH;
   drag.rows[i].style.transform=shift?`translateY(${shift}px)`:'';
  }
 },{passive:false});
 const finishDrag=e=>{
  if(!drag||e.pointerId!==drag.pointerId)return;
  const {entry,rows,from,to,pointerId}=drag;
  drag=null;suppressClick=true;
  setTimeout(()=>{suppressClick=false},80);
  container.classList.remove('cp-reordering');
  entry.classList.remove('cp-dragging');
  try{entry.releasePointerCapture(pointerId)}catch{}
  for(const r of rows)r.style.transform='';
  if(to!==from&&current){
   const next=current.items.slice();
   next.splice(to,0,...next.splice(from,1));
   setItems(next).catch(err=>AppDialogs.notice(err.message||String(err),'调整顺序失败'));
  }
 };
 container.addEventListener('pointerup',finishDrag);
 container.addEventListener('pointercancel',finishDrag);
}

function itemActions(index){
 const item=current.items[index],m=modal(item.title);
 m.body.append(listing('调整顺序','在节目单中上下移动曲目和环节',()=>{ordering=true;m.dismiss();render()},'list'));
 if(item.kind==='song')m.body.append(listing('与谱库同步','合并、覆盖或另存排练谱文',()=>{m.dismiss();return libraryActions(item,update)},'library'));
 m.body.append(listing('从这里开始演出',summary(item),()=>{m.dismiss();perform(index)},'play'));
 const del=button('移除',async()=>{
  if(await AppDialogs.confirm({title:'移出节目单？',message:'将删除「'+item.title+'」的排练副本和本地附件，谱库原件会保留。',accept:'移除'})){
   await setItems(current.items.filter(i=>i!==item));m.dismiss();
  }
 },'text','remove');
 del.classList.add('cp-danger');m.foot.append(del,button('完成',m.dismiss,'filled'));
}

function planForm(plan,sync=false){
 const m=modal(plan?'编辑计划':'新建演出计划');
 const title=field('计划名称',plan?.title),place=field('地点',plan?.place),notes=field('备注',plan?.notes,'textarea');
 function dateField(label,value){
  const input=node('input');input.type='datetime-local';input.value=value||'';input.setAttribute('aria-label',label);
  return input;
 }
 const start=dateField('开始时间',plan?.start),end=dateField('结束时间',plan?.end);
 const tags=planTags(all,plan);
 const message=small(sync?'先填写开始时间，再添加到日历。':'');
 m.body.append(title,group('cp-dates',group('',small('开始时间'),start),group('',small('结束时间'),end)),place,tags.el,notes,message);
 if(plan){
  const del=tool('删除计划','remove',async()=>{
   if(await deletePlanWithConfirm(plan))m.dismiss();
  });del.classList.add('cp-danger');m.foot.append(del);
 }
 m.foot.append(grow(),button('取消',m.dismiss),button(sync?'保存并添加到日历':'保存',async()=>{
  if(!title.value.trim()){message.textContent='请填写计划名称';title.focus();return}
  if((sync||end.value)&&!start.value){message.textContent='请填写开始时间';start.focus();return}
  if(end.value&&Date.parse(end.value)<=Date.parse(start.value)){message.textContent='结束时间应晚于开始时间';return}
  const next={...plan,tags:tags.value(),id:plan?.id||uid(),items:plan?.items||[],title:title.value.trim(),place:place.value.trim(),notes:notes.value.trim(),start:start.value,end:end.value};
  await commit(next);m.dismiss();if(sync)await calendar(next);
 },'filled'));
 title.focus();
}

function addCueForm(){
 const m=modal('添加环节');
 const title=field('环节名称','');
 title.setAttribute('maxlength','80');
 title.placeholder='例如：开场串词、换场提示、返场介绍';
 const message=small('填写环节名称后将进入全屏文稿编辑界面。');
 m.body.append(title,message);
 const submit=async()=>{
  const name=title.value.trim();
  if(!name){message.textContent='请填写环节名称';title.focus();return}
  const created={...song(),kind:'cue',title:name};
  await update(created);
  m.dismiss();
  const saved=current.items.find(i=>i.id===created.id)||created;
  editItem(saved,changed=>update(changed),false);
 };
 title.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();submit()}};
 m.foot.append(grow(),button('取消',m.dismiss),button('创建并编辑',submit,'filled'));
 title.focus();
}
function addSong(){
 const m=modal('添加曲目','cp-add-song');
 m.body.append(
  listing('从谱库选择','可多选，按勾选顺序加入节目单',()=>{m.dismiss();return pickArchive()},'library'),
  listing('新建曲目','输入谱文，或直接添加图片、PDF',()=>{m.dismiss();editItem(song(),update,true)},'music')
 );
}

async function pickArchive(){
 const m=modal('从谱库选择'),search=field('搜索曲名'),list=group('cp-pick'),selected=new Set();
 const add=button('加入节目单',async()=>{
  const items=await Promise.all([...selected].map(fromArchive));
  if(m.signal.aborted)return;
  await setItems(current.items.concat(items));m.dismiss();
 },'filled');
 add.disabled=true;
 m.body.append(search,list);m.foot.append(grow(small('按勾选顺序加入独立副本')),add);
 const records=await ScoreLibrary.records();
 function show(){
  list.replaceChildren();
  for(const r of records.filter(r=>r.title.toLowerCase().includes(search.value.trim().toLowerCase()))){
   list.append(toggle(r.title,selected.has(r),checked=>{
    if(checked)selected.add(r);else selected.delete(r);
    add.disabled=!selected.size;add.textContent=selected.size?'加入 '+selected.size+' 曲':'加入节目单';
   },true));
  }
  if(!list.childElementCount)list.append(small(records.length?'没有匹配的曲目':'谱库中还没有曲目，可先添加空白曲目。'));
 }
 search.oninput=show;show();
}

function exportDialog(){
 const m=modal('导出整场 PDF','cp-export');
 let exportViewId=currentViewId(),choices=[];
 const views=current.views||[];
 const checkedMap=new Map();
 const keyOf=(item,src)=>item.id+':'+src.id;
 const status=small(''),allBtn=button('全选',()=>selectAll(true)),clearBtn=button('清空',()=>selectAll(false));
 const viewLabel=()=>viewOf(current,exportViewId)?.name||'';
 const listBox=group('cp-export-list');
 const viewBar=group('cp-export-views');
 const save=button('导出 PDF',async()=>{
  m.body.inert=true;save.disabled=true;if(saveAll)saveAll.disabled=true;
  try{
   const {exportPlan}=await import('./concert-export.js');
   const count=await exportPlan(current,choices.filter(c=>c.box.checked),text=>status.textContent=text,m.signal,viewLabel());
   status.textContent=count?'共 '+count+' 页 · '+(Platform.kind==='android'?'请在系统窗口确认保存':'已导出 PDF'):'已取消保存';
  }catch(e){status.textContent='导出失败 · '+e.message}
  finally{m.body.inert=false;sync()}
 },'filled','save');
 const saveAll=views.length?button('导出全部视角',async()=>{
  m.body.inert=true;save.disabled=true;saveAll.disabled=true;
  try{
   const {exportPlan}=await import('./concert-export.js');
   const targets=[{id:'',name:'默认'},...views.map(v=>({id:v.id,name:v.name}))];
   let done=0,totalPages=0;
   for(const [idx,t] of targets.entries()){
    const picked=[];
    for(const item of current.items){
     const resolved=resolveItem(current,item,t.id);
     for(const src of sources(resolved)){
      if(checkedMap.get(keyOf(item,src))!==false)picked.push({item:resolved,source:src});
     }
    }
    if(!picked.length)continue;
    const count=await exportPlan(current,picked,text=>status.textContent=`[${idx+1}/${targets.length} ${t.name}] `+text,m.signal,t.name);
    if(count){done++;totalPages+=count}
   }
   status.textContent=done?`已导出 ${done} 个视角（共 ${totalPages} 页）`:'已取消保存';
  }catch(e){status.textContent='导出失败 · '+e.message}
  finally{m.body.inert=false;sync()}
 },'outlined'):null;
 function sync(){
  const count=choices.filter(c=>c.box.checked).length;
  save.disabled=!count;
  if(saveAll)saveAll.disabled=!count;
  const vn=viewLabel();
  status.textContent=(vn?`视角「${vn}」· `:'')+'已选 '+count+' 份';
 }
 function selectAll(on){
  for(const c of choices){c.box.checked=on;checkedMap.set(keyOf(c.item,c.source),on)}
  sync();
 }
 function renderViewBar(){
  viewBar.replaceChildren();
  if(!views.length){viewBar.hidden=true;return}
  viewBar.hidden=false;
  const chips=group('cp-profile-chips');
  for(const [id,label] of [['','默认'],...views.map(v=>[v.id,v.name])]){
   const chip=node('md-filter-chip');
   chip.label=label;chip.selected=exportViewId===id;
   chip.onclick=()=>setTimeout(()=>{if(exportViewId!==id){exportViewId=id;renderViewBar();renderItems()}},0);
   chips.append(chip);
  }
  viewBar.append(row(small('导出视角'),chips));
 }
 function renderItems(){
  choices=[];listBox.replaceChildren();
  current.items.forEach((rawItem,i)=>{
   const item=resolveItem(current,rawItem,exportViewId);
   const set=group('cp-set',node('strong','',serial(i)+'　'+item.title));
   for(const source of sources(item)){
    const k=keyOf(item,source);
    const checked=checkedMap.has(k)?checkedMap.get(k):true;
    const wrap=toggle(source.id==='text'?source.name+' · 谱文':source.name,checked,on=>{checkedMap.set(k,on);sync()},true);
    const entry={item,source,box:wrap.firstElementChild};
    choices.push(entry);
    if(source.id!=='text'){set.append(wrap);continue}
    const style=button(item.print?'已排版':'排版',async()=>{
     const {songPrintDialog}=await import('./concert-export.js');
     songPrintDialog(entry.item,async print=>{
      const next={...entry.item,print};
      await update(next,exportViewId);
      entry.item=next;style.textContent='已排版';
      wrap.lastElementChild.textContent=(print.marks.staff?'五线谱':'简谱')+' · 谱文';
     });
    },'filled-tonal');
    style.setAttribute('aria-label','排版 · '+item.title);
    if(item.print)wrap.lastElementChild.textContent=(item.print.marks.staff?'五线谱':'简谱')+' · 谱文';
    set.append(row(grow(wrap),style));
   }
   if(set.children.length===1)set.append(small('暂无可导出的内容'));
   listBox.append(set);
  });
  sync();
 }
 m.body.append(viewBar,row(grow(small('按节目单顺序拼接，可多选。')),allBtn,clearBtn),listBox);
 status.setAttribute('role','status');m.foot.append(...[grow(status),saveAll,save].filter(Boolean));
 renderViewBar();renderItems();
}
async function load(){
 if(root.hidden||loading)return;
 loading=true;
 try{
  all=await plans();
  if(!root.contains(list))root.replaceChildren(list);
  const selected=all.find(p=>p.id===current?.id);
  if(!selected)detail=false;
  current=selected||all[0];render();
 }
 catch(e){loading=false;root.replaceChildren(small('读取计划失败 · '+e.message),button('重试',load))}
}
window.addEventListener('concert-sync',()=>{
 ordering=false;loading=false;
 load();
});
new MutationObserver(load).observe(root,{attributes:true,attributeFilter:['hidden']});
let resumeChecked=false;
async function checkInterruptedStage(){
 if(resumeChecked)return;
 resumeChecked=true;
 const session=readStageSession();
 if(!session?.planId)return;
 try{
  const savedPlans=await plans();
  const plan=savedPlans.find(p=>p.id===session.planId);
  if(!plan||!plan.items.length){clearStageSession();return}
  const idx=Math.max(0,Math.min(plan.items.length-1,Number(session.index)||0));
  const itemTitle=plan.items[idx]?.title||'未命名节目';
  const ok=await AppDialogs.confirm({
   title:'恢复上次演出？',
   message:`检测到上次演出「${plan.title}」（第 ${idx+1} / ${plan.items.length} 项：${itemTitle}）未正常退出，是否快速恢复到上次的位置？`,
   accept:'快速恢复'
  });
  if(!ok){clearStageSession();return}
  if(session.viewId&&viewOf(plan,session.viewId))saveViewId(plan.id,session.viewId);
  all=savedPlans;current=plan;detail=true;
  window.showTab?.('concert');
  if(!root.contains(list))root.replaceChildren(list);
  render();
  perform(idx,session.positions||null);
 }catch{clearStageSession()}
}
load();
setTimeout(checkInterruptedStage,220);
// Modified by AI on 2026-12-28 18:16:00
