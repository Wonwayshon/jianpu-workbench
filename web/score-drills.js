'use strict';
(() => {
const tag=' % @drill ';
const timed=t=>['note','rest','chord','percussion','dash'].includes(t.t)&&!t.grace;
function indexScore(lines){
 const bars=[],byToken=new Map(),counts=new Map(),previous=new Map();
 let meter='4/4',key=null;
 for(const line of lines){
  if(line.kind==='meta'&&line.name==='time')meter=line.value;
  if(line.kind==='meta'&&line.name==='key')key=line;
  if(line.kind!=='music')continue;
  const part=line.part||'',stack=[];
  let chunk=[],prefix=[],prior=previous.get(part),local=0;
  function finish(){
   if(!chunk.some(timed))return;
   const number=(counts.get(part)||0)+1;counts.set(part,number);
   const segment={line,local:++local,chunk,prefix,suffix:[...stack].reverse(),prior,meter,key};
   (bars[number-1]??=[]).push(segment);
   for(const t of chunk){byToken.set(t,number);for(const n of t.notes||[])byToken.set(n,number)}
   chunk=[];prefix=stack.slice();prior=previous.get(part);
  }
  for(const t of line.tokens){
   if(t.t==='bar'){finish();continue}
   if(t.t==='volta')continue;
   if(t.t==='open'||t.t==='tupOpen')stack.push(t);
   if(t.t==='close'||t.t==='tupClose'){
    const pos=stack.findLastIndex(o=>o.t===(t.t==='close'?'open':'tupOpen'));if(pos>=0)stack.splice(pos,1);
   }
   if(timed(t)&&t.t!=='dash')previous.set(part,t);
   chunk.push(t);
  }
  finish();
 }
 return {bars,byToken};
}
const copy=t=>({...t,_cell:undefined,_staffEls:undefined,src:undefined,...(t.notes?{notes:t.notes.map(n=>({...n,chord:undefined}))}:{})});
function excerpt(index,selection){
 const out=[],numbers=[...selection].sort((a,b)=>a-b);
 let time='',key='',last=0,ongoing=new Map();
 for(const n of numbers){
  const group=index.bars[n-1];if(!group)continue;
  const first=group[0];
  if(first.meter!==time){out.push({kind:'meta',name:'time',value:first.meter});time=first.meter;ongoing.clear()}
  if(first.key&&first.key.value!==key){out.push({...first.key});key=first.key.value;ongoing.clear()}
  if(n!==last+1)ongoing.clear();
  const extend=group.length===ongoing.size&&group.every(s=>ongoing.has(s.line));
  if(!extend)ongoing.clear();
  for(const s of group){
   let row=ongoing.get(s.line);
   const continuing=!!row;
   if(!row){row={kind:'music',part:s.line.part,tokens:[]};out.push(row);ongoing.set(s.line,row)}
   if(continuing&&s.prefix.length)row.tokens.splice(row.tokens.length-1-s.prefix.length,s.prefix.length);
   const tokens=s.chunk.map(copy);
   const start=tokens.findIndex(timed);
   if(!continuing&&tokens[start]?.t==='dash'){
    const carry=s.prior||{t:'rest'};tokens[start]={...copy(carry),dot:0,under:0,orns:[],grace:false};
   }
   if(!continuing)row.tokens.push(...s.prefix.map(copy));
   row.tokens.push(...tokens,...s.suffix.map(t=>({t:t.t==='open'?'close':'tupClose'})),{t:'bar',text:'|'});
  }
  last=n;
 }
 return out;
}
// Attach local bar numbers to the music line itself so page concatenation and sharing preserve the selection.
function annotated(line){
 const i=line.indexOf(tag);if(i>=0)try{const entries=JSON.parse(line.slice(i+tag.length));if(Array.isArray(entries))return {line:line.slice(0,i),entries}}catch{}
 return {line,entries:[]};
}
function saved(text,index){
 const result=new Map(),lines=text.split(/\r?\n/),rows=new Map();
 for(const [i,group] of index.bars.entries())for(const s of group){
  const line=s.chunk.find(t=>t.line)?.line;if(!rows.has(line))rows.set(line,new Map());rows.get(line).set(s.local,i+1);
 }
 for(const [line,lookup] of rows)for(const entry of annotated(lines[line-1]||'').entries){
  if(!Array.isArray(entry))continue;
  const [name,tempo,click,...locals]=entry;
  if(typeof name!=='string'||!name.trim()||name.length>60||!Number.isInteger(tempo)||tempo<20||tempo>300)continue;
  for(const local of locals){const n=lookup.get(local);if(!n)continue;
   if(!result.has(name))result.set(name,{tempo,click:!!click,bars:new Set()});result.get(name).bars.add(n)}
 }
 return result;
}
function write(text,index,numbers,name,tempo,click){
 const local=new Map();
 for(const n of [...numbers].sort((a,b)=>a-b))for(const s of index.bars[n-1]||[]){
  const line=s.chunk.find(t=>t.line).line;
  if(!local.has(line))local.set(line,[]);local.get(line).push(s.local);
 }
 return text.split(/\r?\n/).map((raw,i)=>{
  const {line,entries}=annotated(raw),keep=entries.filter(e=>!Array.isArray(e)||e[0]!==name);
  if(local.has(i+1))keep.push([name,tempo,Number(click),...local.get(i+1)]);
  return line+(keep.length?tag+JSON.stringify(keep):'');
 }).join('\n');
}
window.ScoreDrills={indexScore,excerpt,saved,write};
})();
// Modified by AI on 2026-12-04 17:47:40
