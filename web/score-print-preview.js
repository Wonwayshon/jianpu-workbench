'use strict';
(() => {
const width=700, pageHeight=1024; // CSS pixels inside A4 with 12 mm margins (273 mm high).
// Spacing is in engraving units for abcjs and CSS pixels between printed systems.
const editions={
 classic:{name:'出版刻谱',gap:12,systemSep:52,staffSep:26,staffScale:1,minSpacing:1.15,stroke:0},
 compact:{name:'紧凑合奏',gap:2,systemSep:36,staffSep:15,staffScale:.88,minSpacing:1,stroke:-.08},
 reading:{name:'舒展视奏',gap:28,systemSep:68,staffSep:32,staffScale:1.18,minSpacing:1.55,stroke:.12}
};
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
 if(options.implicitKey)opts.implicitKey={...options.implicitKey,before:cloned[lines.indexOf(options.implicitKey.before)]||cloned.find(l=>l.kind==='music')};
 for(const name of ['annotations','measureNumbers','beatGuides'])if(opts[name]){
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
   continue;
  }
  group.push(line);
  if(line.kind==='meta'&&['key','origKey','time','tempo'].includes(line.name))context.set(line.name,line);
 }
 if(group.some(l=>l.kind==='music')||!result.length)result.push(group);
 return result;
}

// A solo part can continue across source systems. Keep tempo, key, page and repeat boundaries.
function flowSolo(lines){
 if(new Set(lines.filter(l=>l.kind==='music').map(l=>l.part)).size!==1)return lines;
 const out=[];let previous=null,blanks=[];
 for(const line of lines){
  if(line.kind==='blank'){blanks.push(line);continue}
  const first=line.tokens?.find(t=>t.t!=='space');
  if(line.kind==='music'&&previous&&first?.t!=='bar'&&first?.t!=='volta'
     &&previous.tokens.findLast(t=>t.t!=='space')?.text==='|'&&previous.tokens.length+line.tokens.length<=2048){
   // Limit each run so live slider changes also work for book-length scores.
   previous.tokens=previous.tokens.concat(line.tokens);
  }else{
   out.push(...blanks);
   previous=line.kind==='music'?{...line}:null;
   out.push(previous||line);
  }
  blanks=[];
 }
 return out;
}

// Choose the fewest feasible rows, then distribute their spare space as evenly as possible.
function measureBreaks(columns,available){
 const count=columns.length,plans=Array(count+1);
 plans[count]={rows:0,cost:0};
 for(let start=count-1;start>=0;start--){
  let used=0;
  for(let end=start+1;end<=count;end++){
   used+=columns[end-1];
   if(end>start+1&&used>available)break;
   const rows=1+plans[end].rows,spare=Math.max(0,available-used);
   const singlePenalty=end===start+1?spare*spare:0;
   const cost=spare*spare+singlePenalty+plans[end].cost,best=plans[start];
   if(!best||rows<best.rows||rows===best.rows&&cost<best.cost)plans[start]={rows,cost,end};
  }
 }
 const breaks=[0];
 while(breaks.at(-1)<count)breaks.push(plans[breaks.at(-1)].end);
 return breaks;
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
  if(count<2){block.classList.toggle('print-single-measure',count===1);continue}
  const inset=node=>{const css=getComputedStyle(node);return ['paddingLeft','paddingRight','borderLeftWidth','borderRightWidth'].reduce((n,key)=>n+(parseFloat(css[key])||0),0)};
  const available=sheet.clientWidth-(ensemble?inset(block):0)-Math.max(...voices.map(v=>inset(v.row)+v.prefix.reduce((n,item)=>n+sizeOf(item),0)));
  const columns=Array.from({length:count},(_,i)=>Math.max(...voices.map(v=>v.measures[i]?.width||0)));
  const breaks=measureBreaks(columns,available);
  if(breaks.length===2)continue;
  const replacement=document.createDocumentFragment();
  for(let i=0;i<breaks.length-1;i++){
   const system=ensemble?block.cloneNode(false):null;
   for(const {row,prefix,measures,continuations} of voices){
    const part=row.cloneNode(false);
    (system||part).classList.toggle('print-single-measure',breaks[i+1]-breaks[i]===1);
    part._musicLine=row._musicLine;part._printLines=continuations;continuations.push(part);
    for(const item of prefix)if(!i||item.matches('.jp-part-label'))part.append(item.cloneNode(true));
    for(const m of measures.slice(breaks[i],breaks[i+1]))part.append(...m.nodes);
    (system||replacement).append(part);
   }
   if(system)replacement.append(system);
  }
  block.replaceWith(replacement);
 }
 // Printed numbers use local clearance instead of a permanent lane above every wrapped row.
 for(const row of sheet.querySelectorAll('.jp-numbered-line'))row.classList.remove('jp-numbered-line');
 for(const label of sheet._measureLabels)label.row=label.anchor.closest('.jp-line')||label.row;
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
 const obstacles=rects(staff?'path,text':'.jp-digit,.jp-acc,.jp-up i,.jp-cdots i,.jp-breath,.jp-orn,.jp-anno,.jp-beat-guide,.jp-slurs path,.jp-tuplet,.jp-repeat,.jp-volta,.jp-aug,.jp-part-label');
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
  svg.setAttribute('viewBox',[view.x,view.y-units,view.width,view.height+units].join(' '));
  svg.setAttribute('height',Number(svg.getAttribute('height'))+extra);
  row.style.height=bounds.height+extra+'px';
 }else row.style.marginTop=(parseFloat(getComputedStyle(row).marginTop)||0)+extra+'px';
}

