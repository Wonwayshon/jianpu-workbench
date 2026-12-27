import {plans,uid,savePlan,song,fromArchive,calendar} from './concert-data.js';
import {sources} from './concert-score.js';
import {node,group,grow,row,small,icon,button,tool,modal,field,listing,toggle,movers} from './concert-ui.js';
import {stage,editItem,libraryActions} from './concert-stage.js';

const root=document.getElementById('concertPanel');
let all=[],current=null,loading=false,detail=false,ordering=false;
const when=p=>p.start?p.start.replace('T',' '):'时间待定';
const serial=i=>String(i+1).padStart(2,'0');
const summary=item=>item.kind==='cue'?'环节 · Markdown':[
 item.text.trim()?'谱文':'',item.files.filter(f=>f.pdf).length?item.files.filter(f=>f.pdf).length+' 份 PDF':'',
 item.files.filter(f=>!f.pdf).length?item.files.filter(f=>!f.pdf).length+' 张图片':''
].filter(Boolean).join(' · ')||'待添加乐谱';

async function commit(plan,remove=false){
 const saved=await savePlan(plan,remove);
 if(remove||plan.id!==current?.id||plan.items.length<2)ordering=false;
 all=all.filter(p=>p.id!==plan.id);
 if(!remove)all.unshift(saved);
 current=all[0];detail=!!current;render();
}
function setItems(items){return commit({...current,items})}
function update(item){
 const items=current.items.slice(),index=items.findIndex(other=>other.id===item.id);
 if(index<0)items.push(item);else items[index]=item;
 return setItems(items);
}
function perform(index=0){
 stage(()=>current,index,update);
}
function empty(title,description,symbol){
 return group('cp-empty',icon(symbol),node('h3','',title),small(description));
}
function render(){
 const scroll=root.querySelector('.cp-items')?.scrollTop||0;
 const create=button('新建计划',()=>planForm(),'filled','add');
 const head=row(grow(node('h1','','演出计划')),create);
 const list=group('cp-plans',head);
 for(const p of all){
  list.append(listing(p.title,when(p)+' · '+p.items.length+' 项',()=>{
   current=p;ordering=false;detail=true;render();root.querySelector('.cp-items').scrollTop=0;
  },'calendar',current===p));
 }
 const main=group('cp-main');
 root.classList.toggle('cp-detail',!!current&&detail);
 if(!current){
  const blank=empty('安排一场演出','从谱库选曲，或直接添加图片、PDF 和串场文稿。','music');
  list.append(blank);root.replaceChildren(list);root.classList.add('cp-first');return;
 }
 root.classList.remove('cp-first');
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
 const play=button('演奏',()=>perform(),'filled','play');
 const actions=group('cp-row cp-actions',current.items.length>1&&arrange,output,play);
 for(const b of actions.children)b.disabled=!current.items.length;
 const hero=group('cp-hero',row(back,info,date,settings));
 if(current.notes)hero.append(node('p','cp-note',current.notes));
 const songs=current.items.filter(i=>i.kind==='song').length;
 hero.append(row(grow(node('strong','','节目单'),small(' '+songs+' 曲 · '+(current.items.length-songs)+' 环节')),actions));
 const tools=group('cp-tools',button('从谱库导入',pickArchive,'filled-tonal','library'),
  button('添加曲目',()=>editItem(song(),update,true),'outlined','add'),
  button('添加环节',()=>editItem({...song(),kind:'cue'},update,true),'outlined','cue'));
 const items=group('cp-items');
 if(!current.items.length)items.append(empty('还没有节目','可以先加入曲目，再用环节安排开场和串词。','list'));
 current.items.forEach((item,i)=>{
  const number=node('b','cp-number',serial(i));
  const line=listing(item.title,summary(item),()=>perform(i),number);
  const more=tool('更多操作','more',()=>itemActions(i));
  const controls=ordering?movers(current.items,i,async next=>{
   await setItems(next);
   const position=next.indexOf(item);
   root.querySelectorAll('.cp-entry')[position]?.scrollIntoView({block:'nearest'});
  }):[tool('编辑'+(item.kind==='cue'?'环节':'曲目'),'edit',()=>editItem(item,update)),more];
  const entry=group('cp-entry',line,...controls);
  if(item.kind==='cue')entry.classList.add('cp-cue');
  items.append(entry);
 });
 tools.hidden=ordering;main.append(hero,tools,items);root.replaceChildren(list,main);items.scrollTop=scroll;
}

