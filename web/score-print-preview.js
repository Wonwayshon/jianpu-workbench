'use strict';
(() => {
const width=700, pageHeight=1024; // CSS pixels inside A4 with 12 mm margins (273 mm high).
const fields=[
 ['size','谱面字号',14,36,24,'px'],
 ['gap','谱行间距',0,32,4,'px'],
 ['ink','谱面粗细',70,180,100,'%'],
 ['title','标题字号',12,48,20,'px'],
 ['key','定调字号',9,32,15,'px'],
 ['rhythm','拍号与速度字号',9,32,15,'px']
];
const make=(tag,cls)=>{const el=document.createElement(tag);el.className=cls;return el};

// Rendering attaches DOM references to notes. Keep those references private to the export.
function printCopy(lines,options){
 const map=new Map();
 function copy(t){
  const out={...t};map.set(t,out);
  if(t.notes){out.notes=t.notes.map(copy);for(const n of out.notes)n.chord=out}
  return out;
 }
 const cloned=lines.map(l=>l.kind==='music'?{...l,tokens:l.tokens.map(copy)}:l);
 const opts={...options,developerChanges:null};
 if(options.implicitKey)opts.implicitKey={...options.implicitKey,before:cloned[lines.indexOf(options.implicitKey.before)]};
 for(const name of ['annotations','measureNumbers','beatGuides'])if(opts[name]){
  const values=new Map();for(const [t,out] of map)if(opts[name].has(t))values.set(out,opts[name].get(t));
  opts[name]=values;
 }
 return {lines:cloned,opts};
}

// Explicit breaks keep their key and meter when a new five-line staff starts on the next sheet.
function sections(lines,staff){
 const result=[],context=new Map();let group=[];
 for(const line of lines){
  if(line.kind==='page'){
   if(group.some(l=>l.kind==='music')){result.push(group);group=staff?[...context.values()]:[]}
   continue;
  }
  group.push(line);
  if(line.kind==='meta'&&['key','origKey','time','tempo'].includes(line.name))context.set(line.name,line);
 }
 if(group.some(l=>l.kind==='music')||!result.length)result.push(group);
 return result;
}

async function layoutPages(source,kind,keyLabel,values,stage){
 const pages=[];
 for(const group of sections(source.lines,kind==='staff')){
  const sheet=make('div','print-sheet');stage.replaceChildren(sheet);
  if(values.key)sheet.style.setProperty('--print-key',values.key+'px');
  sheet.style.setProperty('--print-size',values.size+'px');sheet.style.setProperty('--print-title',values.title+'px');
  sheet.style.setProperty('--print-rhythm',values.rhythm+'px');sheet.style.setProperty('--print-ink',Math.abs(values.ink-100)/100+'px');
  sheet.style.setProperty('--print-stroke',values.ink<100?'white':'currentColor');
  let rows;
  if(kind==='staff'){
   await Staff.render(sheet,group,{...source.opts,keyLabel,width:width*24/values.size,responsive:false,printLayout:values});
   rows=[...sheet.querySelector('.staff-inner').children];
  }else{
   Jianpu.render(sheet,group,{...source.opts,fit:false});
   sheet._observer?.disconnect();rows=[...sheet.children];
  }
  // Pack headings with the next music row and keep each ensemble system intact.
  let pending=[],used=0,page;
  const push=()=>{
   if(!pending.length)return;
   const height=pending.reduce((sum,row)=>sum+row.height,0);
   if(!page||used+height>pageHeight){
    page=sheet.cloneNode(false);page.removeAttribute('id');pages.push(page);used=0;
   }
   const block=make('div','print-block'),scale=Math.min(1,pageHeight/Math.max(1,height));
   if(scale<1){block.style.width=width+'px';block.style.zoom=scale}
   for(const row of pending)block.append(row.copy);
   page.append(block);used+=height*scale;pending=[];
  };
  for(const row of rows){
   const isMusic=kind==='staff'?!!row.querySelector('.abcjs-staff,.abcjs-note,.abcjs-rest'):row.matches('.jp-line,.jp-system');
   const box=row.getBoundingClientRect(),svg=kind==='staff'&&row.querySelector('svg');
   const rowWidth=svg?Number(svg.getAttribute('width'))||width:Math.max(width,box.width,row.scrollWidth);
   const scale=width/rowWidth,frame=make('div','print-row'),copy=row.cloneNode(true);
   const css=getComputedStyle(row),height=(box.height+(parseFloat(css.marginTop)||0)+(parseFloat(css.marginBottom)||0))*scale;
   frame.style.height=(height+(isMusic?values.gap:0))+'px';copy.style.width=rowWidth+'px';
   if(scale!==1){copy.style.transformOrigin='top left';copy.style.transform='scale('+scale+')'}
   frame.append(copy);pending.push({copy:frame,height:parseFloat(frame.style.height)});
   if(isMusic)push();
  }
  push();
 }
 return pages;
}

window.printScoreSheet=function(lines,heading,caption,kind='jianpu',keyLabel,extra=null){
 const source=printCopy(lines,extra||window.scoreDisplayOptions?.(lines)||{});
 const d=make('dialog','sheet score-print-dialog');
 d.setAttribute('aria-label','PDF 排版预览');
 d.innerHTML='<div class="score-print-head"><h2>PDF 排版预览</h2><button type="button" data-close>关闭</button></div>'
  +'<div class="score-print-work"><div class="score-print-controls"></div><div class="score-print-view" aria-label="A4 页面预览"><div class="score-print-paper"></div></div></div>'
  +'<div class="score-print-foot"><span role="status"></span><button type="button" class="primary" data-save disabled>保存 PDF</button></div>';
 const controls=d.querySelector('.score-print-controls'),viewport=d.querySelector('.score-print-view'),paper=d.querySelector('.score-print-paper');
 const save=d.querySelector('[data-save]'),status=d.querySelector('[role=status]'),values={};
 let generation=0,timer,pages=[];
 const details=make('details','print-font-options'),lock=document.createElement('input'),lockLabel=make('label','ui-switch switch-row');
 const summary=document.createElement('summary');summary.textContent=kind==='staff'?'标题与速度标记':'标题、定调与速度标记';
 lock.type='checkbox';lock.setAttribute('role','switch');lock.checked=true;
 lockLabel.append(lock,'锁定字号比例');details.append(summary,lockLabel);
 const linked=new Map();
 for(const [key,label,min,max,initial,unit] of fields){
  if(key==='key'&&kind==='staff')continue;
  const field=make('label','score-print-slider'),input=document.createElement('input'),out=document.createElement('output');
  const caption=key==='rhythm'&&kind==='staff'?'速度标记字号':label;
  field.append(document.createTextNode(caption),out,input);input.type='range';input.min=min;input.max=max;input.setAttribute('aria-label',caption);
  const advanced=['title','key','rhythm'].includes(key);
  (advanced?details:controls).append(field);
  function set(value){
   values[key]=value;
   if(advanced){input.step='0.1';input.min=Math.min(min,value);input.max=Math.max(max,value)}
   input.value=value;out.textContent=value+unit;
  }
  set(initial);
  if(advanced){input.disabled=true;linked.set(key,{input,set,ratio:initial/values.size})}
  input.oninput=()=>{
   set(Number(input.value));
   if(key==='size'&&lock.checked)for(const item of linked.values())item.set(Math.round(values.size*item.ratio*10)/10);
   queue();
  };
 }
 lock.onchange=()=>{
  for(const [key,item] of linked){
   item.input.disabled=lock.checked;
   item.ratio=values[key]/values.size;
  }
 };
 controls.append(details);
 const stage=make('div','score-print-measure');document.body.append(d,stage);
 const fit=()=>{
  const scale=Math.min(1,Math.max(1,viewport.clientWidth-20)/(210*96/25.4));
  paper.style.left=(viewport.clientWidth-paper.offsetWidth*scale)/2+'px';paper.style.transform='scale('+scale+')';viewport.style.setProperty('--preview-height',paper.offsetHeight*scale+'px');
 };
 const resize=new ResizeObserver(fit);resize.observe(viewport);
 function queue(){
  const id=++generation;clearTimeout(timer);save.disabled=true;
  timer=setTimeout(async()=>{
   if(!d.open)return;
   const scratch=make('div','');stage.replaceChildren(scratch);
   try{
    const result=await layoutPages(source,kind,keyLabel,{...values},scratch);
    if(id!==generation||!d.open)return;
    pages=result;
    paper.replaceChildren(...pages.map((sheet,i)=>{const page=make('div','score-print-page');page.setAttribute('aria-label','第 '+(i+1)+' 页');page.append(sheet);return page}));
    status.textContent='A4 · 共 '+pages.length+' 页';fit();save.disabled=!pages.length;
   }catch(error){if(id===generation)status.textContent='预览失败：'+error.message}
   finally{scratch.remove()}
  },60);
 }
 save.onclick=async()=>{
  if(save.disabled)return;
  let area=document.getElementById('printArea');if(!area){area=make('div','');area.id='printArea';document.body.append(area)}
  area.replaceChildren(...pages);document.body.classList.add('print-one');close();
  try{await Platform.printScore(heading)}catch(error){alert(error.message)}
 };
 function dispose(){generation++;clearTimeout(timer);resize.disconnect();stage.remove();d.remove()}
 function close(){d.removeEventListener('close',dispose);d.close();dispose()}
 d.querySelector('[data-close]').onclick=close;
 d.addEventListener('close',dispose,{once:true});
 d.showModal();status.textContent='正在排版…';queue();
};
})();
// Modified by AI on 2026-12-08 21:13:42
