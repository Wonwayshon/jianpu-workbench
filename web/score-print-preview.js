'use strict';
(() => {
const width=700, pageHeight=1024; // CSS pixels inside A4 with 12 mm margins (273 mm high).
const editions=Jianpu.editions;
const make=(tag,cls)=>{const el=document.createElement(tag);el.className=cls;return el};

// The print surface has only engraved HTML and SVG. Limit the style snapshot
// to typography, geometry and paint so thousands of glyphs serialize quickly.
const captureStyles=`
 display position box-sizing width height min-width min-height max-width max-height top right bottom left
 margin-top margin-right margin-bottom margin-left padding-top padding-right padding-bottom padding-left
 flex-direction flex-wrap flex-grow flex-shrink flex-basis
 grid-template-columns grid-template-rows grid-auto-columns grid-auto-rows grid-auto-flow
 grid-column-start grid-column-end grid-row-start grid-row-end row-gap column-gap
 align-items align-self align-content justify-items justify-self justify-content
 font-family font-size font-weight font-style font-stretch font-variant-caps font-variant-numeric
 font-feature-settings font-kerning font-optical-sizing line-height letter-spacing word-spacing
 text-align text-decoration-line text-decoration-color text-decoration-style text-decoration-thickness
 text-underline-offset text-indent text-transform white-space overflow-wrap word-break vertical-align
 direction writing-mode color -webkit-text-stroke-color -webkit-text-stroke-width
 background-color background-image background-size background-position background-repeat
 border-top-width border-right-width border-bottom-width border-left-width
 border-top-style border-right-style border-bottom-style border-left-style
 border-top-color border-right-color border-bottom-color border-left-color
 border-top-left-radius border-top-right-radius border-bottom-right-radius border-bottom-left-radius
 box-shadow visibility opacity content overflow-x overflow-y
 transform transform-origin transform-box zoom z-index object-fit clip-path
 fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-dasharray
 stroke-linecap stroke-linejoin vector-effect dominant-baseline text-anchor
`.trim().split(/\s+/);

const svgInk=['color','fill','stroke','stroke-width','font-family','font-size','font-weight','font-style'];
function inlineSvgInk(page){
 // The capture library clones each native SVG as a unit. Read all inherited
 // ink and font properties before writing, so no glyph forces a fresh layout.
 const elements=Array.from(page.querySelectorAll('svg :is(path,line,rect,circle,text,tspan)'),el=>{
  const css=getComputedStyle(el);
  return {el,original:el.getAttribute('style'),values:svgInk.map(prop=>css.getPropertyValue(prop))};
 });
 for(const {el,values} of elements)for(const [i,prop] of svgInk.entries())el.style.setProperty(prop,values[i]);
 return ()=>{
  for(const {el,original} of elements){
   if(original===null)el.removeAttribute('style');else el.setAttribute('style',original);
  }
 };
}

// Rendering attaches DOM references to notes. Keep those references private to the export.
function printCopy(lines,options,colors){
 if(colors){
  const selected=new Set(colors.highlights),visible=new Set(lines.map(l=>l.part));
  const partHighlights=new Map();
  if(colors.highlight)colors.parts.forEach(({id},i)=>{
   if(selected.has(id)&&visible.has(id))partHighlights.set(id,AppTheme.partHighlight(i,'light').surface);
  });
  options={...options,partHighlights,highlightOnly:!!colors.only&&partHighlights.size>0,
   repeatMarks:colors.repeats?Jianpu.repeatHighlights(lines):null};
 }
 const map=new Map();
 function copy(t){
  const out={...t};map.set(t,out);
  if(t.notes){out.notes=t.notes.map(copy);for(const n of out.notes)n.chord=out}
  return out;
 }
 const cloned=lines.map(l=>l.kind==='music'?{...l,tokens:l.tokens.map(copy)}:l);
 const opts={...options,developerChanges:null};
 delete opts.engraving;delete opts.reflowFont;
 if(options.implicitKey)opts.implicitKey={...options.implicitKey,before:cloned[lines.indexOf(options.implicitKey.before)]||cloned.find(l=>l.kind==='music')};
 for(const name of ['annotations','measureNumbers','beatGuides','repeatMarks'])if(opts[name]){
  const values=new Map();for(const [t,out] of map)if(opts[name].has(t))values.set(out,opts[name].get(t));
  if(name==='measureNumbers'){
   values.anchors=new Set([...opts[name].anchors||[]].filter(t=>map.has(t)).map(t=>map.get(t)));
   values.meters=new Map([...opts[name].meters||[]].filter(([t])=>map.has(t)).map(([t,v])=>[map.get(t),v]));
  }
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
   else if(!staff&&group.length)group.push(line);
   continue;
  }
  group.push(line);
  if(line.kind==='meta'&&['key','origKey','time','tempo'].includes(line.name))context.set(line.name,line);
 }
 if(group.some(l=>l.kind==='music')||!result.length)result.push(group);
 return result;
}

function clearNumberTop(left,width,top,height,gap,obstacles){
 // Work upwards: a note may push the label into a slur or fingering immediately above it.
 const nearby=obstacles.filter(b=>b.right+gap>left&&b.left-gap<left+width).sort((a,b)=>b.bottom-a.bottom);
 for(const b of nearby){
  if(top<b.bottom+gap&&top+height>b.top-gap)top=b.top-gap-height;
 }
 return top;
}

// Position numbers on the finished engraving, after bar justification, slurs and fingering.
function placePrintNumbers(row,staff,inkMargin){
 const labels=[...row.querySelectorAll(staff?'.staff-measure-number':'.jp-measure-number')];
 if(!labels.length)return;
 const svg=staff&&labels[0].ownerSVGElement;
 const voice=staff?svg.querySelector('.abcjs-staff-wrapper'):labels[0].closest('.jp-line');
 if(!voice)return;
 const rects=selector=>Array.from(voice.querySelectorAll(selector),e=>e.getBoundingClientRect()).filter(b=>b.height||b.width);
 const bars=rects(staff?'.abcjs-bar.abcjs-v0':'.jp-bar');
 const start=voice.querySelector(staff?'.abcjs-top-line':'.jp-digit')?.getBoundingClientRect();
 if(!start)return;
 const obstacles=rects(staff?'path,text':'.jp-tempo-label,.jp-digit,.jp-acc,.jp-up i,.jp-cdots i,.jp-breath,.jp-tremolo,.jp-orn,.jp-anno,.jp-beat-guide,.jp-slurs path,.jp-tuplet,.jp-repeat,.jp-volta,.jp-aug,.jp-part-label');
 const bounds=row.getBoundingClientRect(),matrix=svg&&svg.getScreenCTM();
 let highest=bounds.top;
 const positions=labels.map(label=>{
  const box=label.getBoundingClientRect(),gap=Math.max(1.5,box.height*.15)+inkMargin;
  const bar=bars.findLast(b=>b.right<=box.left+0.5);
  const boundary=bar?.right??(staff?start.left:box.left);
  const left=Math.min(bounds.right-box.width,boundary+gap);
  const baseline=bar?.top??(staff?start.top:bars[0]?.top??start.top);
  const top=clearNumberTop(left,box.width,baseline-gap-box.height,box.height,gap,obstacles);
  obstacles.push({left,right:left+box.width,top,bottom:top+box.height});
  highest=Math.min(highest,top-gap);
  return {label,dx:left-box.left,dy:top-box.top};
 });
 for(const {label,dx,dy} of positions){
  if(staff){
   label.setAttribute('x',Number(label.getAttribute('x'))+dx/matrix.a);
   label.setAttribute('y',Number(label.getAttribute('y'))+dy/matrix.d);
  }else{
   label.style.left=parseFloat(label.style.left)+dx+'px';
   label.style.top=dy+'px';
  }
 }
 const extra=Math.ceil(bounds.top-highest);
 if(!extra)return;
 if(staff){
  // abcjs clips each staff to its own SVG viewport. Extend upwards without scaling its notes.
  const view=svg.viewBox.baseVal,units=extra/matrix.d;
  const nextH=(Number(svg.getAttribute('height'))||view.height)+units;
  svg.setAttribute('viewBox',[view.x,view.y-units,view.width,view.height+units].join(' '));
  svg.setAttribute('height',String(nextH));
  row.style.height=nextH+'px';
 }else row.style.marginTop=(parseFloat(getComputedStyle(row).marginTop)||0)+extra+'px';
}

window.applyScoreTypography=function(sheet,kind,values){
  const edition=editions[values.edition];
  for(const part of ['size','title','meta','number']){
   const family=values.families[part];
   if(family)sheet.style.setProperty('--print-face-'+part,SystemFonts.cssFamily(family)+', sans-serif');
  }
  const jianpuScale=kind==='staff'?1:(edition.jianpuScale||1);
  sheet.style.setProperty('--print-meta',(values.meta*jianpuScale)+'px');
  sheet.style.setProperty('--print-size',(values.size*jianpuScale)+'px');sheet.style.setProperty('--print-title',(values.title*jianpuScale)+'px');
  const scaleToPaper=kind==='staff'?values.size*edition.staffScale/24:1;
  for(const part of ['size','title','meta','number']){
   const ink=values.weights[part];
   sheet.style.setProperty('--'+part+'-stroke-width',Math.abs(ink-100)/(100*scaleToPaper)+'px');
   sheet.style.setProperty('--'+part+'-stroke-color',ink<100?'var(--paper,white)':'currentColor');
  }
  sheet.style.setProperty('--print-number',(values.number*jianpuScale)/scaleToPaper+'px');
  return scaleToPaper;
};

async function layoutPages(source,kind,keyLabel,values,stage){
 const pages=[],edition=editions[values.edition];
 for(const group of sections(source.lines,kind==='staff')){
  const sheet=make('div','print-sheet');sheet.dataset.edition=values.edition;
  sheet.classList.toggle('print-hide-names',!values.names);
  sheet.dataset.ruleStyle=values.ruleStyle;
  sheet.classList.toggle('print-hide-rules',values.ruleStyle==='none');
  const scaleToPaper=applyScoreTypography(sheet,kind,values);
  stage.replaceChildren(sheet);
  let rows;
  if(kind==='staff'){
   const size=values.size*edition.staffScale;
   const style=getComputedStyle(sheet);
   const faces=Object.fromEntries(Object.keys(values.families).map(part=>[part,style.getPropertyValue('--print-face-'+part).trim()]));
   await Staff.render(sheet,group,{...source.opts,keyLabel,width:width*24/size,responsive:false,printLayout:{...edition,...values,faces,rules:values.ruleStyle!=='none',size,title:values.title*edition.staffScale,meta:values.meta*edition.staffScale}});
   rows=[...sheet.querySelector('.staff-inner').children];
  }else{
   let lines=group;
   const key=source.opts.implicitKey,index=key?group.indexOf(key.before):-1;
   if(index>=0&&!group.slice(0,index).some(l=>l.kind==='meta'&&l.name==='key'))lines=[...group.slice(0,index),key.line,...group.slice(index)];
   Jianpu.render(sheet,lines,{...source.opts,implicitKey:null,fit:false,printFlow:true});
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
   if(isMusic&&source.opts.measureEvery)placePrintNumbers(row,kind==='staff',Math.max(0,values.weights.number-100)/(200*scaleToPaper));
   const box=row.getBoundingClientRect(),svg=kind==='staff'&&row.querySelector('svg');
   const rowWidth=svg?Number(svg.getAttribute('width'))||width:Math.max(width,box.width,row.scrollWidth);
   const scale=width/rowWidth,frame=make('div','print-row'),copy=row.cloneNode(true);
   const css=getComputedStyle(row),rawH=svg?Math.max(box.height,Number(svg.getAttribute('height'))||0):box.height;
   const height=(rawH+(parseFloat(css.marginTop)||0)+(parseFloat(css.marginBottom)||0))*scale;
   frame.style.height=(height+(isMusic?values.gap:0))+'px';copy.style.width=rowWidth+'px';
   if(scale!==1){copy.style.transformOrigin='top left';copy.style.transform='scale('+scale+')'}
   frame.append(copy);pending.push({copy:frame,height:parseFloat(frame.style.height)});
   if(isMusic)push();
  }
  push();
 }
 return pages;
}

const groupIcons={
 parts:'M4 6h16M4 12h16M4 18h16M9 4v4m6 2v4m-6 2v4',
 flow:'M5 3h14v18H5zM8 8h8M8 12h8M8 16h5',
 marks:'M3 8h18M3 12h8m7 0h3M3 16h6m9 0h3M15 6v10a2.5 2 0 1 1-2.5-2H15',
 fonts:'M3 6h12M9 6v13M6 19h6m1-8h8m-4 0v8'
};
function printGroup(key,title,content){
 const section=make('details','print-group'),summary=document.createElement('summary');
 section.dataset.group=key;
 summary.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${groupIcons[key]}"/></svg><span>${title}</span><small></small>`;
 content.classList.add('print-group-body');
 content.replaceWith(section);section.append(summary,content);
 return summary.querySelector('small');
}

function exportPartPicker(settings,score,initialIds,onChange){
 const available=new Set(score.lines.filter(l=>l.kind==='music').map(l=>l.part||''));
 if(available.size<2)return null;
 const names=new Map((score.options?.partNames||[]).map(p=>[p.id,p.name]));
 for(const line of score.lines)if(line.kind==='meta'&&line.name==='part')names.set(line.value.id,line.value.name);
 const box=make('div','print-part-picker');
 settings.querySelector('.print-basics').after(box);
 const count=printGroup('parts','导出声部',box);
 const list=make('div','print-part-list');list.setAttribute('role','group');list.setAttribute('aria-label','导出声部');box.append(list);
 const all=make('md-text-button','print-part-all');all.type='button';all.textContent='全选';box.append(all);
 const inputs=[],selected=new Set(initialIds??available);
 if(![...available].some(id=>selected.has(id)))for(const id of available)selected.add(id);
 function sync(){
  const checked=inputs.filter(input=>input.checked);
  for(const input of inputs)input.disabled=input.checked&&checked.length===1;
  count.textContent=checked.length===1?checked[0].getAttribute('aria-label'):checked.length+' / '+inputs.length;
  all.disabled=checked.length===inputs.length;
 }
 for(const id of available){
  const name=names.get(id)||id||'未命名声部',row=make('div','print-part-row');
  const label=document.createElement('label'),input=document.createElement('md-checkbox');
  input.checked=selected.has(id);input.value=id;input.setAttribute('aria-label',name);
  inputs.push(input);label.append(input,name);
  const only=document.createElement('md-text-button');only.type='button';only.textContent='仅此';only.setAttribute('aria-label','仅导出'+name);
  only.onclick=()=>{for(const cb of inputs)cb.checked=cb===input;sync();onChange()};
  input.onchange=()=>{sync();onChange()};row.append(label,only);list.append(row);
 }
 all.onclick=()=>{for(const cb of inputs)cb.checked=true;sync();onChange()};
 sync();
 return ()=>inputs.filter(input=>input.checked).map(input=>input.value);
}
function printParts(lines,ids){
 if(!ids)return lines;
 const available=[...new Set(lines.filter(l=>l.kind==='music').map(l=>l.part||''))];
 if(available.every(id=>ids.includes(id))||!available.some(id=>ids.includes(id)))return lines;
 const kept=Jianpu.filterParts(lines,ids);
 return ids.includes('')?kept:kept.filter(line=>line.kind!=='music'||line.part);
}

async function capturePrintPage(node,toCanvas,css){
    if(css){
     try{return await notationImage(node,css)}
     catch{/* Some WebViews restrict SVG images containing HTML. */}
    }
    const restoreInk=inlineSvgInk(node);
    let canvas;
    try{
     canvas=await toCanvas(node,{
      pixelRatio:300/96,backgroundColor:'#fff',skipFonts:true,includeStyleProperties:captureStyles,
      style:{margin:'0',boxShadow:'none',transform:'none'}
     });
     return {width:canvas.width,height:canvas.height,blob:await ImagePdf.jpeg(canvas,.98)};
    }finally{
     restoreInk();
     if(canvas)canvas.width=canvas.height=0;
    }
}

// Numbered notation is entirely local HTML and inline SVG. Carry its actual
// styles once per sheet instead of copying computed styles onto every note.
function notationStyles(){
 const rules=['*{box-sizing:border-box}[hidden]{display:none!important}'];
 try{
  for(const sheet of document.styleSheets){
   if(sheet.disabled||!sheet.href||!/(?:app-shell|modern|appearance)\.css(?:\?|$)/.test(sheet.href))continue;
   for(const rule of sheet.cssRules){
    if(/\.(?:jp-|anno-|print-sheet|print-row|score-print-page)/.test(rule.selectorText))rules.push(rule.cssText);
   }
  }
 }catch{return null}
 const css=rules.join('\n');
 if(!css.includes('.jp-digit')||!css.includes('.score-print-page'))return null;
 const root=getComputedStyle(document.documentElement);
 const style=make('style','');
 const vars=['--accent','--accent-text','--accent-soft','--blue','--font'].map(k=>k+':'+root.getPropertyValue(k)).join(';');
 style.textContent=css+'\n.score-print-page{margin:0;box-shadow:none;'+vars+'}';
 return new XMLSerializer().serializeToString(style);
}

async function notationImage(page,css){
 const w=page.clientWidth,h=page.clientHeight,markup=new XMLSerializer().serializeToString(page);
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'">'+
  '<foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml">'+css+markup+'</div></foreignObject></svg>';
 const image=new Image();
 image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
 await image.decode();
 const canvas=document.createElement('canvas');
 try{
  canvas.width=w*300/96;canvas.height=h*300/96;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  return {width:canvas.width,height:canvas.height,blob:await ImagePdf.jpeg(canvas,.98)};
 }finally{canvas.width=canvas.height=0}
}

// Share the print layout, without opening or mutating the workbench preview.
window.renderScorePrintPages=async function(score,queuePage,preset){
 const {toCanvas}=await import('./vendor/score-export/capture.mjs');
 const stage=make('div','score-print-measure');
 document.body.append(stage);
 const {edition,names,rules}=score.options.engraving;
 const parts=new Set(score.lines.filter(l=>l.kind==='music'&&l.part).map(l=>l.part));
 try{
  await document.fonts.ready;
  const sheets=await layoutPages(printCopy(printParts(score.lines,preset?.ids),score.options,score.printColors),score.kind,score.keyLabel,preset?.layout??{
   edition,names,ruleStyle:rules?'line':'none',gap:editions[edition].gap,
   size:parts.size>1&&score.kind==='jianpu'?19:24,title:20,meta:15,number:10,
   weights:{size:100,title:100,meta:100,number:100},families:{size:'',title:'',meta:'',number:''}
  },stage);
  if(!sheets.length)throw new Error('谱文没有可打印的页面');
  stage.remove();
  const css=score.kind==='jianpu'&&notationStyles();
  for(const sheet of sheets){
   await queuePage(async()=>{
    // Each in-flight capture needs its own host until the image is decoded.
    const page=make('div','score-print-page'),wrap=make('div','');
    wrap.style.cssText='position:fixed;top:0;left:-20000px;pointer-events:none';
    page.append(sheet);wrap.append(page);document.body.append(wrap);
    try{
     return (await capturePrintPage(page,toCanvas,css)).blob;
    }finally{wrap.remove()}
   });
  }
 }finally{stage.remove()}
};
window.printScoreSheet=function(lines,heading,caption,kind='jianpu',keyLabel,options=null){
 openScorePrintPreview(()=>({lines,heading,kind,keyLabel,options:options||{...window.scoreDisplayOptions?.(lines,'draft'),measureNumbers:Jianpu.numberMeasures(lines)}}));
};
window.openScorePrintPreview=function(readScore,optionsPanel,initialIds,initialLayout={},songPrint){
 const d=make('dialog','sheet score-print-dialog');
 d.setAttribute('aria-label','PDF 排版预览');
 d.innerHTML=`<div class="score-print-head">
  <h2>导出与打印</h2>
  <md-icon-button type="button" data-close class="sheet-close" aria-label="关闭" title="关闭"><span aria-hidden="true">×</span></md-icon-button>
 </div>
 <div class="score-print-work">
  <details class="print-settings">
   <summary>排版设置<small></small></summary>
   <div class="score-print-controls"></div>
  </details>
  <div class="score-print-view" tabindex="0" role="region" aria-label="A4 页面预览"><div class="score-print-paper"></div></div>
 </div>
 <div class="score-print-foot">
  <span role="status"></span>
  <div class="print-actions">
   <md-outlined-button type="button" data-print disabled><svg slot="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6zM17 11h1"/></svg>打印</md-outlined-button>
   <md-filled-button type="button" data-save disabled title="将当前排版保存为 PDF 文件"><svg slot="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>导出 PDF</md-filled-button>
  </div>
 </div>`;
 const controls=d.querySelector('.score-print-controls'),viewport=d.querySelector('.score-print-view'),paper=d.querySelector('.score-print-paper');
 const save=d.querySelector('[data-save]'),print=d.querySelector('[data-print]'),status=d.querySelector('[role=status]'),values={edition:initialLayout.edition??'classic',names:initialLayout.names??true,ruleStyle:initialLayout.ruleStyle??(initialLayout.rules===false?'none':'line')};
 if(songPrint){
  const heading=d.querySelector('h2');
  const batch=songPrint.batch;
  heading.className='cp-ellipsis';heading.textContent=batch?'统一排版 · '+batch.count+' 首':'导出排版 · '+songPrint.title;
  print.hidden=true;save.textContent=batch?'全局应用':'应用到本曲';
  save.title=batch?'应用到勾选的谱文':'仅用于整场 PDF';
 }
 const settings=d.querySelector('.print-settings'),wide=matchMedia('(min-width:641px)');
 const adapt=()=>{settings.open=wide.matches};adapt();wide.addEventListener('change',adapt);
 const editionField=make('label','pdf-field print-edition'),editionSelect=document.createElement('app-option-select');
 for(const [id,edition] of Object.entries(editions))editionSelect.add(new Option(edition.name,id));
 editionSelect.value=values.edition;
 if(!optionsPanel){
  optionsPanel=make('div','print-score-options');
  optionsPanel.innerHTML='<div class="print-basics"></div><div class="print-flow"><label class="pdf-switch">合并空小节<md-switch data-merge-rests></md-switch></label></div><div class="print-marks"></div>';
  const draft=readScore(),parts=draft.lines.filter(l=>l.name==='part').map(l=>l.value);
  const highlights=[...draft.options.partHighlights?.keys()||[]];
  optionsPanel._colors={parts,repeats:!!draft.options.repeatMarks,highlights,highlight:!!highlights.length,only:draft.options.highlightOnly};
 }
 controls.append(optionsPanel);
 editionField.append('谱面样式',editionSelect);optionsPanel.querySelector('.print-basics').append(editionField);
 const flow=optionsPanel.querySelector('.print-flow'),marks=optionsPanel.querySelector('.print-marks');
 const colors=optionsPanel._colors;
 if(marks&&colors){
  function colorSwitch(title,key){
   const wrap=make('label','pdf-switch'),control=make('md-switch','');
   control.selected=colors[key];control.dataset.color=key;
   wrap.append(title,control);marks.append(wrap);
   control.onchange=()=>{colors[key]=control.selected};
   return control;
  }
  colorSwitch('反复记号配色','repeats');
  if(songPrint?.batch)colorSwitch('保留各曲声部高亮','highlight');
  else if(colors.parts.length){
   const sw=colorSwitch('声部高亮','highlight'),choices=make('div','print-highlight-parts');
   marks.append(choices);
   const selected=new Set(colors.highlights);
   function syncColors(){
    choices.hidden=!sw.selected;
    colors.highlight=sw.selected;
    colors.highlights=[...selected];
    for(const chip of choices.children)chip.selected=selected.has(chip.dataset.part);
   }
   sw.onchange=()=>{
    const ids=filterParts?.();
    if(sw.selected&&![...selected].some(id=>!ids||ids.includes(id)))selected.add(ids?.find(Boolean)||colors.parts[0].id);
    syncColors();
   };
   for(const part of colors.parts){
    const chip=make('md-filter-chip','');
    chip.dataset.part=part.id;chip.label=part.name&&part.name!==part.id?part.id+' · '+part.name:part.id;
    chip.onclick=()=>{
     if(selected.has(part.id))selected.delete(part.id);else selected.add(part.id);
     sw.selected=selected.size>0;syncColors();source=null;queue();
    };
    choices.append(chip);
   }
   syncColors();
  }
 }
 const flowInfo=printGroup('flow','版式与分页',flow);
 const markInfo=marks&&printGroup('marks','谱面标记',marks);
 let frame=0,rendering=false,revision=0,pages=[],score=null,source=null,filterParts;
 let customSize=!!initialLayout.size;
 const fonts={
  size:{label:'正文',px:24,min:14,max:48,ratio:null},
  title:{label:'标题',px:20,min:12,max:48,ratio:20/24},
  meta:{label:'定调行',px:15,min:9,max:40,ratio:15/24},
  number:{label:'小节号',px:10,min:6,max:28,ratio:10/24}
 };
 const weights={size:100,title:100,meta:100,number:100};
 const px=font=>font.ratio===null?font.px:font.ratio*fonts.size.px;
 const tenth=value=>Math.round(value*10)/10;
 function slider(parent){
  const field=make('label','score-print-slider'),caption=document.createElement('span'),out=document.createElement('output'),input=document.createElement('md-slider');
  field.append(caption,out,input);parent.append(field);
  return {input,show(label,value,min,max,step,text){
   caption.textContent=label;input.setAttribute('aria-label',label);input.setAttribute('aria-valuetext',text);
   input.min=Math.min(min,value);input.max=Math.max(max,value);input.step=step;input.value=value;out.textContent=text;
  }};
 }
 const gap=slider(flow);
 flow.prepend(gap.input.parentElement);
 function setGap(value){values.gap=value;gap.show('谱行间距',value,0,40,1,value+' px')}
 setGap(initialLayout.gap??editions[values.edition].gap);
 gap.input.oninput=()=>{setGap(Number(gap.input.value));queue()};
 editionSelect.onchange=()=>{values.edition=editionSelect.value;setGap(editions[values.edition].gap);queue()};

 const panel=make('section','print-font-options');
 panel.innerHTML='<md-outlined-segmented-button-set class="print-font-parts material-tabs" aria-label="调整谱面部分"></md-outlined-segmented-button-set>'
  +'<label class="pdf-switch" data-link>按正文比例<md-switch></md-switch></label>'
  +'<label class="pdf-switch" data-numbers>显示小节号<md-switch></md-switch></label>';
 controls.append(panel);
 const fontInfo=printGroup('fonts','字体与字号',panel);
 const parts=panel.querySelector('.print-font-parts'),link=panel.querySelector('[data-link] md-switch'),numbers=panel.querySelector('[data-numbers] md-switch');
 const numberOption=optionsPanel?.querySelector('#pdfMeasures');
 const sizeSlider=slider(panel),weightSlider=slider(panel);
 let active='size',draftNumbers=null;
 const faceField=make('label','pdf-field print-face-field'),face=document.createElement('app-option-select');
 faceField.append('字体',face);face.add(new Option('随谱面样式',''));
 const catalog=SystemFonts.populate(face),custom=make('md-filled-text-field','print-custom-family'),fontStatus=make('small','print-font-status');
 custom.type='text';custom.placeholder='已安装的字体名称';custom.setAttribute('aria-label',custom.placeholder);
 custom.hidden=fontStatus.hidden=true;fontStatus.setAttribute('role','status');parts.after(faceField,custom,fontStatus);
 function syncFace(){
  face.options[0].textContent=active==='size'?'随谱面样式':'跟随正文字体';
  face.setAttribute('aria-label',fonts[active].label+'字体');
  face.value=fonts[active].family;custom.hidden=fontStatus.hidden=true;
 }
 face.onchange=async()=>{
  custom.hidden=true;fontStatus.hidden=true;
  if(face.value===catalog.customFont){
   custom.hidden=false;custom.value=fonts[active].family;custom.focus();custom.select();return;
  }
  if(face.value===catalog.readFonts){
   face.value=fonts[active].family;
   try{const count=await catalog.loadFonts();fontStatus.textContent='已读取 '+count+' 个字体系列'}
   catch{fontStatus.textContent='无法读取字体列表，可输入已安装的字体名称。'}
   fontStatus.hidden=false;return;
  }
  fonts[active].family=face.value;queue();
 };
 custom.onchange=()=>{
  const family=custom.value.replace(/[\x00-\x1f\x7f]/g,'').trim();
  if(family===catalog.customFont||family===catalog.readFonts)return;
  catalog.addFontOption(family);face.value=fonts[active].family=family;custom.hidden=true;queue();
 };
 custom.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();custom.blur();face.focus()}};
 for(const [id,font] of Object.entries(fonts)){
  font.family=initialLayout.families?.[id]||'';
  if(font.family)catalog.addFontOption(font.family);
  if(initialLayout.size){
   font.px=initialLayout[id];weights[id]=initialLayout.weights[id];
   font.ratio=initialLayout.ratios?.[id]??null;
  }
  const button=document.createElement('md-outlined-segmented-button');button.noCheckmark=true;button.dataset.part=id;button.setAttribute('label',font.label);parts.append(button);
  button.onclick=()=>{active=id;syncFace();syncFonts()};
 }
 function syncFonts(){
  const font=fonts[active],value=tenth(px(font)),relative=font.ratio!==null;
  for(const button of parts.children)button.selected=button.dataset.part===active;
  link.parentElement.hidden=active==='size';link.selected=relative;
  numbers.parentElement.hidden=active!=='number';numbers.selected=numberOption?.selected??draftNumbers??!!source?.opts.measureEvery;
  if(relative){
   const percent=tenth(font.ratio*100);
   sizeSlider.show(font.label+'比例',percent,20,200,0.1,percent+'% · '+value+' px');
  }else sizeSlider.show(font.label+'字号',value,font.min,font.max,0.1,value+' px');
  weightSlider.show(font.label+'粗细',weights[active],50,320,1,weights[active]+'%');
 }
 link.onchange=()=>{
  const font=fonts[active];font.px=px(font);font.ratio=link.selected?font.px/fonts.size.px:null;syncFonts();
 };
 numbers.onchange=()=>{
  if(numberOption){numberOption.click();return}
  draftNumbers=numbers.selected;source=null;queue();
 };
 numberOption?.addEventListener('change',syncFonts);
 sizeSlider.input.oninput=()=>{
  const font=fonts[active],value=Number(sizeSlider.input.value);
  if(active==='size')customSize=true;
  if(font.ratio!==null)font.ratio=value/100;else font.px=value;
  syncFonts();queue();
 };
 weightSlider.input.oninput=()=>{weights[active]=Number(weightSlider.input.value);syncFonts();queue()};
 syncFace();syncFonts();
 const switches=make('div','print-system-switches');
 const nameSwitch=make('label','pdf-switch'),showNames=document.createElement('md-switch');
 showNames.selected=values.names;
 showNames.onchange=()=>{values.names=showNames.selected};
 nameSwitch.append('乐器名称',showNames);
 const ruleField=make('label','pdf-field'),ruleSelect=document.createElement('app-option-select');
 ruleSelect.add(new Option('直线','line'));ruleSelect.add(new Option('方括号','bracket'));ruleSelect.add(new Option('隐藏','none'));
 ruleSelect.value=values.ruleStyle;
 ruleSelect.onchange=()=>{values.ruleStyle=ruleSelect.value};
 ruleField.append('段落线',ruleSelect);switches.append(nameSwitch,ruleField);
 flow.append(switches);
 function updateSummaries(){
  const notation=score.kind==='staff'?'五线谱':'简谱';
  settings.querySelector(':scope>summary small').textContent=notation+' · '+editions[values.edition].name;
  flowInfo.textContent='行距 '+values.gap+' px'+(optionsPanel.querySelector('#pdfReflow')?.selected?' · 连续':'');
  fontInfo.textContent='正文 '+fonts.size.px+' px';
  if(markInfo){
   const enabled=Array.from(marks.querySelectorAll('md-switch')).filter(el=>el.selected&&!el.disabled);
   markInfo.textContent=enabled.length>1?enabled.length+' 项开启':enabled[0]?.parentElement.textContent.trim()||'未开启';
  }
 }
 // Keep the expanded controls within the inspector, without scrolling the preview.
 controls.addEventListener('toggle',e=>{
  const group=e.target;
  if(!group.open||!group.matches('.print-group'))return;
  for(const other of controls.querySelectorAll('.print-group[open]'))if(other!==group)other.open=false;
  const scroller=wide.matches?settings:controls;
  const top=group.getBoundingClientRect().top-scroller.getBoundingClientRect().top;
  if(top<0||top+group.offsetHeight>scroller.clientHeight)scroller.scrollTop+=top;
 },true);
 optionsPanel.addEventListener('change',e=>{
  if(editionField.contains(e.target)||gap.input===e.target||e.target.closest('.print-part-picker'))return;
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
  revision++;save.disabled=print.disabled=true;
  if(!frame&&!rendering)frame=requestAnimationFrame(render);
 }
 let renderedLayout;
 async function render(){
  frame=0;if(!d.open)return;
  const id=revision;
  rendering=true;
  try{
   if(!source){
    score=readScore();
    if(filterParts===undefined)filterParts=songPrint?.batch?()=>initialIds:exportPartPicker(settings,score,initialIds,()=>{source=null;queue()});
    const filtered=printParts(score.lines,filterParts?.());
    if(colors){
     const visible=new Set(filtered.map(l=>l.part));
     for(const chip of marks.querySelectorAll('[data-part]'))chip.hidden=!visible.has(chip.dataset.part);
    }
    source=printCopy(filtered,score.options,colors);
    if(!customSize){
     const ensemble=score.kind==='jianpu'&&new Set(source.lines.filter(line=>line.kind==='music'&&line.part).map(line=>line.part)).size>1;
     fonts.size.px=ensemble?19:24;
     syncFonts();
    }
    const merge=optionsPanel.querySelector('[data-merge-rests]');
    if(merge){
     if(!merge.hasAttribute('data-ready')){merge.selected=!!source.opts.mergeRests;merge.setAttribute('data-ready','')}
     source.opts.mergeRests=merge.selected;
    }
    if((source.opts.mergeRests||draftNumbers)&&!source.opts.measureNumbers)source.opts.measureNumbers=Jianpu.numberMeasures(source.lines);
    if(draftNumbers!==null){
     source.opts.measureEvery=draftNumbers?(source.opts.measureEvery||4):0;
    }
    numbers.selected=!!source.opts.measureEvery;
    nameSwitch.hidden=!songPrint?.batch&&!source.lines.some(l=>l.kind==='music'&&l.part);
   }
   updateSummaries();
   const sizes=Object.fromEntries(Object.entries(fonts).map(([key,font])=>[key,tenth(px(font))]));
   const families=Object.fromEntries(Object.entries(fonts).map(([part,font])=>[part,font.family]));
   const layout={...values,...sizes,families,ink:weights.size,weights:{...weights}};
   const result=await layoutPages(source,score.kind,score.keyLabel,layout,stage);
   if(!d.open||id!==revision)return;
   renderedLayout=layout;
   pages=result;
   paper.replaceChildren(...pages.map((sheet,i)=>{const page=make('div','score-print-page');page.setAttribute('aria-label','第 '+(i+1)+' 页');page.append(sheet);return page}));
   status.textContent='A4 · 共 '+pages.length+' 页';fit();save.disabled=print.disabled=!pages.length;
  }catch(error){if(id===revision)status.textContent='预览失败：'+error.message}
  finally{
   stage.replaceChildren();rendering=false;
   if(d.open&&id!==revision)frame=requestAnimationFrame(render);
  }
 }
 save.onclick=async()=>{
  if(save.disabled)return;
  if(songPrint){
   settings.inert=true;save.disabled=true;
   try{
    const ratios=Object.fromEntries(Object.entries(fonts).map(([key,font])=>[key,font.ratio]));
    await songPrint.apply({layout:{...renderedLayout,ratios},ids:filterParts?.()??null});
    close();
   }catch(e){settings.inert=false;save.disabled=false;status.textContent=e.message}
   return;
  }
  const pageNodes=Array.from(paper.children),size=ImagePdf.pageSize(false);
  const wasInert=settings.inert;
  settings.inert=true;save.disabled=print.disabled=true;
  try{
   const {toCanvas}=await import('./vendor/score-export/capture.mjs');
   await document.fonts.ready;
   const css=score.kind==='jianpu'&&notationStyles();
   const pdf=await ImagePdf.writePdf(pageNodes.map(()=>size),async(_,i)=>{
    if(!d.open)throw new Error('已取消导出');
    status.textContent='正在导出第 '+(i+1)+' / '+pageNodes.length+' 页';
    return capturePrintPage(pageNodes[i],toCanvas,css);
   });
   if(!d.open)return;
   const name=(score.heading||'简谱').replace(/[\\/:*?"<>|\u0000-\u001F]/g,'_').slice(0,120);
   const saved=await Platform.saveBlob(pdf,name+'.pdf','application/pdf');
   status.textContent=saved===false?'已取消保存':Platform.kind==='android'?'请在系统文件窗口确认保存':'PDF 已导出，共 '+pageNodes.length+' 页';
  }catch(error){if(d.open)status.textContent='导出失败：'+error.message}
  finally{settings.inert=wasInert;save.disabled=print.disabled=!pages.length}
 };
 print.onclick=async()=>{
  if(save.disabled)return;
  let area=document.getElementById('printArea');if(!area){area=make('div','');area.id='printArea';document.body.append(area)}
  area.replaceChildren(...Array.from(paper.children));document.body.classList.add('print-one');close();
  try{await Platform.printScore(score.heading)}catch(error){await AppDialogs.notice(error.message)}
 };
 function dispose(){wide.removeEventListener('change',adapt);cancelAnimationFrame(frame);resize.disconnect();stage.remove();d.remove()}
 function close(){d.removeEventListener('close',dispose);d.close();dispose()}
 d.querySelector('[data-close]').onclick=close;
 d.addEventListener('close',dispose,{once:true});
 d.showModal();status.textContent='正在排版…';queue();
};
})();
// Modified by AI on 2027-01-01 11:55:21