function itemActions(index){
 const item=current.items[index],m=modal(item.title);
 m.body.append(listing('调整顺序','在节目单中上下移动曲目和环节',()=>{ordering=true;m.dismiss();render()},'list'));
 if(item.kind==='song')m.body.append(listing('与谱库同步','合并、覆盖或另存排练谱文',()=>{m.dismiss();return libraryActions(item,update)},'library'));
 m.body.append(listing('从这里演奏',summary(item),()=>{m.dismiss();perform(index)},'play'));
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
 const message=small(sync?'先填写开始时间，再添加到日历。':'');
 m.body.append(title,group('cp-dates',group('',small('开始时间'),start),group('',small('结束时间'),end)),place,notes,message);
 if(plan){
  const del=tool('删除计划','remove',async()=>{
   if(await AppDialogs.confirm({title:'删除演出计划？',message:'将永久删除「'+plan.title+'」及其所有排练副本和批注。',accept:'删除'})){
    await commit(plan,true);m.dismiss();
   }
  });del.classList.add('cp-danger');m.foot.append(del);
 }
 m.foot.append(grow(),button('取消',m.dismiss),button(sync?'保存并添加到日历':'保存',async()=>{
  if(!title.value.trim()){message.textContent='请填写计划名称';title.focus();return}
  if((sync||end.value)&&!start.value){message.textContent='请填写开始时间';start.focus();return}
  if(end.value&&Date.parse(end.value)<=Date.parse(start.value)){message.textContent='结束时间应晚于开始时间';return}
  const next={...plan,id:plan?.id||uid(),items:plan?.items||[],title:title.value.trim(),place:place.value.trim(),notes:notes.value.trim(),start:start.value,end:end.value};
  await commit(next);m.dismiss();if(sync)await calendar(next);
 },'filled'));
 title.focus();
}

async function pickArchive(){
 const m=modal('从谱库导入'),search=field('搜索曲名'),list=group('cp-pick'),selected=new Set();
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
 const m=modal('导出整场 PDF','cp-export'),choices=[];
 const status=small(''),all=button('全选',()=>selectAll(true)),clear=button('清空',()=>selectAll(false));
 const save=button('导出 PDF',async()=>{
  m.body.inert=true;save.disabled=true;
  try{
   const {exportPlan}=await import('./concert-export.js');
   const count=await exportPlan(current,choices.filter(c=>c.box.checked),text=>status.textContent=text,m.signal);
   status.textContent=count?'共 '+count+' 页 · '+(Platform.kind==='android'?'请在系统窗口确认保存':'已导出 PDF'):'已取消保存';
  }catch(e){status.textContent='导出失败 · '+e.message}
  finally{m.body.inert=false;save.disabled=false}
 },'filled','save');
 function sync(){
  const count=choices.filter(c=>c.box.checked).length;
  save.disabled=!count;status.textContent='已选 '+count+' 份';
 }
 function selectAll(on){for(const c of choices)c.box.checked=on;sync()}
 m.body.append(row(grow(small('按节目单顺序拼接，可多选。')),all,clear));
 current.items.forEach((item,i)=>{
  const set=group('cp-set',node('strong','',serial(i)+'　'+item.title));
  for(const source of sources(item)){
   const wrap=toggle(source.id==='text'?source.name+' · 谱文':source.name,true,sync,true);
   choices.push({item,source,box:wrap.firstElementChild});set.append(wrap);
  }
  if(set.children.length===1)set.append(small('暂无可导出的内容'));
  m.body.append(set);
 });
 status.setAttribute('role','status');m.foot.append(grow(status),save);sync();
}
async function load(){
 if(root.hidden||loading)return;
 loading=true;
 try{all=await plans();current=all[0];render()}
 catch(e){loading=false;root.replaceChildren(small('读取计划失败 · '+e.message),button('重试',load))}
}
new MutationObserver(load).observe(root,{attributes:true,attributeFilter:['hidden']});
load();
// Modified by AI on 2026-12-27 19:07:24
