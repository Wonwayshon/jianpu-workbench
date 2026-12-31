'use strict';
(() => {
const data=window.FLUTE_FINGERINGS;if(!data)return;
const {el:html,svg:el}=window.ChartBrowser;
const SHARP=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'],FLAT=['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'];
const JP_SHARP=['1','♯1','2','♯2','3','4','♯4','5','♯5','6','♯6','7'],JP_FLAT=['1','♭2','2','♭3','3','4','♭5','5','♭6','6','♭7','7'];
// All three views share the same key centres. The thumb and foot levers
// wrap around adjacent keys so they stay recognisable even at list scale.
const mainKey=(x,name,label)=>({shape:'circle',cx:x,cy:96,r:48,name,label,lx:x,ly:109,ls:38});
const sideKey=(x,name,label)=>({shape:'rect',x:x-10,y:132,w:20,h:50,name,label,lx:x,ly:216});
const KEYS={
 L1:mainKey(59,'左手食指','食'),
 Tb:{shape:'path',d:'M70 172 Q70 151 85 151 H169 V165 H99 V184 Q99 196 91 196 H79 Q70 196 70 186 Z',name:'左手拇指 B 键',label:'B',lx:204,ly:168},
 Tbb:{shape:'rect',x:108,y:174,w:61,h:20,name:'左手拇指 B♭ 键',label:'B♭',lx:204,ly:201},
 L2:mainKey(181,'左手中指','中'),
 L3:mainKey(303,'左手无名指','无'),
 Gs:{shape:'path',d:'M306 21 Q306 8 317 8 H335 Q357 8 357 26 V54 H342 V40 H317 Q306 40 306 31 Z',name:'左手小指 G♯ 键',label:'G♯',lx:331,ly:-6},
 CsT:{shape:'rect',x:393,y:10,w:20,h:40,name:'C♯ 颤音键',label:'C♯颤',lx:406,ly:-5},
 BbL:sideKey(403,'右手食指 B♭ 侧键','B♭侧'),
 R1:mainKey(463,'右手食指','食'),
 DT:sideKey(524,'D 颤音键（右手 1、2 指之间）','D颤'),
 R2:mainKey(585,'右手中指','中'),
 DsT:sideKey(646,'D♯ 颤音键（右手 2、3 指之间）','D♯颤'),
 R3:mainKey(707,'右手无名指','无'),
 Eb:{shape:'path',d:'M816 48 H831 V120 Q831 144 818 144 H801 Q787 144 787 126 V99 Q787 77 806 77 H816 Z',name:'右手小指 E♭ 键',label:'E♭',lx:809,ly:116,ls:18},
 Cs:{shape:'rect',x:841,y:48,w:94,h:16,name:'右手小指 C♯ 键',label:'C♯',lx:888,ly:61,ls:14},
 C:{shape:'rect',x:841,y:74,w:94,h:16,name:'右手小指 C 键',label:'C',lx:888,ly:87,ls:14},
 B:{shape:'path',d:'M841 118 Q841 101 860 101 H935 V115 H905 V126 Q905 144 887 144 H860 Q841 144 841 133 Z',name:'右手小指 B 键',label:'B',lx:875,ly:130,ls:19},
 Gz:{shape:'rect',x:869,y:20,w:66,h:16,name:'B 尾 gizmo 键',label:'辅助 C',lx:899,ly:10,ls:18}
};
const $=id=>document.getElementById(id);
const foot=$('fluteFoot'),csTrill=$('fluteCsTrill'),gizmo=$('fluteGizmo');
try{
 const prefs=JSON.parse(localStorage.getItem('flute.fluteChart'));
 if(prefs){foot.value=prefs.foot==='c'?'c':'b';csTrill.selected=prefs.csTrill===true;gizmo.selected=prefs.gizmo!==false}
}catch{}
function hasKey(id){
 if(id==='CsT')return csTrill.selected;
 // Material may still have an empty value on first render. B is the default.
 if(id==='B')return foot.value!=='c';
 if(id==='Gz')return hasKey('B')&&gizmo.selected;
 return true;
}
const supports=spec=>spec.split(' ').every(token=>hasKey(token.replace(/\*$/,'')));
function parse(spec){const pressed=new Set(),trill=new Set();for(const t of spec.split(' ')){if(!t)continue;if(t.endsWith('*'))trill.add(t.slice(0,-1));else pressed.add(t)}return {pressed,trill}}
function keyShape(id,k,state){
 const attrs={class:'flute-key '+state,'data-flute-key':id};
 if(k.shape==='circle')return el('circle',{cx:k.cx,cy:k.cy,r:k.r,...attrs});
 if(k.shape==='path')return el('path',{d:k.d,...attrs});
 return el('rect',{x:k.x,y:k.y,width:k.w,height:k.h,rx:Math.min(k.w,k.h)*.44,...attrs});
}
function keyLabel(k){
 const t=el('text',{x:k.lx,y:k.ly,'text-anchor':'middle','font-size':k.ls||26,class:'flute-key-label'});
 t.textContent=k.label;
 return t;
}
const keyGroups=[
 ['左手',['L1','L2','L3','Gs','Tb','Tbb'],'0 -34 370 248'],
 ['右手',['R1','R2','R3','BbL','DT','DsT','CsT'],'358 -34 410 262'],
 ['尾键',['Eb','Cs','C','B','Gz'],'778 -10 166 162']
];
function diagram(spec){
 const {pressed,trill}=parse(spec);
 const svg=el('svg',{viewBox:'0 0 946 206',class:'flute-keys','aria-hidden':'true'});
 svg.append(el('path',{d:'M374 35V159',class:'flute-dividers'}));
 for(const [id,k] of Object.entries(KEYS)){
  if(hasKey(id))svg.append(keyShape(id,k,trill.has(id)?'trill':pressed.has(id)?'pressed':'open'));
 }
 return svg;
}
function legendGroup([label,keys,viewBox]){
 const row=html('div','key-hand'),svg=el('svg',{viewBox,class:'flute-keys',role:'img'});
 const visible=keys.filter(hasKey);
 svg.setAttribute('aria-label',visible.map(id=>KEYS[id].name).join('、'));
 for(const id of visible)svg.append(keyShape(id,KEYS[id],'open'),keyLabel(KEYS[id]));
 row.append(html('b',null,label),svg);
 return row;
}
function describe(spec){
 const {pressed,trill}=parse(spec);const names=ids=>Object.keys(KEYS).filter(id=>ids.has(id)).map(id=>KEYS[id].name).join('、');
 return `按下：${names(pressed)||'全部放开'}${trill.size?`；颤音时反复按放：${names(trill)}`:''}`;
}
function noteName(m){const pc=m%12,oct=Math.floor(m/12)-1;return SHARP[pc]===FLAT[pc]?`${SHARP[pc]}${oct}`:`${SHARP[pc]}${oct} / ${FLAT[pc]}${oct}`}
const clef='M8 34 C3 32 4 25 9 22 C15 18 20 13 18 6 C16 0 12 11 11 17 C10 24 16 34 15 41 C14 47 7 46 7 42 C7 40 10 39 11 42 M8 31 C7 26 12 24 16 27 C21 31 16 37 11 36 C8 36 6 35 5 33';
function staffPitch(m){
 const pc=m%12,oct=Math.floor(m/12)-1;
 const names=SHARP[pc]===FLAT[pc]?[SHARP[pc]]:[SHARP[pc],FLAT[pc]];
 const steps=names.map(name=>oct*7+'CDEFGAB'.indexOf(name[0])-30);
 const y=step=>37-step*3.5;
 // The clef tail reaches y=45.25 before stroking. Leave room for the
 // rounded stroke and for accidentals extending beyond the noteheads.
 const padding=names.length>1?13:6;
 const top=Math.min(0,...steps.map(step=>y(step)-padding));
 const bottom=Math.max(50,...steps.map(step=>y(step)+padding));
 const svg=el('svg',{viewBox:`0 ${top} 84 ${bottom-top}`,class:'flute-staff-pitch','aria-hidden':'true'});
 svg.append(el('path',{d:[0,2,4,6,8].map(step=>`M1 ${y(step)}H83`).join(' '),class:'flute-staff-lines'}));
 // The curl sits on G4, the line named by the treble clef.
 svg.append(el('path',{d:clef,class:'flute-staff-clef'}));
 names.forEach((name,i)=>{
  const step=steps[i],cx=names.length===1?54:37+i*32,cy=y(step);
  for(let ledger=step<0?-2:10;step<0?ledger>=step:ledger<=step;ledger+=step<0?-2:2){
   svg.append(el('path',{d:`M${cx-7} ${y(ledger)}h14`,class:'flute-staff-ledger'}));
  }
  const acc=name.slice(1);
  if(acc){
   const label=el('text',{x:cx-10,y:cy+4,class:'flute-staff-acc'});label.textContent=acc;svg.append(label);
  }
  svg.append(el('ellipse',{cx,cy,rx:4.8,ry:3.4,transform:`rotate(-18 ${cx} ${cy})`,class:'flute-staff-note'}));
 });
 return svg;
}
function jianpuPart(text,rel){
 const box=html('span','jp');const acc=text.length>1?text[0]:'';if(acc)box.append(html('span','jp-acc',acc));
 const digit=html('span','jp-digit',text.slice(-1));
 if(rel){const dots=html('span','jp-dots '+(rel>0?'up':'down'));for(let i=0;i<Math.abs(rel);i++)dots.append(html('i',null,'•'));digit.append(dots)}
 box.append(digit);return box;
}
function jianpu(m){
 const pc=m%12,rel=Math.floor(m/12)-5,wrap=html('span','jp-group');
 wrap.append(jianpuPart(JP_SHARP[pc],rel));
 if(JP_SHARP[pc]!==JP_FLAT[pc]){wrap.append(html('span','jp-sep','/'));wrap.append(jianpuPart(JP_FLAT[pc],rel))}
 return wrap;
}
function pitchCell(m,interval){
 const head=html('div','flute-note'),labels=html('div','flute-pitch-labels');
 if(interval)head.append(html('span','flute-interval',interval));
 labels.append(jianpu(m),html('small',null,noteName(m)));
 head.append(staffPitch(m),labels);
 return head;
}
const fingerings=new WeakMap();
const basic=ChartBrowser.create($('fluteBasic'),'长笛',['低音区','中音区','高音区']);
const trills=ChartBrowser.create($('fluteTrillList'),'长笛颤音');
const setup=$('fluteConfig'),close=AppSheets.closeButton();
setup.querySelector('.sheet-head').append(close);
close.onclick=()=>setup.close();
$('fluteOptions').onclick=()=>setup.showModal();
function keyGuide(spec,midi,lower){
 const {pressed,trill}=parse(spec);
 const score=html('div','key-pitch');
 if(lower!=null)score.append(staffPitch(lower),jianpu(lower),html('span','pitch-to','至'));
 score.append(staffPitch(midi),jianpu(midi));
 const pic=html('div','key-picture');
 pic.append(diagram(spec));
 const hands=html('div','key-actions');
 // The smaller levers are hard to read at instrument scale. Mirror them as
 // full-size labels below the diagram, in playing order for each hand.
 const short={Tb:'拇 B',Tbb:'拇 B♭',Gs:'小 G♯',Gz:'辅助 C',BbL:'B♭ 侧',CsT:'C♯ 颤',DT:'D 颤',DsT:'D♯ 颤'};
 for(const [label,keys] of keyGroups){
  const row=html('div','key-hand'),marks=html('div','key-marks');
  for(const id of keys){
   if(!hasKey(id))continue;
   const moving=trill.has(id),down=pressed.has(id);
   const text=html('span',moving?'trill':down?'pressed':'open',short[id]||KEYS[id].label);
   text.title=KEYS[id].name+' · '+(moving?'反复按放':down?'按下':'放开');
   text.setAttribute('role','img');text.setAttribute('aria-label',text.title);
   marks.append(text);
  }
  row.append(html('b',null,label),marks);
  hands.append(row);
 }
 const hint=trill.size?'反复按放：'+[...trill].map(id=>KEYS[id].name).join('、'):'实心按下，空心放开';
 hands.append(html('p',trill.size?'trill-instruction':'subtle',hint));
 const browse=html('md-outlined-button','flute-detail-browse','滑动查看');
 browse.onclick=openReader;
 return [score,pic,hands,browse];
}
function fingeringFigure(spec,caption,midi,lower){
 const isTrill=lower!=null;
 const name=(isTrill?noteName(lower)+' → ':'')+noteName(midi);
 const button=(isTrill?trills:basic).pattern({
  name,caption,description:describe(spec),diagram:diagram(spec),
  audio:{midi:lower??midi,upper:isTrill?midi:null,timbre:'concertFlute'},
  hint:['基本指法','基本'].includes(caption)?'':caption,draw:()=>keyGuide(spec,midi,lower)
 });
 fingerings.set(button,{button,spec,caption,midi:lower??midi,upper:lower==null?null:midi});
 return button;
}

function renderBasic(){
 const start=hasKey('B')?59:60;
 const host=$('fluteBasic');host.replaceChildren();
 for(const [title,range,lo,hi] of [['低音区',`${noteName(start)}–C♯5`,start,73],['中音区','D5–C♯6',74,85],['高音区','D6–C7',86,96]]){
  const card=html('section','card fingering-group');const h=html('h2',null,title);h.append(html('span','subtle',range));card.append(h);
  for(const [m,list] of data.basic){
   if(m<lo||m>hi)continue;
   const playable=list.filter(([spec])=>supports(spec));
   // WFG lists this C7 fingering for C foot. It also gives players a starting point without a gizmo.
   if(m===96&&!hasKey('Gz'))playable.push(['L1 L2 L3 Gs R1',foot.value==='c'?'C 尾基本指法':'无辅助键 · 试用指法']);
   if(!playable.length)continue;
   const row=html('div','flute-row'),note=pitchCell(m);row.append(note);
   const variants=html('div','chart-variants');playable.forEach(([spec,note],i)=>variants.append(fingeringFigure(spec,note||(i?'替代指法':'基本指法'),m)));
   row.append(variants,FingeringAudio.button(row,noteName(m),{midi:m,timbre:'concertFlute'}));card.append(row);
  }
  host.append(card);
 }
 basic.sync();
}

const trillHost=$('fluteTrillList'),select=$('fluteTrillFrom');
const trillCards=new Map();
function renderTrills(){
 const previous=select.value;
 const byLow=new Map();
 for(const entry of data.trills){
  const [low,,spec]=entry;
  if((low===59&&foot.value==='c')||!supports(spec))continue;
  if(!byLow.has(low))byLow.set(low,[]);
  byLow.get(low).push(entry);
 }
 select.replaceChildren(new Option('全部起始音',''),...[...byLow.keys()].map(m=>new Option(`从 ${noteName(m)} 开始`,m)));
 select.value=byLow.has(Number(previous))?previous:'';
 trillCards.clear();trillHost.replaceChildren();
 for(const [m,list] of byLow){
  const card=html('section','card fingering-group flute-trill-card');card.dataset.low=m;
  const h=html('h2');const title=html('span','flute-trill-title');title.append(staffPitch(m),jianpu(m),html('span',null,noteName(m)));
  h.append(html('span','flute-trill-start','起音'),title);card.append(h);
  let current=null,variants=null;
  for(const [lo,hi,spec,note] of list){
   if(hi!==current){
    current=hi;const row=html('div','flute-row flute-trill-row');
    const noteCell=pitchCell(hi,hi-lo===1?'半音':'全音');
    const listen=FingeringAudio.button(row,noteName(lo)+' 到 '+noteName(hi)+' 的颤音',{midi:lo,upper:hi,timbre:'concertFlute'});
    variants=html('div','chart-variants');row.append(noteCell,variants,listen);card.append(row);
   }
   variants.append(fingeringFigure(spec,note||'基本指法',hi,lo));
  }
  trillCards.set(String(m),card);trillHost.append(card);
 }
 select.onchange();
}

select.onchange=()=>{for(const [m,card] of trillCards)card.hidden=select.value!==''&&select.value!==m;trills.sync()};
function render(){
 const footLabel=foot.value==='c'?'C 尾':'B 尾';
 $('fluteOptions').querySelector('span').textContent=footLabel;
 $('fluteOptions').setAttribute('aria-label','长笛配置，'+footLabel);
 $('fluteGizmoOption').hidden=foot.value==='c';
 $('fluteLegendKeys').replaceChildren(...keyGroups.map(legendGroup));
 renderBasic();renderTrills();
}
for(const control of [foot,csTrill,gizmo])control.onchange=()=>{
 try{localStorage.setItem('flute.fluteChart',JSON.stringify({foot:foot.value,csTrill:csTrill.selected,gizmo:gizmo.selected}))}catch{}
 render();
};
render();


// Keep one page per pitch. Each page points to the same filtered fingerings
// as the list, including the user's choice of foot and optional keys.
const reader=$('fluteReader'),slides=$('fluteSlides'),strip=$('fluteStrip');
const variants=$('fluteVariants'),listen=$('fluteListen');
const done=AppSheets.closeButton();
reader.querySelector('.flute-reader-head').append(done);
done.onclick=()=>reader.close();
let pages=[],position=0,flat=false,source;
const spelling=m=>(flat?FLAT:SHARP)[m%12];
const pitchName=m=>spelling(m)+(Math.floor(m/12)-1);
const pageName=({midi,upper})=>pitchName(midi)+(upper?' → '+pitchName(upper):'');
function paintSlide(page){
 const {spec,midi,upper}=page.active;
 const title=html('div','slide-pitch',pageName(page.active));
 const degree=html('div','slide-degree');
 const number=m=>jianpuPart((flat?JP_FLAT:JP_SHARP)[m%12],Math.floor(m/12)-5);
 degree.append(number(midi));
 if(upper)degree.append(html('span',null,'→'),number(upper));
 page.node.replaceChildren(diagram(spec),title,degree);
 page.node.classList.toggle('with-trill',!!upper);
}
let staffNotes;
function paintStaff(){
 // Keep the current note in the middle, including at either end of the range.
 const radius=strip.clientWidth>=450?4:2;
 const slots=2*radius+1,width=slots*36+48,center=width/2;
 const notes=[];
 // One extra pitch at each edge slides into view during a drag.
 for(let offset=-radius-1;offset<=radius+1;offset++){
  const entry=pages[position+offset]?.active;
  if(!entry)continue;
  const m=entry.midi,name=spelling(m);
  const step=(Math.floor(m/12)-1)*7+'CDEFGAB'.indexOf(name[0])-30;
  notes.push({offset,step,x:center+offset*36,acc:name.slice(1),name:pitchName(m)});
 }
 const y=step=>37-step*3.5;
 const top=Math.min(-8,...notes.map(n=>y(n.step)-13));
 const svg=el('svg',{viewBox:'0 '+top+' '+width+' '+(58-top),'aria-hidden':'true'});
 svg.append(el('rect',{x:center-17,y:top+1,width:34,height:56-top,rx:8,class:'strip-focus'}));
 svg.append(el('path',{d:[0,2,4,6,8].map(step=>'M0 '+y(step)+'H'+width).join(' '),class:'flute-staff-lines'}));
 svg.append(el('path',{d:clef,class:'flute-staff-clef'}));
 const clip=el('clipPath',{id:'fluteStaffWindow'});
 clip.append(el('rect',{x:24,y:top,width:width-48,height:58-top}));
 const windowGroup=el('g',{'clip-path':'url(#fluteStaffWindow)'});
 staffNotes=el('g');
 windowGroup.append(staffNotes);svg.append(clip,windowGroup);
 strip.replaceChildren(svg);
 for(const {offset,step,x,acc,name} of notes){
  const group=el('g',{class:offset?'strip-neighbor':'strip-active'});
  for(let line=step<0?-2:10;step<0?line>=step:line<=step;line+=step<0?-2:2){
   group.append(el('path',{d:'M'+(x-8)+' '+y(line)+'h16',class:'flute-staff-ledger'}));
  }
  const cy=y(step);
  if(acc){
   const sign=el('text',{x:x-10,y:cy+4,class:'flute-staff-acc'});
   sign.textContent=acc;group.append(sign);
  }
  const stem=step>=4?-4:4;
  group.append(el('path',{d:'M'+(x+stem)+' '+cy+'v'+(stem<0?20:-20),class:'flute-staff-ledger'}));
  group.append(el('ellipse',{cx:x,cy,rx:4.8,ry:3.4,transform:'rotate(-18 '+x+' '+cy+')',class:'flute-staff-note'}));
  staffNotes.append(group);
  if(Math.abs(offset)>radius)continue;
  const hit=html('button','strip-pick');
  hit.type='button';hit.setAttribute('aria-label','查看 '+name);
  hit.setAttribute('aria-current',String(offset===0));
  hit.style.left=(x-18)*100/width+'%';hit.style.width=3600/width+'%';
  hit.onclick=()=>go(position+offset);
  strip.append(hit);
 }
}
function updateReader(){
 const {items,active}=pages[position];
 const {midi,upper,spec,caption}=active;
 $('flutePosition').textContent=(position+1)+' / '+pages.length;
 $('fluteBack').disabled=position===0;
 $('fluteForward').disabled=position===pages.length-1;
 const label=item=>item.upper?(item.upper-item.midi===1?'半音':'全音')+' · '+item.caption:item.caption;
 variants.hidden=items.length<2;
 $('fluteSingle').hidden=!variants.hidden;
 $('fluteSingle').textContent=label(active);
 if(!variants.hidden){
  variants.replaceChildren(...items.map((item,i)=>{
   const option=new Option((i+1)+' · '+label(item),i);
   option.dataset.display='指法 '+(i+1)+' / '+items.length;
   return option;
  }));
  variants.selectedIndex=items.indexOf(active);
 }
 $('fluteVariantNote').textContent=variants.hidden?'':label(active);
 FingeringAudio.stopIn(listen);
 listen.replaceChildren(FingeringAudio.button(listen,pageName(active),{midi,upper,timbre:'concertFlute'}));
 $('fluteAnnouncement').textContent=pageName(active)+'，'+caption+'，'+describe(spec);
 paintStaff();
}
function go(index,instant=false){
 const target=Math.max(0,Math.min(pages.length-1,index));
 const smooth=!instant&&Math.abs(target-position)===1&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
 slides.scrollTo({left:target*slides.clientWidth,behavior:smooth?'smooth':'instant'});
}
slides.onscroll=()=>{
 if(!reader.open||!slides.clientWidth||drag)return;
 const index=Math.round(slides.scrollLeft/slides.clientWidth);
 if(index!==position&&pages[index]){position=index;updateReader()}
};
// A wrapped fingering hint can change height mid-swipe. Only re-anchor on width changes.
let pageWidth=0;
new ResizeObserver(()=>{
 if(reader.open&&pageWidth!==slides.clientWidth){
  pageWidth=slides.clientWidth;
  go(position,true);paintStaff();
 }
}).observe(slides);
$('fluteBack').onclick=()=>go(position-1);
$('fluteForward').onclick=()=>go(position+1);
// WebKit may move focus to body after a pointer press inside a dialog.
function readerKey(event){
 if(!reader.open)return;
 if(event.altKey||event.metaKey||event.ctrlKey||event.target.closest('app-option-select,md-outlined-segmented-button-set'))return;
 const next={ArrowLeft:position-1,ArrowRight:position+1,Home:0,End:pages.length-1}[event.key];
 if(typeof next==='number'){event.stopPropagation();event.preventDefault();go(next)}
}
variants.onchange=()=>{
 const page=pages[position];page.active=page.items[variants.selectedIndex];
 paintSlide(page);updateReader();
};
Array.from($('fluteSpelling').children).forEach((tab,i)=>tab.onclick=()=>{
 flat=i===1;
 pages.forEach(paintSlide);updateReader();
});
// Keep the clef and highlight stationary while pitches follow the pointer.
// Only rebuild the fingering when the nearest pitch changes.
let staffDrag,staffShift=0,wheelTimer;
function scrubStaff(pixels){
 const spacing=36*strip.getBoundingClientRect().width/strip.firstElementChild.viewBox.baseVal.width;
 if(!spacing)return;
 const value=Math.max(0,Math.min(pages.length-1,position+staffShift+pixels/spacing));
 const index=Math.round(value);
 staffShift=value-index;
 if(position!==index){
  position=index;
  go(position,true);
  updateReader();
 }
 staffNotes.setAttribute('transform','translate('+(-staffShift*36)+' 0)');
}
function settleStaff(){
 clearTimeout(wheelTimer);
 staffShift=0;
 staffNotes?.removeAttribute('transform');
 staffDrag=null;
 strip.classList.remove('dragging');
}
strip.onpointerdown=e=>{
 if(!e.isPrimary||e.button!==0)return;
 settleStaff();
 staffDrag={id:e.pointerId,x:e.clientX,y:e.clientY,active:false};
};
strip.onpointermove=e=>{
 if(staffDrag?.id!==e.pointerId)return;
 const dx=staffDrag.x-e.clientX;
 if(!staffDrag.active){
  if(Math.abs(dx)<6||Math.abs(dx)<Math.abs(e.clientY-staffDrag.y))return;
  strip.setPointerCapture(e.pointerId);
  strip.classList.add('dragging');
  staffDrag.active=true;
 }
 staffDrag.x=e.clientX;
 scrubStaff(dx);
};
strip.onpointerup=strip.onpointercancel=strip.onlostpointercapture=e=>{
 if(e.pointerId===staffDrag?.id&&(e.type!=='lostpointercapture'||e.target===strip))settleStaff();
};
strip.addEventListener('wheel',e=>{
 if(staffDrag||e.ctrlKey||Math.abs(e.deltaX)<=Math.abs(e.deltaY))return;
 e.preventDefault();
 scrubStaff(e.deltaX*(e.deltaMode===1?16:e.deltaMode===2?strip.clientWidth:1));
 clearTimeout(wheelTimer);
 wheelTimer=setTimeout(settleStaff,120);
},{passive:false});
// Touch and trackpads use native scroll snapping. A mouse can drag the same strip.
let drag;
slides.onpointerdown=e=>{
 if(e.pointerType!=='mouse'||e.button!==0)return;
 drag={x:e.clientX,start:position};
 slides.setPointerCapture(e.pointerId);slides.classList.add('dragging');
};
slides.onpointermove=e=>{
 if(drag&&slides.hasPointerCapture(e.pointerId))slides.scrollLeft=drag.start*slides.clientWidth+drag.x-e.clientX;
};
slides.onlostpointercapture=()=>{
 if(!drag)return;
 const delta=slides.scrollLeft-drag.start*slides.clientWidth;
 const target=drag.start+(Math.abs(delta)>Math.min(50,slides.clientWidth*.2)?Math.sign(delta):0);
 drag=null;slides.classList.remove('dragging');go(target);
};
function openReader(){
 source=$('fluteTrills').hidden?basic:trills;
 const host=source===basic?$('fluteBasic'):trillHost;
 const groups=new Map();
 for(const button of host.querySelectorAll('.chart-pattern')){
  const item=fingerings.get(button);
  if(!groups.has(item.midi))groups.set(item.midi,[]);
  groups.get(item.midi).push(item);
 }
 if(!groups.size)return;
 const selected=fingerings.get(source.current);
 pages=Array.from(groups.values(),items=>({
  items,active:items.includes(selected)?selected:items[0],node:html('div','flute-slide')
 }));
 position=Math.max(0,pages.findIndex(p=>p.active===selected));
 FingeringDetails.closeAll();
 FingeringAudio.stopIn($('fluteChartView'));
 $('fluteReaderTitle').textContent=source===basic?'长笛指法':'长笛颤音';
 for(const page of pages){page.node.setAttribute('aria-hidden','true');paintSlide(page)}
 slides.replaceChildren(...pages.map(page=>page.node));
 reader.showModal();reader.scrollTop=0;pageWidth=slides.clientWidth;
 window.addEventListener('keydown',readerKey);
 go(position,true);updateReader();
}
$('fluteBrowse').onclick=openReader;
reader.onclose=()=>{
 window.removeEventListener('keydown',readerKey);
 FingeringAudio.stopIn(listen);
 const {button,midi}=pages[position].active;
 if(source===trills&&select.value&&Number(select.value)!==midi){
  select.value='';select.onchange();
 }
 source.select(button);
 button.focus({preventScroll:true});
 button.scrollIntoView({block:'center',inline:'nearest'});
 settleStaff();staffNotes=null;
 slides.replaceChildren();pages=[];drag=null;
};

// Instrument views, then basic / trill inside the flute view.
function segments(pairs,onChange){
 function set(active,restore=false){
  for(const [btn,view] of pairs){
   const on=btn===active;
   btn.selected=on;
   btn.setAttribute('aria-pressed',String(on));
   $(view).hidden=!on;
  }
  onChange(active,restore);
 }
 for(const [btn] of pairs)btn.onclick=()=>set(btn);
 return set;
}
const instruments=['dizi','shino','flute','whistle','ocarina'];
const showInstrument=segments(instruments.map(name=>[$(name+'ChartTab'),name+'ChartView']),(tab,restore)=>{
 $('fluteBrowse').hidden=tab!==$('fluteChartTab');
 if(restore)return;
 FingeringDetails.closeAll();
 window.scrollTo(0,0);
 try{localStorage.setItem('flute.chartInstrument',tab.id.replace('ChartTab',''))}catch{}
});
try{
 const saved=localStorage.getItem('flute.chartInstrument');
 if(instruments.includes(saved))showInstrument($(saved+'ChartTab'),true);
}catch{}
basic.split.id='fluteBasicView';
segments([[$('fluteBasicTab'),'fluteBasicView'],[$('fluteTrillTab'),'fluteTrills']],()=>FingeringDetails.closeAll());
})();
// Modified by AI on 2026-12-31 09:36:04
