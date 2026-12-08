'use strict';
(() => {
const width=700, pageHeight=1024; // CSS pixels inside A4 with 12 mm margins (273 mm high).
// Spacing is in engraving units for abcjs and CSS pixels between printed systems.
const editions={
 classic:{name:'出版刻谱',gap:3,systemSep:52,staffSep:26,staffScale:1,minSpacing:1.15,stroke:0},
 compact:{name:'紧凑合奏',gap:0,systemSep:36,staffSep:15,staffScale:.88,minSpacing:1,stroke:-.08},
 reading:{name:'舒展视奏',gap:8,systemSep:68,staffSep:32,staffScale:1.18,minSpacing:1.55,stroke:.12}
};
const fields=[
 ['size','正文字号',14,48,24,'px'],
 ['gap','谱行间距',0,32,4,'px'],
 ['ink','谱面粗细',50,320,100,'%'],
 ['title','标题字号',12,48,20,'px'],
 ['meta','定调信息行字号',9,40,15,'px']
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

// Work with engraved cells so beams, grace groups and compact ensemble staves stay intact.
function wrapMeasures(sheet){
 const sizeOf=node=>{
  const style=getComputedStyle(node);
  return node.getBoundingClientRect().width+(parseFloat(style.marginLeft)||0)+(parseFloat(style.marginRight)||0);
 };
 Jianpu.alignSystems(sheet);
 for(const block of [...sheet.children]){
  const ensemble=block.matches('.jp-system');
  if(!ensemble&&!block.matches('.jp-line'))continue;
  const rows=ensemble?[...block.children]:[block];
  const voices=rows.map(row=>{
   const prefix=[],measures=[];
   if(ensemble){
    for(const node of row.children){
     if(node.matches('.jp-measure'))measures.push({nodes:[node],width:parseFloat(node.style.flexBasis)||sizeOf(node)});
     else prefix.push(node);
    }
   }else{
    let nodes=[],hasNote=false,extent=0;
    const finish=()=>{measures.push({nodes,width:extent});nodes=[];hasNote=false;extent=0};
    for(const node of row.children){
     const bar=node.matches('.jp-bar-cell');
     if(bar&&node._token?.text==='|:'&&hasNote)finish();
     nodes.push(node);extent+=sizeOf(node);
     if(!bar)hasNote=true;
     if(bar&&hasNote)finish();
    }
    if(nodes.length)finish();
   }
   return {row,prefix,measures,continuations:[]};
  });
  const count=Math.max(...voices.map(v=>v.measures.length));
  if(count<2)continue;
  const inset=node=>{const css=getComputedStyle(node);return ['paddingLeft','paddingRight','borderLeftWidth','borderRightWidth'].reduce((n,key)=>n+(parseFloat(css[key])||0),0)};
  const available=sheet.clientWidth-(ensemble?inset(block):0)-Math.max(...voices.map(v=>inset(v.row)+v.prefix.reduce((n,item)=>n+sizeOf(item),0)));
  const breaks=[0];let used=0;
  for(let i=0;i<count;i++){
   const column=Math.max(...voices.map(v=>v.measures[i]?.width||0));
   if(i>breaks.at(-1)&&used+column>available){breaks.push(i);used=0}
   used+=column;
  }
  if(breaks.length===1)continue;
  breaks.push(count);
  const replacement=document.createDocumentFragment();
  for(let i=0;i<breaks.length-1;i++){
   const system=ensemble?block.cloneNode(false):null;
   for(const {row,prefix,measures,continuations} of voices){
    const part=row.cloneNode(false);
    part._musicLine=row._musicLine;part._printLines=continuations;continuations.push(part);
    for(const item of prefix)if(!i||item.matches('.jp-part-label'))part.append(item.cloneNode(true));
    for(const m of measures.slice(breaks[i],breaks[i+1]))part.append(...m.nodes);
    (system||replacement).append(part);
   }
   if(system)replacement.append(system);
  }
  block.replaceWith(replacement);
 }
 for(const label of sheet._measureLabels)label.row=label.anchor.closest('.jp-line')||label.row;
}

async function layoutPages(source,kind,keyLabel,values,stage){
 const pages=[],edition=editions[values.edition];
 for(const group of sections(source.lines,kind==='staff')){
  const sheet=make('div','print-sheet');sheet.dataset.edition=values.edition;
  sheet.classList.toggle('print-hide-names',!values.names);
  sheet.classList.toggle('print-hide-rules',!values.rules);
  stage.replaceChildren(sheet);
  sheet.style.setProperty('--print-meta',values.meta+'px');
  sheet.style.setProperty('--print-size',values.size+'px');sheet.style.setProperty('--print-title',values.title+'px');
  sheet.style.setProperty('--print-ink',Math.abs(values.ink-100)/100+'px');
  sheet.style.setProperty('--print-stroke',values.ink<100?'white':'currentColor');
  let rows;
  if(kind==='staff'){
   const size=values.size*edition.staffScale;
   await Staff.render(sheet,group,{...source.opts,keyLabel,width:width*24/size,responsive:false,printLayout:{...values,...edition,size}});
   rows=[...sheet.querySelector('.staff-inner').children];
  }else{
   Jianpu.render(sheet,group,{...source.opts,fit:false,wrapMeasures});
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
   frame.style.height=(height+(isMusic?values.gap+edition.gap:0))+'px';copy.style.width=rowWidth+'px';
   if(scale!==1){copy.style.transformOrigin='top left';copy.style.transform='scale('+scale+')'}
   frame.append(copy);pending.push({copy:frame,height:parseFloat(frame.style.height)});
   if(isMusic)push();
  }
  push();
 }
 return pages;
}

window.printScoreSheet=function(lines,heading,caption,kind='jianpu',keyLabel,options=null){
 openScorePrintPreview(()=>({lines,heading,kind,keyLabel,options:options||window.scoreDisplayOptions?.(lines)||{}}));
};
window.openScorePrintPreview=function(readScore,optionsPanel){
 const d=make('dialog','sheet score-print-dialog');
 d.setAttribute('aria-label','PDF 排版预览');
 d.innerHTML='<div class="score-print-head"><h2>PDF 排版预览</h2><button type="button" data-close>关闭</button></div>'
  +'<div class="score-print-work"><div class="score-print-controls"></div><div class="score-print-view" aria-label="A4 页面预览"><div class="score-print-paper"></div></div></div>'
  +'<div class="score-print-foot"><span role="status"></span><button type="button" class="primary" data-save disabled>保存 PDF</button></div>';
 const controls=d.querySelector('.score-print-controls'),viewport=d.querySelector('.score-print-view'),paper=d.querySelector('.score-print-paper');
 const save=d.querySelector('[data-save]'),status=d.querySelector('[role=status]'),values={edition:'classic',names:true,rules:true};
 const editionField=make('label','pdf-field print-edition'),editionSelect=document.createElement('select');
 for(const [id,edition] of Object.entries(editions))editionSelect.add(new Option(edition.name,id));
 editionField.append('谱面样式',editionSelect);controls.append(editionField);
 editionSelect.onchange=()=>{values.edition=editionSelect.value;queue()};
 let frame=0,rendering=false,revision=0,pages=[],score=null,source=null;
 const details=make('details','print-font-options'),lock=document.createElement('input'),lockLabel=make('label','ui-switch switch-row');
 const summary=document.createElement('summary');summary.textContent='字号比例';
 lock.type='checkbox';lock.setAttribute('role','switch');lock.checked=true;
 lockLabel.append(lock,'锁定字号比例');details.append(summary,lockLabel);
 const linked=new Map();
 for(const [key,label,min,max,initial,unit] of fields){
  const field=make('label','score-print-slider'),input=document.createElement('input'),out=document.createElement('output');
  field.append(document.createTextNode(label),out,input);input.type='range';input.min=min;input.max=max;input.setAttribute('aria-label',label);
  const advanced=['title','meta'].includes(key);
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
 if(!optionsPanel){
  optionsPanel=make('details','print-score-options');
  optionsPanel.innerHTML='<summary>谱面显示</summary><div class="print-option-fields"></div>';
 }
 controls.append(optionsPanel);
 const switches=make('div','print-system-switches');
 const nameSwitch=make('label','pdf-switch');
 function displaySwitch(label,key,text){
  const input=document.createElement('input');input.type='checkbox';input.checked=true;input.setAttribute('role','switch');
  label.append(text,input);switches.append(label);
  input.onchange=()=>{values[key]=input.checked};
 }
 displaySwitch(nameSwitch,'names','乐器名称');
 displaySwitch(make('label','pdf-switch'),'rules','段落线');
 optionsPanel.querySelector('.print-option-fields').append(switches);
 optionsPanel.addEventListener('change',e=>{
  if(!switches.contains(e.target))source=null;
  queue();
 });
 const stage=make('div','score-print-measure');document.body.append(d,stage);
 const fit=()=>{
  const scale=Math.min(1,Math.max(1,viewport.clientWidth-20)/(210*96/25.4));
  paper.style.left=(viewport.clientWidth-paper.offsetWidth*scale)/2+'px';paper.style.transform='scale('+scale+')';viewport.style.setProperty('--preview-height',paper.offsetHeight*scale+'px');
 };
 const resize=new ResizeObserver(fit);resize.observe(viewport);
 function queue(){
  revision++;save.disabled=true;
  if(!frame&&!rendering)frame=requestAnimationFrame(render);
 }
 async function render(){
  frame=0;if(!d.open)return;
  const id=revision;
  rendering=true;
  try{
   if(!source){
    score=readScore();source=printCopy(score.lines,score.options);
    nameSwitch.hidden=!source.lines.some(l=>l.kind==='music'&&l.part);
   }
   const result=await layoutPages(source,score.kind,score.keyLabel,{...values},stage);
   if(!d.open||id!==revision)return;
   pages=result;
   paper.replaceChildren(...pages.map((sheet,i)=>{const page=make('div','score-print-page');page.setAttribute('aria-label','第 '+(i+1)+' 页');page.append(sheet);return page}));
   status.textContent='A4 · 共 '+pages.length+' 页';fit();save.disabled=!pages.length;
  }catch(error){if(id===revision)status.textContent='预览失败：'+error.message}
  finally{
   stage.replaceChildren();rendering=false;
   if(d.open&&id!==revision)frame=requestAnimationFrame(render);
  }
 }
 save.onclick=async()=>{
  if(save.disabled)return;
  let area=document.getElementById('printArea');if(!area){area=make('div','');area.id='printArea';document.body.append(area)}
  area.replaceChildren(...pages);document.body.classList.add('print-one');close();
  try{await Platform.printScore(score.heading)}catch(error){alert(error.message)}
 };
 function dispose(){cancelAnimationFrame(frame);resize.disconnect();stage.remove();d.remove()}
 function close(){d.removeEventListener('close',dispose);d.close();dispose()}
 d.querySelector('[data-close]').onclick=close;
 d.addEventListener('close',dispose,{once:true});
 d.showModal();status.textContent='正在排版…';queue();
};
})();
// Modified by AI on 2026-12-08 22:42:51
