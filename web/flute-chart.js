'use strict';
(() => {
const data=window.FLUTE_FINGERINGS;if(!data)return;
const ns='http://www.w3.org/2000/svg';
const SHARP=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'],FLAT=['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'];
const JP_SHARP=['1','♯1','2','♯2','3','4','♯4','5','♯5','6','♯6','7'],JP_FLAT=['1','♭2','2','♭3','3','4','♭5','5','♭6','6','♭7','7'];
// Key geometry in the common fingering-chart layout: left hand 1-2-3 with the thumb keys drawn below
// the first finger and G♯ above the third; dotted hand divider; right hand 1-2-3 with the side and
// trill keys drawn small between them; foot joint E♭ key and the C♯ / C / B rollers plus B-foot gizmo.
const KEYS={
 L1:{shape:'c',x:24,y:28,r:13,name:'左手食指',label:'食'},
 Tb:{shape:'r',x:6,y:46,w:32,h:8,name:'左手拇指 B 键',label:'B',ls:5.5},
 Tbb:{shape:'r',x:13,y:56,w:24,h:7,name:'左手拇指 B♭ 键',label:'B♭',ls:5},
 L2:{shape:'c',x:58,y:28,r:13,name:'左手中指',label:'中'},
 L3:{shape:'c',x:92,y:28,r:13,name:'左手无名指',label:'无'},
 Gs:{shape:'r',x:106,y:2,w:12,h:15,name:'左手小指 G♯ 键',label:'G♯',lx:112,ly:-2.5},
 CsT:{shape:'r',x:131,y:4,w:7,h:12,name:'C♯ 颤音键',label:'C♯颤',lx:134.5,ly:-2.5},
 BbL:{shape:'r',x:131,y:44,w:7,h:15,name:'右手食指 B♭ 侧键',label:'B♭侧',lx:134.5,ly:67},
 R1:{shape:'c',x:153,y:28,r:13,name:'右手食指',label:'食'},
 DT:{shape:'r',x:169.5,y:44,w:7,h:15,name:'D 颤音键（右手 1、2 指之间）',label:'D颤',lx:173,ly:67},
 R2:{shape:'c',x:192,y:28,r:13,name:'右手中指',label:'中'},
 DsT:{shape:'r',x:208.5,y:44,w:7,h:15,name:'D♯ 颤音键（右手 2、3 指之间）',label:'D♯颤',lx:212,ly:67},
 R3:{shape:'c',x:231,y:28,r:13,name:'右手无名指',label:'无'},
 Eb:{shape:'p',d:'M266 17 H259 A11 11 0 0 0 259 39 H266 Z',name:'右手小指 E♭ 键',label:'E♭',lx:261,ly:30.5,ls:6},
 Cs:{shape:'r',x:269,y:15,w:26,h:7,name:'右手小指 C♯ 键',label:'C♯',ls:5},
 C:{shape:'r',x:269,y:24.5,w:26,h:7,name:'右手小指 C 键',label:'C',ls:5},
 B:{shape:'r',x:269,y:34,w:26,h:7,name:'右手小指 B 键',label:'B',ls:5},
 Gz:{shape:'r',x:276,y:4,w:16,h:7,name:'B 尾 gizmo 键',label:'gizmo',lx:284,ly:-2.5}
};
const $=id=>document.getElementById(id);
const foot=$('fluteFoot'),csTrill=$('fluteCsTrill'),gizmo=$('fluteGizmo');
try{
 const prefs=JSON.parse(localStorage.getItem('flute.fluteChart'));
 if(prefs){foot.value=prefs.foot==='c'?'c':'b';csTrill.checked=prefs.csTrill===true;gizmo.checked=prefs.gizmo!==false}
}catch{}
function hasKey(id){
 if(id==='CsT')return csTrill.checked;
 if(id==='B')return foot.value==='b';
 if(id==='Gz')return foot.value==='b'&&gizmo.checked;
 return true;
}
const supports=spec=>spec.split(' ').every(token=>hasKey(token.replace(/\*$/,'')));
function el(name,attrs={}){const e=document.createElementNS(ns,name);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e}
function html(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
function parse(spec){const pressed=new Set(),trill=new Set();for(const t of spec.split(' ')){if(!t)continue;if(t.endsWith('*'))trill.add(t.slice(0,-1));else pressed.add(t)}return {pressed,trill}}
function keyShape(id,k,state){
 const common={class:`flute-key ${state}`,'data-flute-key':id,'stroke-width':1.35};
 if(k.shape==='c')return el('circle',{cx:k.x,cy:k.y,r:k.r,...common});
 if(k.shape==='p')return el('path',{d:k.d,...common,'stroke-linejoin':'round'});
 return el('rect',{x:k.x,y:k.y,width:k.w,height:k.h,rx:Math.min(k.w,k.h)/2,...common});
}
// Label inside the key unless the key gives an outside position.
function keyLabel(k){
 const x=k.lx??(k.shape==='c'?k.x:k.x+k.w/2),y=k.ly??(k.shape==='c'?k.y+4:k.y+k.h/2+1.8);
 const t=el('text',{x,y,'text-anchor':'middle','font-size':k.ls||(k.shape==='c'?11:7),class:'flute-key-label'});t.textContent=k.label;return t;
}
function diagram(spec,labels=false){
 const {pressed,trill}=parse(spec);
 const svg=el('svg',{viewBox:labels?'0 -28 300 104':'0 0 300 66',class:'flute-keys','aria-hidden':'true'});
 svg.append(el('path',{d:'M7 28h288',class:'flute-spine'}),el('path',{d:'M124 0v64 M248 0v64',class:'flute-dividers'}));
 if(labels){
  for(const [x,caption] of [[62,'左手'],[186,'右手'],[274,'尾键']]){
   const heading=el('text',{x,y:-15,class:'flute-guide-label'});heading.textContent=caption;svg.append(heading);
  }
 }
 for(const [id,k] of Object.entries(KEYS)){
  if(!hasKey(id))continue;
  svg.append(keyShape(id,k,trill.has(id)?'trill':pressed.has(id)?'pressed':'open'));
  if(labels)svg.append(keyLabel(k));
 }
 return svg;
}
function describe(spec){
 const {pressed,trill}=parse(spec);const names=ids=>Object.keys(KEYS).filter(id=>ids.has(id)).map(id=>KEYS[id].name).join('、');
 return `按下：${names(pressed)||'全部放开'}${trill.size?`；颤音时反复按放：${names(trill)}`:''}`;
}
function noteName(m){const pc=m%12,oct=Math.floor(m/12)-1;return SHARP[pc]===FLAT[pc]?`${SHARP[pc]}${oct}`:`${SHARP[pc]}${oct} / ${FLAT[pc]}${oct}`}
function staffPitch(m){
 const pc=m%12,oct=Math.floor(m/12)-1;
 const names=SHARP[pc]===FLAT[pc]?[SHARP[pc]]:[SHARP[pc],FLAT[pc]];
 const steps=names.map(name=>oct*7+'CDEFGAB'.indexOf(name[0])-30);
 const y=step=>37-step*3.5;
 const top=Math.min(0,...steps.map(step=>y(step)-6)),bottom=Math.max(45,...steps.map(step=>y(step)+6));
 const svg=el('svg',{viewBox:`0 ${top} 84 ${bottom-top}`,class:'flute-staff-pitch','aria-hidden':'true'});
 svg.append(el('path',{d:[0,2,4,6,8].map(step=>`M1 ${y(step)}H83`).join(' '),class:'flute-staff-lines'}));
 // The curl sits on G4, the line named by the treble clef.
 const clef='M8 34 C3 32 4 25 9 22 C15 18 20 13 18 6 C16 0 12 11 11 17 C10 24 16 34 15 41 C14 47 7 46 7 42 C7 40 10 39 11 42 M8 31 C7 26 12 24 16 27 C21 31 16 37 11 36 C8 36 6 35 5 33';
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
function fingeringFigure(spec,caption,fallback){
 const fig=html('div','flute-fingering');fig.setAttribute('role','img');
 fig.setAttribute('aria-label',`${caption||fallback}。${describe(spec)}`);
 fig.append(diagram(spec));fig.append(html('span','chart-technique',caption||fallback));return fig;
}

function renderBasic(){
 const start=foot.value==='b'?59:60;
 const host=$('fluteBasic');host.replaceChildren();
 for(const [title,range,lo,hi] of [['低音区',`${noteName(start)}–C♯5`,start,73],['中音区','D5–C♯6',74,85],['高音区','D6–C7',86,96]]){
  const card=html('section','card fingering-group');const h=html('h2',null,title);h.append(html('span','subtle',range));card.append(h);
  for(const [m,list] of data.basic){
   if(m<lo||m>hi)continue;
   const playable=list.filter(([spec])=>supports(spec));
   // WFG lists this C7 fingering for C foot. It also gives players a starting point without a gizmo.
   if(m===96&&!hasKey('Gz'))playable.push(['L1 L2 L3 Gs R1',foot.value==='c'?'C 尾基本指法':'无辅助键 · 试用指法']);
   if(!playable.length)continue;
   const row=html('div','flute-row'),note=pitchCell(m);row.append(note);FingeringAudio.label(row,m,note,'concertFlute');
   const variants=html('div','chart-variants');playable.forEach(([spec,note],i)=>variants.append(fingeringFigure(spec,note,i?'替代指法':'基本指法')));
   row.append(variants);card.append(row);
  }
  host.append(card);
 }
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
    const listen=html('button','flute-trill-play');listen.type='button';listen.setAttribute('aria-pressed','false');
    listen.setAttribute('aria-label','试听 '+noteName(lo)+' 到 '+noteName(hi)+' 的颤音');
    FingeringAudio.trill(row,listen,lo,hi,'concertFlute');
    variants=html('div','chart-variants');row.append(noteCell,variants,listen);card.append(row);
   }
   variants.append(fingeringFigure(spec,note,'基本'));
  }
  trillCards.set(String(m),card);trillHost.append(card);
 }
 select.onchange();
}

select.onchange=()=>{for(const [m,card] of trillCards)card.hidden=select.value!==''&&select.value!==m};
function render(){
 $('fluteGizmoOption').hidden=foot.value==='c';
 $('fluteLegendKeys').replaceChildren(diagram('',true));
 renderBasic();renderTrills();
}
for(const control of [foot,csTrill,gizmo])control.onchange=()=>{
 try{localStorage.setItem('flute.fluteChart',JSON.stringify({foot:foot.value,csTrill:csTrill.checked,gizmo:gizmo.checked}))}catch{}
 render();
};
render();

// Instrument views, then basic / trill inside the flute view.
function segments(pairs,onChange){
 const set=active=>{for(const [btn,view] of pairs){const on=btn===active;btn.setAttribute('aria-pressed',String(on));document.getElementById(view).hidden=!on}if(onChange)onChange()};
 for(const [btn] of pairs)btn.onclick=()=>set(btn);
}
segments(['dizi','shino','flute','whistle','ocarina'].map(instrument=>[$(instrument+'ChartTab'),instrument+'ChartView']),()=>{FingeringDetails.closeAll();window.scrollTo(0,0)});
segments([[$('fluteBasicTab'),'fluteBasic'],[$('fluteTrillTab'),'fluteTrills']]);
})();
// Modified by AI on 2026-12-04 17:13:28
