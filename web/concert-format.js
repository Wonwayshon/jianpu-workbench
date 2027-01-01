import {filesOf} from './concert-data.js';

const idPattern=/^file-[\w-]{1,100}$/,hashPattern=/^[0-9a-f]{64}$/;
export const validId=value=>typeof value==='string'&&idPattern.test(value);
export const validHash=value=>typeof value==='string'&&hashPattern.test(value);
export const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
function check(ok){
 if(!ok)throw Error('演出计划或附件数据无效。');
}
function checkPrint(print){
 const {layout,marks,ids:parts}=print;
 check(object(layout)&&object(marks)&&Object.values(marks).every(v=>typeof v==='boolean')&&
  [parts,print.highlights].every(list=>list==null||Array.isArray(list)&&list.every(id=>typeof id==='string')));
 checkLayout(layout);
}
function checkLayout(layout){
 check(object(layout)&&Object.hasOwn(Jianpu.editions,layout.edition)&&['line','bracket','none'].includes(layout.ruleStyle)&&
  typeof layout.names==='boolean'&&Number.isFinite(layout.gap)&&layout.gap>=0&&layout.gap<=40);
 for(const field of ['size','title','meta','number']){
  const size=layout[field],weight=layout.weights?.[field],ratio=layout.ratios?.[field];
  check(Number.isFinite(size)&&size>0&&size<=100&&Number.isFinite(weight)&&weight>=50&&weight<=320&&
   (ratio==null||Number.isFinite(ratio)&&ratio>0&&ratio<=2)&&typeof layout.families?.[field]==='string');
 }
}
export function checkPlan(plan,id,entry){
 check(validId(id)&&validId(entry.version)&&plan?.id===id&&plan.version===entry.version&&Number.isSafeInteger(plan.updated)&&
  ['title','start','end','place','notes'].every(k=>typeof plan[k]==='string')&&Array.isArray(plan.items));
 function checkTags(tags){
  if(tags!==undefined)check(Array.isArray(tags)&&tags.every(t=>typeof t==='string'&&t.trim()&&t.length<=32));
 }
 checkTags(plan.tags);
 const ids=new Set();
 for(const item of plan.items){
  check(validId(item?.id)&&!ids.has(item.id)&&['song','cue'].includes(item.kind)&&typeof item.title==='string'&&
   typeof item.text==='string'&&Array.isArray(item.files)&&object(item.display)&&object(item.settings)&&
   (item.display.hidden===undefined||Array.isArray(item.display.hidden))&&
   (item.base===undefined||typeof item.base==='string')&&
   (item.sourceId===undefined||typeof item.sourceId==='string'&&/^[\w-]{1,100}$/.test(item.sourceId)));
  checkTags(item.tags);
  if(item.print)checkPrint(item.print);
  if(item.display?.concertLayout!=null)checkLayout(item.display.concertLayout);
  ids.add(item.id);
  for(const f of item.files){
   check(validId(f?.id)&&!ids.has(f.id)&&(!f.original||object(f.original)&&!f.original.original));
   ids.add(f.id);
  }
 }
 const itemIds=new Set(plan.items.map(it=>it.id));
 function checkHidden(list){
  if(list!==undefined)check(Array.isArray(list)&&list.length<=itemIds.size&&list.every(id=>itemIds.has(id))&&new Set(list).size===list.length);
 }
 checkHidden(plan.hiddenItems);
 if(plan.views!==undefined){
  check(Array.isArray(plan.views)&&plan.views.length<=32);
  const viewIds=new Set();
  for(const v of plan.views){
   check(object(v)&&validId(v.id)&&!viewIds.has(v.id)&&typeof v.name==='string'&&v.name.trim()&&v.name.length<=32&&object(v.overrides));
   viewIds.add(v.id);checkHidden(v.hiddenItems);
   for(const [itemId,ov] of Object.entries(v.overrides)){
    check(validId(itemId)&&object(ov));
    if(ov.display!==undefined)check(object(ov.display)&&(ov.display.hidden===undefined||Array.isArray(ov.display.hidden)));
    if(ov.print!=null)checkPrint(ov.print);
    if(ov.display?.concertLayout!=null)checkLayout(ov.display.concertLayout);
    if(ov.active!==undefined)check(typeof ov.active==='string');
   }
  }
 }
 const hashes=new Set(entry.files);
 for(const f of filesOf(plan)){
  check(validId(f.id)&&typeof f.name==='string'&&typeof f.pdf==='boolean'&&typeof f.type==='string'&&
   !('blob' in f)&&!('key' in f)&&hashes.has(f.hash));
 }
}
export async function digest(data){
 const hash=await crypto.subtle.digest('SHA-256',data);
 return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
// Modified by AI on 2027-01-01 11:50:13
