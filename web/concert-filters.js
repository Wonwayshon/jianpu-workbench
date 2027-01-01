import {node,group,grow,row,small,icon,button,tool,modal,field} from './concert-ui.js';

const ranges={all:'全部时间',today:'今天',week:'未来 7 天',month:'本月',past:'已结束',pending:'时间待定'};
const normalize=value=>value.normalize('NFKC').toLocaleLowerCase();

function inRange(filter){
 const {range}=filter;
 if(range==='all')return ()=>true;
 if(range==='pending')return p=>!p.start;
 const now=new Date();
 if(range==='past')return p=>!!p.start&&Date.parse(p.end||p.start)<now;
 const day=offset=>+new Date(now.getFullYear(),now.getMonth(),now.getDate()+offset);
 const month=offset=>+new Date(now.getFullYear(),now.getMonth()+offset,1);
 const [from,to]=range==='custom'?ArchiveBrowser.dateBounds(filter,now):
  range==='month'?[month(0),month(1)]:[day(0),day(range==='week'?7:1)];
 // An overnight performance belongs to both days, except when it ends exactly at midnight.
 return p=>!!p.start&&Date.parse(p.start)<to&&(p.end?Date.parse(p.end)>from:Date.parse(p.start)>=from);
}

function timeDialog(filter,apply){
 const m=modal('按演出时间筛选','cp-time-dialog');
 const choose=next=>{m.dismiss();apply(next)};
 const options=group('cp-presets');
 for(const [range,name] of Object.entries(ranges)){
  const selected=range===filter.range;
  const b=button(name,()=>choose({range}),selected?'filled':'outlined');
  b.setAttribute('aria-pressed',String(selected));
  options.append(b);
 }
 function date(label,value){
  const input=node('input');input.type='date';input.value=value||'';
  input.setAttribute('aria-label',label);
  return input;
 }
 const from=date('开始日期',filter.from),to=date('结束日期',filter.to);
 const error=node('small','error');error.setAttribute('role','alert');error.hidden=true;
 m.body.append(options,node('strong','','自定义日期'),group('cp-dates',
  group('',small('开始日期'),from),group('',small('结束日期'),to)),error);
 m.foot.append(button('取消',m.dismiss),button('应用日期',()=>{
  const next={range:'custom',from:from.value,to:to.value};
  try{
   if(!next.from&&!next.to)throw Error('请选择开始或结束日期。');
   inRange(next);
  }catch(e){error.textContent=e.message;error.hidden=false;return}
  choose(next);
 },'filled'));
}

function labels(plans){
 return [...new Set(plans.flatMap(p=>p.tags||[]))].sort((a,b)=>a.localeCompare(b,'zh'));
}
function tagChoices(tags,selected,change){
 const box=group('cp-tags');
 for(const name of tags){
  const chip=node('md-filter-chip');
  chip.label=name;chip.title=name;chip.selected=selected.has(name);
  chip.onclick=()=>{
   if(chip.selected)selected.add(name);else selected.delete(name);
   change?.();
  };
  box.append(chip);
 }
 return box;
}
export function tagEditor(entries,entry){
 const names=labels(entries),selected=new Set(entry?.tags);
 const input=field('新标签');input.setAttribute('maxlength','32');
 const choices=tagChoices(names,selected);
 function add(){
  const value=input.value.trim();
  if(!value)return;
  const name=names.find(t=>normalize(t)===normalize(value))||value;
  if(!names.includes(name))names.push(name);
  selected.add(name);input.value='';
  choices.replaceChildren(...tagChoices(names,selected).children);
 }
 input.onkeydown=e=>{
  if(e.key==='Enter'&&!e.isComposing){e.preventDefault();add()}
 };
 const el=group('cp-tag-editor',row(input,tool('添加标签','add',add)),choices);
 return {el,value(){add();return [...selected]}};
}

export function editTags(item,items,apply){
 const m=modal(item.kind==='cue'?'环节标签':'曲目标签');
 const tags=tagEditor([item,...items],item);
 m.body.append(tags.el);
 m.foot.append(button('取消',m.dismiss),button('确定',async()=>{
  await apply(tags.value());m.dismiss();
 },'filled'));
 tags.el.querySelector('md-filled-text-field').focus();
}

export function planFilters(change){
 const selected=new Set(),tags=group('cp-tag-filter');
 let previous='';
 let filter={range:'all'};
 const search=field('','','search');
 search.id='concertSearch';search.placeholder='搜索计划、地点、曲目或标签';
 search.setAttribute('aria-label','搜索演出计划');search.autocomplete='off';
 const lens=icon('search');lens.slot='leading-icon';search.append(lens);
 const time=tool('按演出时间筛选','filter',()=>timeDialog(filter,apply));
 time.setAttribute('aria-haspopup','dialog');
 const label=node('span','cp-ellipsis');
 const active=row(grow(label),tool('清除时间筛选','close',()=>apply({range:'all'})));
 active.classList.add('cp-applied');active.hidden=true;
 const el=group('cp-filters',row(search,time),active,tags);
 function set(next){
  filter=next;
  time.setAttribute('aria-pressed',String(next.range!=='all'));
  active.hidden=next.range==='all';
  label.textContent=ranges[next.range]||(next.from&&next.to?next.from+' 至 '+next.to:
   next.from?next.from+' 起':'截至 '+next.to);
 }
 function apply(next){set(next);change()}
 function reset(){set({range:'all'});search.value='';selected.clear();previous=''}
 function updateTags(all){
  const names=labels(all),key=JSON.stringify(names);
  if(previous===key)return;
  previous=key;
  for(const name of selected)if(!names.includes(name))selected.delete(name);
  tags.hidden=!names.length;
  tags.replaceChildren(tagChoices(names,selected,change));
 }
 search.oninput=()=>change();
 return {el,reset,updateTags,select(plans){
  const words=normalize(search.value).trim().split(/\s+/).filter(Boolean);
  const matches=inRange(filter);
  return plans.filter(p=>{
   if(!matches(p))return false;
   for(const name of selected)if(!p.tags?.includes(name))return false;
   if(!words.length)return true;
   const text=normalize([p.title,p.place,p.notes,...(p.tags||[]),...p.items.flatMap(i=>[i.title,...(i.tags||[])])].join(' '));
   return words.every(word=>text.includes(word));
  });
 }};
}
// Modified by AI on 2027-01-01 00:59:17
