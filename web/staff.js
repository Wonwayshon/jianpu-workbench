'use strict';
// Staff notation for 乐谱文本: converted score lines (tokens with `midi`, source `degree`, `keyLabel`) -> ABC text
// -> abcjs SVG. One text line becomes one staff line. Spelling follows the key: the letter comes from the scale
// degree, accidentals are written wherever the pitch differs from the key signature or an earlier accidental
// in the same bar (standard staff rules, unlike the per-note rule of numbered notation).
(() => {
const LETTERS='CDEFGAB',NATURAL=[0,2,4,5,7,9,11];
const SIGS={C:0,G:1,D:2,A:3,E:4,B:5,'F#':6,'C#':7,F:-1,Bb:-2,Eb:-3,Ab:-4,Db:-5,Gb:-6,Cb:-7};
const ENHARMONIC={'D#':'Eb','A#':'Bb','G#':'Ab','E#':'F','B#':'C',Fb:'E'};
const SHARP_ORDER='FCGDAEB',FLAT_ORDER='BEADGCF';

// "♭B", "B♭", "bB", "Bb", "#F", "F#" -> ABC key name with a real signature ("Bb", "F#", ...)
function abcKey(label){
 const m=/^([#b♯♭]?)([A-Ga-g])([#b♯♭]?)$/.exec(String(label||'C').trim());if(!m)return 'C';
 const acc=m[1]||m[3],name=m[2].toUpperCase()+(['#','♯'].includes(acc)?'#':['b','♭'].includes(acc)?'b':'');
 return ENHARMONIC[name]||(name in SIGS?name:'C');
}
function signature(key){
 const n=SIGS[key]||0,alt={};for(const l of LETTERS)alt[l]=0;
 if(n>0)for(const l of SHARP_ORDER.slice(0,n))alt[l]=1;if(n<0)for(const l of FLAT_ORDER.slice(0,-n))alt[l]=-1;return alt;
}
// Letter from the scale degree in `key`, octave and alteration from the actual pitch.
function spell(midi,degree,key){
 let li=LETTERS.indexOf(key[0]);if(degree)li=(li+degree-1)%7;else li=[0,0,1,1,2,3,3,4,4,5,5,6][midi%12];
 const letter=LETTERS[li];let best=null;
 for(let oct=-1;oct<=9;oct++){const alt=midi-(12*(oct+1)+NATURAL[li]);if(Math.abs(alt)<=2&&(!best||Math.abs(alt)<Math.abs(best.alt)))best={letter,oct,alt}}
 if(!best||Math.abs(best.alt)>1&&!degree)return spell(midi,0,'C');
 return best;
}
function pitchText(p){
 let s=p.letter;if(p.oct>=5)s=s.toLowerCase()+"'".repeat(p.oct-5);else s=s+','.repeat(Math.max(0,4-p.oct));return s;
}
const STANDARD=[48,32,28,24,16,14,12,8,7,6,4,3,2,1];
function durText(n){if(n===1)return '';if(Number.isInteger(n))return String(n);let q=1;while(!Number.isInteger(n*q)&&q<64)q*=2;return `${Math.round(n*q)}/${q}`}
function splitDur(n){if(STANDARD.includes(n)||!Number.isInteger(n))return [n];const parts=[];let rest=n;for(const s of STANDARD)while(rest>=s){parts.push(s);rest-=s}return parts}
const DECOR={tr:'!trill!',tremolo:'!///!','~':'!mordent!',fermata:'!fermata!',stacc:'.',accent:'!>!',breath:'!breath!',cresc:'!crescendo(!',endcresc:'!crescendo)!',dim:'!diminuendo(!',enddim:'!diminuendo)!'};

// ABC tempo fields accept quoted expression text with or without a metronome value.
function abcTempo(mark){const text=mark.text?JSON.stringify(String(mark.text).replace(/[\r\n]/g,' ')):'';return text+(mark.value!=null?(text?' ':'')+'1/4='+mark.value:'')}
// Returns {abc, ranges:[{start,end,token}]} ; ranges map ABC character spans back to score tokens.
function toABC(lines,opts={}){
 const title=lines.find(l=>l.kind==='meta'&&l.name==='title')?.value;
 let key=abcKey(opts.keyLabel),time=null,tempo=null;
 const firstMusic=lines.findIndex(l=>l.kind==='music');
 for(const l of lines.slice(0,firstMusic<0?lines.length:firstMusic)){if(l.kind==='meta'&&l.name==='time')time=l.value;if(l.kind==='meta'&&l.name==='tempo')tempo=l;if(l.kind==='meta'&&(l.name==='key'||l.name==='origKey'))key=abcKey(l.value)}
 if(opts.openingTempos?.has(tempo))tempo=tempo.text?{...tempo,value:null}:null;
 // Full score: one ABC voice per part, a bracket over all staves, bass clef for low parts.
 const partIds=[];for(const l of lines)if(l.kind==='music'&&l.part&&!partIds.includes(l.part))partIds.push(l.part);
 const partName=id=>opts.partNames?.find(p=>p.id===id)?.name||(lines.find(l=>l.kind==='meta'&&l.name==='part'&&l.value.id===id)?.value.name)||id;
 const voiceOf=id=>partIds.indexOf(id)+1;
 const percussionPart=id=>{const ts=lines.filter(l=>l.kind==='music'&&(l.part??'')===id).flatMap(l=>l.tokens);return ts.some(t=>t.t==='percussion')&&!ts.some(t=>t.t==='note'||t.t==='chord')};
 const percussionOnly=!partIds.length&&percussionPart('');
 const engraving=opts.printLayout||opts.engraving;
 let voices='';
 if(partIds.length){
  const ids=partIds.map(voiceOf).join(' '),layout=engraving;
  voices=`%%score ${partIds.length>1&&layout?.rules!==false?'['+ids+']':ids}\n%%systemsep ${layout?.systemSep??50}\n%%sysstaffsep ${layout?.staffSep??22}\n`;
  for(const id of partIds){
   const ms=lines.filter(l=>l.kind==='music'&&l.part===id).flatMap(l=>l.tokens).flatMap(t=>t.t==='note'?[t.midi]:t.t==='chord'?t.notes.map(n=>n.midi):[]).filter(m=>m!=null).sort((a,b)=>a-b);
   const median=ms.length?ms[ms.length>>1]:67;
   const name=partName(id).replace(/"/g,''),label=layout?.names===false?'':` name="${name}" snm="${name}"`;
   voices+=`V:${voiceOf(id)}${label}${percussionPart(id)?' clef=perc':median<57?' clef=bass':''}\n`;
  }
 }
 if(!partIds.length&&engraving?.systemSep)voices=`%%systemsep ${engraving.systemSep}\n`;
 let head=`X:1\n${title?`T:${title.replace(/\n/g,' ')}\n`:''}M:${time||'none'}\nL:1/32\n${tempo?`Q:${abcTempo(tempo)}\n`:''}${voices}K:${percussionOnly?'C clef=perc':key}\n`;
 let body='';const ranges=[],repeatOffsets=new Map();let pending='',pendingVoice={};let barAlt={},sig=signature(key);
 let markedKey=null;
 const emit=s=>{body+=s};
 lines.forEach((line,li)=>{
  if(li<firstMusic)return;
  if(line.kind==='meta'){
   if(line.name==='key'||line.name==='origKey'){key=abcKey(line.value);sig=signature(key);if(partIds.length){for(const id of partIds)if(!percussionPart(id))pendingVoice[id]=(pendingVoice[id]||'')+`[K:${key}]`}else pending+=`[K:${key}]`}
   if(line.name==='time')pending+=`[M:${line.value}]`;if(line.name==='tempo')pending+=`[Q:${abcTempo(line)}]`;return;
  }
  if(line.kind!=='music')return;
  if(body)emit('\n');if(line.part){emit(`[V:${voiceOf(line.part)}] `);emit(pendingVoice[line.part]||'');pendingVoice[line.part]='';}emit(pending);pending='';barAlt={};
  const toks=line.tokens;let lastNote=null,lastWasBar=false;
  const noteOut=(t,dur,tieFrom,orig,measureToken)=>{
   if(opts.erhuKey&&key!==markedKey&&(!partIds.length||line.part===partIds[0])){
    emit('"^1='+key+opts.erhuKey(Jianpu.parseKey(key).pc)+'"');markedKey=key;
   }
   const start=body.length;
   if(!tieFrom&&t.graces?.length)emit('{'+t.graces.map(g=>accidentalFor(g.p)+pitchText(g.p)).join('')+'}');
   if(!tieFrom)for(const o of t.orns||[])emit(DECOR[o]||(/^(?:p{1,3}|f{1,3}|m[pf])$/.test(o)?'!'+o+'!':''));
   if(t.multiRest)emit('Z'+t.multiRest);
   else if(t.t==='rest'){emit('z'+durText(dur))}
   // B is only a vertical placement for the cross head, never a playback pitch.
   else if(t.t==='percussion')emit('!style=x!B'+durText(dur));
   else if(t.t==='chord')emit('['+t.ps.map(p=>accidentalFor(p)+pitchText(p)).join('')+']'+durText(dur));
   else emit(accidentalFor(t.p)+pitchText(t.p)+durText(dur));
   ranges.push({start,end:body.length,token:orig,measureToken});
  };
  const accidentalFor=p=>{
   const k=p.letter+p.oct,current=k in barAlt?barAlt[k]:sig[p.letter];
   if(current===p.alt)return '';barAlt[k]=p.alt;return p.alt===0?'=':p.alt>0?'^'.repeat(p.alt):'_'.repeat(-p.alt);
  };
  // Durations first: dashes extend the previous sound; after a bar line they become a tied continuation.
  const items=[];let graces=[];
  for(let i=0;i<toks.length;i++){
   const t=toks[i];
   if(t.t==='note'&&t.grace){graces.push(t);continue}
   if(t.t==='note'||t.t==='rest'||t.t==='chord'||t.t==='percussion'){
    const dur=8*Math.pow(0.5,t.under||0)*(t.dot===1?1.5:t.dot===2?1.75:1);
    const p=t.t==='note'?spell(t.midi,t.degree,key):null,ps=t.t==='chord'?t.notes.filter(n=>n.midi!=null).map(n=>spell(n.midi,n.degree,key)):null;
    const it={kind:'n',t,dur,p,ps,graces:graces.map(g=>({p:spell(g.midi,g.degree,key)}))};graces=[];items.push(it);lastNote=it;lastWasBar=false;continue;
   }
   if(t.t==='dash'){
    if(lastNote&&!lastWasBar){lastNote.dur+=8;continue}
    if(lastNote){const cont={kind:'n',t:lastNote.t,dur:8,p:lastNote.p,ps:lastNote.ps,cont:true,graces:[],measureToken:t};if(lastNote.t.t!=='rest')lastNote.tie=true;items.push(cont);lastNote=cont;lastWasBar=false}
    continue;
   }
   if(t.t==='bar')lastWasBar=true;
   items.push({kind:'x',t});
  }
  // A one-note slur would leave abcjs drawing a continuation over subsequent systems.
  const slurs=[];let notes=0;
  for(const item of items){
   if(item.kind==='n')notes++;
   else if(item.t.t==='open')slurs.push({item,notes});
   else if(item.t.t==='close'){
    const start=slurs.pop();
    if(start&&notes-start.notes<2)start.item.skip=item.skip=true;
   }
  }
  for(let i=0;i<items.length;i++){
   const it=items[i];if(it.skip)continue;
   if(it.kind==='x'){
    const t=it.t,repeat=opts.repeatMarks?.get(t);
    if(repeat)repeatOffsets.set(body.length+head.length,repeat);
    if(t.t==='space')emit(' ');
    else if(t.t==='bar'){emit(t.text===':||:'?'::':t.text);barAlt={}}
    else if(t.t==='meter')emit(`[M:${t.text}]`);
    else if(t.t==='volta')emit(`[${t.text.replace('.','')} `);
    else if(t.t==='open')emit('(');
    else if(t.t==='close'){body=body.trimEnd();emit(')')}
    else if(t.t==='tupOpen'){let n=0,depth=0;for(let j=i+1;j<items.length;j++){const x=items[j];if(x.kind==='x'&&x.t.t==='tupOpen')depth++;if(x.kind==='x'&&x.t.t==='tupClose'){if(!depth)break;depth--}if(x.kind==='n'&&!x.cont)n++}
     let q=1;while(q*2<t.n)q*=2;emit(t.n===3&&n===3?'(3':`(${t.n}:${q}:${n}`)}
    continue;
   }
   const t={...it.t,p:it.p,ps:it.ps,graces:it.cont?[]:it.graces},parts=splitDur(it.dur);
   parts.forEach((d,k)=>{noteOut(t,d,it.cont||k>0,it.t,it.measureToken);if(t.t!=='rest'&&(k<parts.length-1||it.tie))emit('-')});
  }
 });
 // Ranges were measured in the body; abcjs reports positions in the whole text.
 for(const r of ranges){r.start+=head.length;r.end+=head.length}
 const percussionVoices=partIds.map((id,i)=>percussionPart(id)?i:-1).filter(i=>i>=0);
 return {abc:head+body.replace(/\n+$/,''),ranges,partIds,repeatOffsets,percussionVoices};
}

function colorRepeats(tune,offsets){
 const paint=(el,hue)=>{
  if(hue==null)return;
  el.classList.add('staff-repeat-colored');
  el.style.setProperty('--repeat-color','oklch(var(--repeat-lightness) .15 '+hue+')');
 };
 const endings=new Map();
 for(const line of tune.lines)for(const staff of line.staff||[])for(const voice of staff.voices||[])for(const bar of voice){
  if(bar.el_type!=='bar'||bar.startChar==null)continue;
  const colors={};
  for(let i=bar.startChar;i<(bar.endChar??bar.startChar+1);i++)Object.assign(colors,offsets.get(i));
  if(colors.volta!=null)endings.set(bar.startChar,colors.volta);
  if(colors.close==null&&colors.open==null)continue;
  for(const glyph of bar.abselem?.elemset||[]){
   if(bar.type==='bar_dbl_repeat'){
    const {x,width}=glyph.getBBox(),center=x+width/2;
    for(const child of glyph.children){
     const box=child.getBBox();paint(child,box.x+box.width/2<center?colors.close:colors.open);
    }
   }else{
    paint(glyph,bar.type==='bar_left_repeat'?colors.open:colors.close);
   }
  }
 }
 const continuation=new Map();
 for(const group of tune.engraver.staffgroups)group.voices.forEach((voice,index)=>{
  for(const ending of voice.otherchildren){
   if(ending.type!=='EndingElem')continue;
   const start=ending.anchor1?.parent?.abcelem?.startChar;
   const hue=start==null?continuation.get(index):endings.get(start);
   for(const el of ending.elemset||[])paint(el,hue);
   if(ending.anchor2)continuation.delete(index);else continuation.set(index,hue);
  }
 });
}

let loadPromise=null;
function loadAbcjs(){if(window.ABCJS)return Promise.resolve();if(!loadPromise)loadPromise=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='vendor/abcjs/abcjs-basic-min.js';s.onload=resolve;s.onerror=()=>{loadPromise=null;reject(new Error('五线谱组件加载失败'))};document.head.append(s)});return loadPromise}

// Keep numbers just above their own bar line, or above the clef at the start of a system.
// A high first note can otherwise push a number all the way into the preceding system.
function placePageNumbers(svg,labels){
 if(!labels.length)return;
 const scale=svg.getScreenCTM()?.a;
 if(!scale)return;
 const gap=2*scale,systems=new Map();
 for(const {label,anchor} of labels){
  const system=anchor.closest('.abcjs-staff-wrapper');
  if(!system)continue;
  if(!systems.has(system)){
   const rects=selector=>Array.from(system.querySelectorAll(selector),el=>el.getBoundingClientRect());
   systems.set(system,{start:rects('.abcjs-top-line')[0],bars:rects('.abcjs-bar.abcjs-v0'),ink:rects('path,text')});
  }
  const {start,bars,ink}=systems.get(system);
  if(!start)continue;
  const box=label.getBoundingClientRect(),bar=bars.findLast(r=>r.right<=box.left+0.5);
  const left=(bar?.right??start.left)+gap,right=left+box.width;
  let bottom=(bar?.top??start.top)-gap;
  const nearby=ink.filter(r=>r.left<right+gap&&r.right>left-gap).sort((a,b)=>b.bottom-a.bottom);
  for(const r of nearby)if(r.top-gap<bottom&&r.bottom+gap>bottom-box.height)bottom=r.top-gap;
  label.setAttribute('transform',`translate(${(left-box.left)/scale} ${(bottom-box.bottom)/scale})`);
  ink.push({left,right,top:bottom-box.height,bottom});
 }
}

// Renders into host; tokens get `_staffEls` (their SVG elements) for playback highlighting.
async function render(host,lines,opts={}){
 await loadAbcjs();
 const {shouldRender,...sourceOptions}=opts,sourceLines=lines;
 if(shouldRender&&!shouldRender())return;
 host._staffObserver?.disconnect();clearTimeout(host._staffResizeTimer);host._staffResizeTimer=0;
 if(opts.mergeRests){
  const numbers=opts.measureNumbers||Jianpu.numberMeasures(lines);lines=Jianpu.mergeRestMeasures(lines,numbers);opts={...opts,measureNumbers:numbers};
 }
 const flow=!!opts.printLayout||opts.reflowPreview;
 if(opts.reflowPreview)lines=Jianpu.flowPreviewLines(lines);
 else if(opts.printLayout)lines=Jianpu.flowSolo(lines);
 const {abc,ranges,partIds,repeatOffsets,percussionVoices}=toABC(lines,opts);host.classList.add('staff-score');
 // abcjs rewrites the size styles of the element it draws into; keep the host (a scroll box) untouched.
 host.replaceChildren();const target=document.createElement('div');target.className='staff-inner';host.append(target);
 const engraving=opts.printLayout||opts.engraving;
 const width=Math.max(320,(opts.width||host.clientWidth||700)-10)/(opts.engraving?.staffScale||1);
 const layout=opts.printLayout,scale=opts.scale||opts.engraving?.staffScale||1;
 const wrapSpacing=Math.max(1.15,engraving?.minSpacing??1.2);
 const wrapOptions={wrap:{minSpacing:wrapSpacing,minSpacingLimit:Math.max(1.05,wrapSpacing-0.1)}};
 const printOptions=layout?{oneSvgPerLine:true,...wrapOptions,lineThickness:(layout.ink-100)/100+(layout.stroke??0)}: {};
 const typography=layout||engraving?.typography;
 const titleSize=typography?typography.title*18/typography.size:0,metaSize=typography?typography.meta*14.5/typography.size:0;
 const fonts=typography?{titlefont:`"PingFang SC",sans-serif ${titleSize}`,tempofont:`serif ${metaSize} bold`,annotationfont:`sans-serif ${metaSize}`}:{};
 if(layout?.faces){
  const {size:body,title,meta}=layout.faces;
  Object.assign(fonts,{titlefont:title+' '+titleSize,tempofont:meta+' '+metaSize+' bold',
   annotationfont:meta+' '+metaSize,voicefont:body+' 10',gchordfont:body+' 12',vocalfont:body+' 12'});
 }
 const [tune]=ABCJS.renderAbc(target,abc,{add_classes:true,responsive:opts.fitPage||opts.responsive===false?undefined:'resize',staffwidth:width,paddingtop:opts.measureEvery&&!layout?24:8,paddingbottom:8,paddingleft:4,paddingright:4,scale,...(flow?wrapOptions:{}),lineThickness:engraving?.stroke??0,...printOptions,format:{titlefont:'"PingFang SC",sans-serif 16',tempofont:'"PingFang SC",serif 11 bold',annotationfont:'"PingFang SC",sans-serif 10.5',voicefont:'"PingFang SC",sans-serif 10',gchordfont:'sans-serif 12',vocalfont:'sans-serif 12',...fonts}});
 // Percussion staves use clef=perc without key signatures; removing the SVG key group preserves voice names and alignment.
 for(const vi of percussionVoices)for(const ks of target.querySelectorAll('.abcjs-key-signature.abcjs-v'+vi))ks.remove();
 // abcjs places a wedge and its endpoint dynamic at the same horizontal note anchor.
 for(const svg of target.querySelectorAll('svg')){
  const labels=Array.from(svg.querySelectorAll('.abcjs-dynamics:not([highlight="stroke"])'),el=>el.getBBox());
  for(const wedge of svg.querySelectorAll('path.abcjs-dynamics[highlight="stroke"]')){
   const box=wedge.getBBox();let left=box.x,right=box.x+box.width;
   for(const label of labels){
    if(label.y>box.y+box.height||label.y+label.height<box.y)continue;
    if(label.x<=box.x+3&&label.x+label.width>=box.x)left=Math.max(left,label.x+label.width+3);
    if(label.x<=box.x+box.width+3&&label.x+label.width>=box.x+box.width)right=Math.min(right,label.x-3);
   }
   if(box.width>0&&right-left>4&&(left!==box.x||right!==box.x+box.width)){
    const scale=(right-left)/box.width;
    wedge.setAttribute('transform',`translate(${left-scale*box.x} 0) scale(${scale} 1)`);
   }
  }
 }
 if(repeatOffsets.size)colorRepeats(tune,repeatOffsets);
 if(opts.partHighlights?.size)for(const system of target.querySelectorAll('.abcjs-staff-wrapper')){
  const staves=Array.from(system.querySelectorAll(':scope > .abcjs-staff'),staff=>staff.getBBox());
  if(!staves.length)continue;
  const backgrounds=[];
  const right=Math.max(...staves.map(staff=>staff.x+staff.width))+4;
  staves.forEach((staff,index)=>{
   const highlight=opts.partHighlights.get(partIds[index]);if(!highlight)return;
   const before=staves[index-1],after=staves[index+1];
   const top=Math.max(staff.y-12,before?(before.y+before.height+staff.y)/2:-Infinity);
   const bottom=Math.min(staff.y+staff.height+12,after?(staff.y+staff.height+after.y)/2:Infinity);
   const rect=document.createElementNS('http://www.w3.org/2000/svg','rect');
   rect.setAttribute('class','staff-part-highlight');
   rect.setAttribute('aria-hidden','true');
   rect.setAttribute('x','4');rect.setAttribute('y',String(top));
   rect.setAttribute('width',String(right-4));rect.setAttribute('height',String(bottom-top));
   rect.setAttribute('rx','4');rect.style.setProperty('--part-highlight',highlight);
   backgrounds.push(rect);
  });
  system.prepend(...backgrounds);
 }
 // Keep the engraver's bracket gutter and staff alignment, with the same short ends as numbered notation.
 if(engraving?.rules&&(engraving.ruleStyle||opts.engraving))for(const bracket of target.querySelectorAll('path.abcjs-bracket')){
  const staves=bracket.parentNode.querySelectorAll(':scope > .abcjs-staff');
  if(staves.length<2)continue;
  const first=staves[0].getBBox(),last=staves[staves.length-1].getBBox(),x=bracket.getBBox().x;
  const top=first.y+3,bottom=last.y+last.height-3,cap=engraving.ruleStyle==='bracket'?3.5:0;
  bracket.setAttribute('d',`M ${x+cap} ${top} H ${x} V ${bottom} H ${x+cap}`);
  bracket.setAttribute('fill','none');bracket.setAttribute('stroke','currentColor');bracket.setAttribute('stroke-width','1');
 }
 // abcjs draws an unlabelled system-start line even with an unbracketed %%score.
 if(engraving?.rules===false)for(const system of target.querySelectorAll('.abcjs-staff-wrapper')){
  const staves=system.querySelectorAll(':scope > .abcjs-staff');
  if(staves.length<2)continue;
  const top=staves[0].getBBox(),bottom=staves[staves.length-1].getBBox();
  for(const path of system.querySelectorAll(':scope > path:not([class])')){
   const box=path.getBBox();
   if(Math.abs(box.x-top.x)<2&&box.width<3&&box.y<=top.y+top.height/2&&box.y+box.height>=bottom.y+bottom.height/2)path.remove();
  }
 }
 for(const r of ranges){r.token._staffEls=[];r.token._measureStaffEls=[];if(r.measureToken)r.measureToken._measureStaffEls=[]}
 for(const line of tune?.lines||[])for(const staff of line.staff||[])for(const voice of staff.voices||[])for(const el of voice){
  if(el.el_type!=='note'||el.startChar==null)continue;
  // abcjs may start a note at a preceding '(' or space; match by overlap with the note's own text instead.
  const end=el.endChar??el.startChar+1,r=ranges.find(r=>r.start<end&&r.end>el.startChar&&!r.used);if(r)r.used=true;
  if(r&&el.abselem?.elemset){r.token._staffEls.push(...el.abselem.elemset);if(!r.token._measureStaffEls.length)r.token._measureStaffEls.push(...el.abselem.elemset);for(const e of el.abselem.elemset)e._token=r.token.members?.[0]||r.token;for(const member of r.token.members||[])member._staffEls=r.token._staffEls}
  if(r?.measureToken&&el.abselem?.elemset)r.measureToken._measureStaffEls.push(...el.abselem.elemset);
 }
 const pageNumbers=[];
 // Use the same written-measure map as numbered notation, including on filtered/paginated pages.
 if(opts.measureEvery){
  const every=Math.max(1,Math.floor(opts.measureEvery)),numbers=opts.measureNumbers||Jianpu.numberMeasures(lines);
  const firstLine=lines.find(l=>l.kind==='music'&&(!opts.highlightOnly||opts.partHighlights?.has(l.part)));
  for(const line of lines.filter(l=>firstLine&&l.kind==='music'&&l.part===firstLine.part))for(const m of Jianpu.measureTimeline(line.tokens)){
   const first=m.events[0]?.token,n=Jianpu.measureLabel(first,numbers,every);if(n===null)continue;
   const cells=first?._measureStaffEls||first?._staffEls||[],anchor=cells.find(e=>e.ownerSVGElement);if(!anchor)continue;
   const svg=anchor.ownerSVGElement,rects=cells.map(e=>e.getBoundingClientRect()),matrix=svg.getScreenCTM();if(!matrix)continue;
   const point=svg.createSVGPoint();point.x=Math.min(...rects.map(r=>r.left));point.y=Math.min(...rects.map(r=>r.top))-8;
   const at=point.matrixTransform(matrix.inverse()),label=document.createElementNS('http://www.w3.org/2000/svg','text');
   label.setAttribute('x',at.x);label.setAttribute('y',at.y);label.setAttribute('class','staff-measure-number');label.textContent=n;svg.append(label);
   if(opts.fitPage)pageNumbers.push({label,anchor});
  }
 }
 // abcjs can extend a wrapped or labelled staff past its initial SVG viewport; expand to keep every barline unclipped.
 if(!opts.fitPage)for(const svg of target.querySelectorAll('svg')){
  const ink=svg.getBBox?.(),view=svg.viewBox?.baseVal;
  if(!ink?.width||!view?.width)continue;
  const pad=4,left=Math.min(view.x,ink.x-pad),right=Math.max(view.x+view.width,ink.x+ink.width+pad);
  const top=Math.min(view.y,ink.y-pad),bottom=Math.max(view.y+view.height,ink.y+ink.height+pad);
  if(left!==view.x||right!==view.x+view.width||top!==view.y||bottom!==view.y+view.height){
   const w=right-left,h=bottom-top;
   svg.setAttribute('viewBox',`${left} ${top} ${w} ${h}`);
   if(svg.hasAttribute('width')){
    svg.setAttribute('width',String(w));
    if(svg.parentElement?.style?.width)svg.parentElement.style.width=w+'px';
   }
   if(svg.hasAttribute('height')){
    svg.setAttribute('height',String(h));
    if(svg.parentElement?.style?.height)svg.parentElement.style.height=h+'px';
   }
  }
 }
 if(opts.fitPage){
  // Dense systems can exceed both the requested staff width and abcjs's SVG width.
  // Fit the actual ink, including added labels, with one uniform SVG transform.
  const svg=target.querySelector('svg');
  if(svg){
   placePageNumbers(svg,pageNumbers);
   const ink=svg.getBBox(),pad=8;
   const w=Math.max(width,ink.width+2*pad),h=ink.height+2*pad;
   svg.setAttribute('viewBox',`${ink.x-pad} ${ink.y-pad} ${w} ${h}`);
   svg.setAttribute('preserveAspectRatio','xMidYMin meet');
   svg.style.transform='none';
   svg.style.display='block';
   svg.setAttribute('width','100%');svg.setAttribute('height','100%');
   target.style.width='100%';target.style.height='100%';
  }
 }
 if(opts.reflowPreview&&window.ResizeObserver){
  const renderedWidth=host.clientWidth;
  host._staffObserver=new ResizeObserver(()=>{
   if(!host._staffResizeTimer&&host.clientWidth&&host.clientWidth!==renderedWidth){
    host._staffResizeTimer=setTimeout(async()=>{
     host._staffResizeTimer=0;
     if(!host.isConnected||!host.clientWidth||host.clientWidth===renderedWidth||target.parentNode!==host)return;
     await render(host,sourceLines,sourceOptions);
     sourceOptions.onReflow?.();
    },90);
   }
  });
  host._staffObserver.observe(host);
 }
 host._abc=abc;return abc;
}

window.Staff={toABC,render,loadAbcjs,abcKey,spell};
})();
// Modified by AI on 2027-01-01 11:51:08