async function layoutPages(source,kind,keyLabel,values,stage){
 const pages=[],edition=editions[values.edition];
 for(const group of sections(source.lines,kind==='staff')){
  const sheet=make('div','print-sheet');sheet.dataset.edition=values.edition;
  sheet.classList.toggle('print-hide-names',!values.names);
  sheet.dataset.ruleStyle=values.ruleStyle;
  sheet.classList.toggle('print-hide-rules',values.ruleStyle==='none');
  for(const [part,family] of Object.entries(values.families)){
   if(family)sheet.style.setProperty('--print-face-'+part,SystemFonts.cssFamily(family)+', sans-serif');
  }
  stage.replaceChildren(sheet);
  sheet.style.setProperty('--print-meta',values.meta+'px');
  sheet.style.setProperty('--print-size',values.size+'px');sheet.style.setProperty('--print-title',values.title+'px');
  const scaleToPaper=kind==='staff'?values.size*edition.staffScale/24:1;
  for(const [part,ink] of Object.entries(values.weights)){
   sheet.style.setProperty('--'+part+'-stroke-width',Math.abs(ink-100)/(100*scaleToPaper)+'px');
   sheet.style.setProperty('--'+part+'-stroke-color',ink<100?'white':'currentColor');
  }
  sheet.style.setProperty('--print-number',values.number/scaleToPaper+'px');
  let rows;
  if(kind==='staff'){
   const size=values.size*edition.staffScale;
   const style=getComputedStyle(sheet);
   const faces=Object.fromEntries(Object.keys(values.families).map(part=>[part,style.getPropertyValue('--print-face-'+part).trim()]));
   await Staff.render(sheet,group,{...source.opts,keyLabel,width:width*24/size,responsive:false,printLayout:{...edition,...values,faces,rules:values.ruleStyle!=='none',size}});
   rows=[...sheet.querySelector('.staff-inner').children];
  }else{
   let lines=group;
   const key=source.opts.implicitKey,index=key?group.indexOf(key.before):-1;
   if(index>=0&&!group.slice(0,index).some(l=>l.kind==='meta'&&l.name==='key'))lines=[...group.slice(0,index),key.line,...group.slice(index)];
   Jianpu.render(sheet,flowSolo(lines),{...source.opts,implicitKey:null,fit:false,wrapMeasures});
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

function exportPartPicker(settings,score,initialIds,onChange){
 const available=new Set(score.lines.filter(l=>l.kind==='music').map(l=>l.part||''));
 if(available.size<2)return null;
 const names=new Map((score.options?.partNames||[]).map(p=>[p.id,p.name]));
 for(const line of score.lines)if(line.kind==='meta'&&line.name==='part')names.set(line.value.id,line.value.name);
 const box=make('details','print-part-picker'),summary=document.createElement('summary');
 const caption=document.createElement('span'),count=document.createElement('small');
 caption.textContent='导出声部';summary.append(caption,count);box.append(summary);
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
 settings.querySelector('.print-tabs').before(box);sync();
 return lines=>{
  const ids=inputs.filter(input=>input.checked).map(input=>input.value);
  if(ids.length===inputs.length)return lines;
  const kept=Jianpu.filterParts(lines,ids);
  return ids.includes('')?kept:kept.filter(line=>line.kind!=='music'||line.part);
 };
}

window.printScoreSheet=function(lines,heading,caption,kind='jianpu',keyLabel,options=null){
 openScorePrintPreview(()=>({lines,heading,kind,keyLabel,options:options||{...window.scoreDisplayOptions?.(lines),measureNumbers:Jianpu.numberMeasures(lines)}}));
};
window.openScorePrintPreview=function(readScore,optionsPanel,initialIds){
 const d=make('dialog','sheet score-print-dialog');
 d.setAttribute('aria-label','PDF 排版预览');
 d.innerHTML='<div class="score-print-head"><h2>PDF 排版预览</h2><md-icon-button type="button" data-close class="sheet-close" aria-label="关闭" title="关闭"><span aria-hidden="true">×</span></md-icon-button></div>'
  +'<div class="score-print-work"><details class="print-settings"><summary>排版设置</summary><md-outlined-segmented-button-set class="print-tabs material-tabs" aria-label="预览设置"><md-outlined-segmented-button no-checkmark data-panel="layout" aria-pressed="true" selected label="排版"></md-outlined-segmented-button><md-outlined-segmented-button no-checkmark data-panel="marks" aria-pressed="false" label="谱面显示"></md-outlined-segmented-button></md-outlined-segmented-button-set><div class="score-print-controls"></div></details><div class="score-print-view" aria-label="A4 页面预览"><div class="score-print-paper"></div></div></div>'
  +'<div class="score-print-foot"><span role="status"></span><div class="print-actions"><md-outlined-button type="button" data-save disabled title="将当前排版保存为 PDF 文件">导出 PDF</md-outlined-button><md-filled-button type="button" data-print disabled>打印</md-filled-button></div></div>';
 const controls=d.querySelector('.score-print-controls'),viewport=d.querySelector('.score-print-view'),paper=d.querySelector('.score-print-paper');
 const save=d.querySelector('[data-save]'),print=d.querySelector('[data-print]'),status=d.querySelector('[role=status]'),values={edition:'classic',names:true,ruleStyle:'line'};
 const settings=d.querySelector('.print-settings'),wide=matchMedia('(min-width:641px)');
 const adapt=()=>{settings.open=wide.matches};adapt();wide.addEventListener('change',adapt);
 const editionField=make('label','pdf-field print-edition'),editionSelect=document.createElement('app-option-select');
 for(const [id,edition] of Object.entries(editions))editionSelect.add(new Option(edition.name,id));
 editionField.append('谱面样式',editionSelect);controls.append(editionField);
 let frame=0,rendering=false,revision=0,pages=[],score=null,source=null,filterParts;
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
 const gap=slider(controls);
 function setGap(value){values.gap=value;gap.show('谱行间距',value,0,40,1,value+' px')}
 setGap(editions.classic.gap);
 gap.input.oninput=()=>{setGap(Number(gap.input.value));queue()};
 editionSelect.onchange=()=>{values.edition=editionSelect.value;setGap(editions[values.edition].gap);queue()};

 const panel=make('section','print-font-options');
 panel.innerHTML='<h3>字号与粗细</h3><md-outlined-segmented-button-set class="print-font-parts material-tabs" aria-label="调整谱面部分"></md-outlined-segmented-button-set>'
  +'<label class="pdf-switch" data-link>按正文比例<md-switch></md-switch></label>'
  +'<label class="pdf-switch" data-numbers>显示小节号<md-switch></md-switch></label>';
 controls.append(panel);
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
  font.family='';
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
  if(font.ratio!==null)font.ratio=value/100;else font.px=value;
  syncFonts();queue();
 };
 weightSlider.input.oninput=()=>{weights[active]=Number(weightSlider.input.value);syncFonts();queue()};
 syncFace();syncFonts();
 if(!optionsPanel){
  optionsPanel=make('div','print-score-options');
  optionsPanel.innerHTML='<div class="print-option-fields"><label class="pdf-switch">合并空小节<md-switch data-merge-rests></md-switch></label></div>';
 }
 optionsPanel.hidden=true;settings.append(optionsPanel);
 for(const button of settings.querySelectorAll('[data-panel]'))button.onclick=()=>{
  const layout=button.dataset.panel==='layout';controls.hidden=!layout;optionsPanel.hidden=layout;
  for(const tab of settings.querySelectorAll('[data-panel]'))tab.selected=tab===button;
 };
 const switches=make('div','print-system-switches');
 const nameSwitch=make('label','pdf-switch'),showNames=document.createElement('md-switch');
 showNames.selected=true;
 showNames.onchange=()=>{values.names=showNames.selected};
 nameSwitch.append('乐器名称',showNames);
 const ruleField=make('label','pdf-field'),ruleSelect=document.createElement('app-option-select');
 ruleSelect.add(new Option('直线','line'));ruleSelect.add(new Option('方括号','bracket'));ruleSelect.add(new Option('隐藏','none'));
 ruleSelect.onchange=()=>{values.ruleStyle=ruleSelect.value};
 ruleField.append('段落线',ruleSelect);switches.append(nameSwitch,ruleField);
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
  revision++;save.disabled=print.disabled=true;
  if(!frame&&!rendering)frame=requestAnimationFrame(render);
 }
 async function render(){
  frame=0;if(!d.open)return;
  const id=revision;
  rendering=true;
  try{
   if(!source){
    score=readScore();
    if(filterParts===undefined)filterParts=exportPartPicker(settings,score,initialIds,()=>{source=null;queue()});
    source=printCopy(filterParts?filterParts(score.lines):score.lines,score.options);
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
    nameSwitch.hidden=!source.lines.some(l=>l.kind==='music'&&l.part);
   }
   const sizes=Object.fromEntries(Object.entries(fonts).map(([key,font])=>[key,tenth(px(font))]));
   const families=Object.fromEntries(Object.entries(fonts).map(([part,font])=>[part,font.family]));
   const result=await layoutPages(source,score.kind,score.keyLabel,{...values,...sizes,families,ink:weights.size,weights:{...weights}},stage);
   if(!d.open||id!==revision)return;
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
  const pageNodes=Array.from(paper.children),size=ImagePdf.pageSize(false);
  const wasInert=settings.inert;
  settings.inert=true;save.disabled=print.disabled=true;
  try{
   const {toCanvas}=await import('./vendor/score-export/capture.mjs');
   await document.fonts.ready;
   const pdf=await ImagePdf.writePdf(pageNodes.map(()=>size),async(_,i)=>{
    if(!d.open)throw new Error('已取消导出');
    status.textContent='正在导出第 '+(i+1)+' / '+pageNodes.length+' 页';
    // SVG subtrees are copied as native SVG. Preserve the typography and strokes
    // that the engraving inherits from the page stylesheet.
    for(const el of pageNodes[i].querySelectorAll('svg :is(path,line,rect,circle,text,tspan)')){
     const css=getComputedStyle(el);
     for(const prop of ['color','fill','stroke','stroke-width','font-family','font-size','font-weight','font-style'])
      el.style.setProperty(prop,css.getPropertyValue(prop));
    }
    const canvas=await toCanvas(pageNodes[i],{
     pixelRatio:300/96,backgroundColor:'#fff',skipFonts:true,
     style:{margin:'0',boxShadow:'none',transform:'none'}
    });
    try{return {width:canvas.width,height:canvas.height,blob:await ImagePdf.jpeg(canvas,.98)}}
    finally{canvas.width=canvas.height=0}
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
// Modified by AI on 2026-12-10 01:08:29
