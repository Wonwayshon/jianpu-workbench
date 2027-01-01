'use strict';
// Score output card: flute / original / staff tabs, playback with metronome settings, floating play bar,
// double-tap "play from here", PDF export of the visible tab, and the full-screen page viewer.
(() => {
const $=id=>document.getElementById(id);
const VIEWS={flute:'scoreOutput',source:'scorePreview',staff:'staffOutput',trans:'transBox'};
const TAB_BUTTONS={flute:'viewFlute',source:'viewSource',staff:'viewStaff',trans:'viewTrans'},VIEWER_BUTTONS={flute:'viewerFlute',source:'viewerSource',staff:'viewerStaff',trans:'viewerTrans'};
const HINTS={trans:'可以转整首或某个调号段落。「保持音高」按新调改写数字。「移到新调」保留音级，让所选范围的实际音高跟着升降。',flute:'音名谱：固定 1=C（C=1、D=2…），中音 1 = C4，长笛等 C 调乐器直接照读；每个升降号只管当前一个音。',source:'简谱沿用原谱的调号和音级。点「调」可以切换到音名谱或转调。',staff:'按实际音高记的五线谱（总谱低声部自动用低音谱号），调号沿用原谱；试听时同步高亮。'};
let view='source';
try{const stored=localStorage.getItem('flute.scoreView');if(Object.hasOwn(VIEWS,stored))view=stored}catch{}
$('scoreViewHelp').onclick=()=>AppDialogs.notice(HINTS[view],'谱面说明');
let settings=ScorePlayer.loadSettings(),tempoFromScore=restoredScoreDraft?lastConverted?.source.meta.tempo?.value??null:null;
const save=()=>ScorePlayer.saveSettings(settings);

// ---------- full score: which part to show / play, per-part sound ----------
let partSel=(()=>{try{return localStorage.getItem('flute.partSel')||'all'}catch{return 'all'}})();
let selectedParts=(()=>{try{const ids=JSON.parse(localStorage.getItem('flute.visibleParts')||'[]');return Array.isArray(ids)?ids.filter(x=>typeof x==='string'):[]}catch{return []}})();
const scoreParts=()=>lastConverted?.source?.parts||[];
const highlightedParts=new Set();
const highlightKey=part=>JSON.stringify([part.id,part.name]);
let highlightOnly=false;
try{
 const prefs=JSON.parse(localStorage.getItem('flute.partHighlight'));
 if(Array.isArray(prefs?.parts))for(const key of prefs.parts)if(typeof key==='string')highlightedParts.add(key);
 highlightOnly=prefs?.only===true;
}catch{}
let themeRev=0;
function highlightRole(index){
 if(window.AppTheme?.partHighlight)return AppTheme.partHighlight(index);
 const color='hsl('+((210+index*137.508)%360).toFixed(2)+' 42% 52%)';
 return {surface:color,ink:'currentColor',dot:color};
}
function highlightColor(index){
 return highlightRole(index).surface;
}
document.addEventListener('app-theme-change',()=>{
 themeRev++;
 if(!scoreParts().length)return;
 syncPartBar();
 if(highlightedParts.size){renderMain();if(viewerOpen)rebuild(vIndex,true)}
});
function updateHighlights(){
 try{localStorage.setItem('flute.partHighlight',JSON.stringify({parts:[...highlightedParts],only:highlightOnly}))}catch{}
 renderMain();if(viewerOpen)rebuild(vIndex,true);else ScorePlayer.refreshCursor();
}
let measureOn=false,measureEvery=4,mergeRests=false;
try{mergeRests=localStorage.getItem('flute.mergeRests')==='1';measureOn=localStorage.getItem('flute.measureNumbers')==='1';measureEvery=Math.max(1,Math.min(100,Math.floor(Number(localStorage.getItem('flute.measureEvery'))||4)))}catch{}
const appearance={edition:'classic',names:true,rules:true,autoWrap:true};
try{
 const stored=JSON.parse(localStorage.getItem('flute.scoreAppearance'));
 if(stored&&Object.hasOwn(Jianpu.editions,stored.edition))appearance.edition=stored.edition;
 for(const key of ['names','rules','autoWrap'])if(typeof stored?.[key]==='boolean')appearance[key]=stored[key];
}catch{}
// Settings, the workbench and the reader edit the same device preferences.
const displaySurfaces=['score','viewer','pref'];
function refreshDisplay(){
 if($('scorePanel').hidden&&!viewerOpen){
  pendingDisplay.observe($('scorePanel'),{attributes:true,attributeFilter:['hidden']});
  return;
 }
 renderMain();
 if(viewerOpen)rebuild(vIndex,true);
}
const pendingDisplay=new MutationObserver(()=>{
 if($('scorePanel').hidden)return;
 pendingDisplay.disconnect();
 renderMain();
});
function bindDisplaySwitch(controls,initial,storageKey,update){
 function sync(value){
  for(const control of controls)control.selected=value;
 }
 sync(initial);
 for(const control of controls)control.onchange=()=>{
  const value=control.selected;
  sync(value);
  try{localStorage.setItem(storageKey,value?'1':'0')}catch{}
  update(value,control);
  refreshDisplay();
 };
}
const appearanceGroups=['score','viewer'].map(prefix=>{
 const group=document.createElement('div');
 group.className='score-appearance';
 group.innerHTML='<label class="score-edition-field">谱面样式<app-option-select aria-label="谱面样式"></app-option-select></label>'
  +(prefix==='score'?'<label class="ui-switch switch-row">按宽度自动换行<md-switch data-field="autoWrap" aria-label="按宽度自动换行"></md-switch></label>':'')
  +'<label class="ui-switch switch-row">乐器名称<md-switch data-field="names" aria-label="乐器名称"></md-switch></label>'
  +'<label class="ui-switch switch-row">段落线<md-switch data-field="rules" aria-label="段落线"></md-switch></label>';
 $(prefix+'MergeRests').closest('label').before(group);
 return group;
});
appearanceGroups.push($('prefLayout'));
for(const group of appearanceGroups){
 const select=group.querySelector('app-option-select');
 for(const [id,{name}] of Object.entries(Jianpu.editions))select.add(new Option(name,id));
 select.onchange=()=>changeAppearance('edition',select.value);
 for(const toggle of group.querySelectorAll('md-switch[data-field]'))toggle.onchange=()=>changeAppearance(toggle.dataset.field,toggle.selected);
}
function syncAppearance(){
 for(const group of appearanceGroups){
  group.querySelector('app-option-select').value=appearance.edition;
  for(const toggle of group.querySelectorAll('md-switch[data-field]'))toggle.selected=appearance[toggle.dataset.field];
 }
}
function changeAppearance(key,value){
 appearance[key]=value;syncAppearance();
 try{localStorage.setItem('flute.scoreAppearance',JSON.stringify(appearance))}catch{}
 refreshDisplay();
}
syncAppearance();
const measureCache=new WeakMap(),beatGuideCache=new WeakMap();
let beatGuideOn=false;
try{beatGuideOn=localStorage.getItem('flute.beatGuide')==='1'}catch{}
function syncBeatKey(){
 for(const id of ['scoreBeatGuide','viewerBeatGuide'])$(id).nextElementSibling.hidden=!beatGuideOn;
}
bindDisplaySwitch(displaySurfaces.map(prefix=>$(prefix+'BeatGuide')),beatGuideOn,'flute.beatGuide',value=>{
 beatGuideOn=value;syncBeatKey();
});
syncBeatKey();
function scoreDisplayOptions(lines,v=view,staff=isStaff(v),showTuning=$('scoreErhuKey').selected){
 const whole=v==='draft'?lines:v==='source'?lastConverted?.source?.lines:v==='trans'?(transAllLines||lines):lastConverted?.lines;
 const source=whole||lines,options={mergeRests,measureEvery:measureOn?measureEvery:0,engraving:{...Jianpu.editions[appearance.edition],...appearance}};
 // Keep the identity of opening directives so a tempo change starting a later page stays visible.
 options.openingTempos=new Set();
 for(const line of source){
  if(line.kind==='music')break;
  if(line.name==='tempo')options.openingTempos.add(line);
 }
 if(showTuning){
  const tuning=selectedErhuTuning(v==='trans'?transOpeningKey():Number($('songKey').value));
  options.erhuKey=key=>'（'+ErhuFingering.stringDegrees(tuning,key).join('，')+'）';
 }
 if(!staff&&(v==='source'||v==='flute')&&(showTuning||v==='source'&&$('erhuFinger').selected)){
  const first=source.findIndex(l=>l.kind==='music');
  if(first>=0&&!source.slice(0,first).some(l=>l.kind==='meta'&&l.name==='key')){
   const pc=v==='flute'?0:Number($('songKey').value);
   options.implicitKey={before:source[first],line:{kind:'meta',name:'key',pc,value:KEY_NAMES[pc]}};
  }
 }
 if(beatGuideOn&&!staff){
  if(!beatGuideCache.has(source))beatGuideCache.set(source,Jianpu.beatGuides(source));
  options.beatGuides=beatGuideCache.get(source);
 }
 if(!measureOn&&!mergeRests)return options;
 let numbers=measureCache.get(source);if(!numbers){numbers=Jianpu.numberMeasures(source);measureCache.set(source,numbers)}
 return {...options,measureNumbers:numbers};
}
window.scoreDisplayOptions=scoreDisplayOptions;
const repeatCache=new WeakMap();
let repeatHighlight=false;
try{repeatHighlight=localStorage.getItem('flute.repeatHighlight')==='1'}catch{}
bindDisplaySwitch(displaySurfaces.map(prefix=>$(prefix+'RepeatHighlight')),repeatHighlight,'flute.repeatHighlight',value=>{
 repeatHighlight=value;
});
function screenScoreOptions(){
 const visible=new Set(visiblePartIds()),colors=new Map();
 scoreParts().forEach((part,index)=>{
  if(visible.has(part.id)&&highlightedParts.has(highlightKey(part)))colors.set(part.id,highlightColor(index));
 });
 const source=lastConverted?.source?.lines;
 if(repeatHighlight&&source&&!repeatCache.has(source))repeatCache.set(source,Jianpu.repeatHighlights(source));
 return {partHighlights:colors,highlightOnly:highlightOnly&&colors.size>0,repeatMarks:repeatHighlight&&source?repeatCache.get(source):null};
}
function syncMeasureControls(){
 for(const prefix of displaySurfaces){
  $(prefix+'MergeRests').selected=mergeRests;
  $(prefix+'MeasureNumbers').selected=measureOn;
  $(prefix+'MeasureEvery').value=measureEvery;
  $(prefix+'MeasureStep').hidden=!measureOn;
  $(prefix+'MeasureLess').disabled=measureEvery<=1;
  $(prefix+'MeasureMore').disabled=measureEvery>=100;
 }
}
function changeMeasureControls(prefix){mergeRests=$(prefix+'MergeRests').selected;measureOn=$(prefix+'MeasureNumbers').selected;measureEvery=Math.max(1,Math.min(100,Math.floor(Number($(prefix+'MeasureEvery').value)||4)));
 try{localStorage.setItem('flute.mergeRests',mergeRests?'1':'0');localStorage.setItem('flute.measureNumbers',measureOn?'1':'0');localStorage.setItem('flute.measureEvery',String(measureEvery))}catch{}
 syncMeasureControls();refreshDisplay();
}
for(const prefix of displaySurfaces){
 for(const suffix of ['MeasureNumbers','MeasureEvery','MergeRests'])$(prefix+suffix).onchange=()=>changeMeasureControls(prefix);
 for(const [suffix,delta] of [['MeasureLess',-1],['MeasureMore',1]])$(prefix+suffix).onclick=()=>{
  $(prefix+'MeasureEvery').value=measureEvery+delta;changeMeasureControls(prefix);
 };
}
syncMeasureControls();
const visiblePartIds=()=>partSel==='all'?scoreParts().map(p=>p.id):partSel==='__custom'?selectedParts:[partSel];
const F=lines=>!lines||partSel==='all'?lines:Jianpu.filterParts(lines,visiblePartIds());
let choiceParts=null,highlightOptions='';
function syncPartBar(){
 const parts=scoreParts(),multi=parts.length>1;
 $('partsBtn').hidden=!multi;$('displayPartsSection').hidden=!parts.length;
 if($('viewerPartsBtn'))$('viewerPartsBtn').hidden=!multi;
 if(partSel==='__custom'){selectedParts=selectedParts.filter(id=>parts.some(p=>p.id===id));if(!selectedParts.length)partSel='all'}
 else if(!parts.some(p=>p.id===partSel))partSel='all';
 const choices=$('partDisplayChoices'),selected=new Set(visiblePartIds());
 const onlyPart=selected.size===1?parts.find(p=>selected.has(p.id)):null;
 const btnText=partSel==='all'?`全部 (${parts.length})`:onlyPart?(onlyPart.name===onlyPart.id?onlyPart.id:`${onlyPart.id} · ${onlyPart.name}`):`已选 ${selected.size} 个`;
 $('partsBtnLabel').textContent=btnText;
 $('partsBtn').title='声部：'+btnText;
 $('partsBtn').classList.toggle('on',partSel!=='all');
 if($('viewerPartsBtn')){$('viewerPartsBtn').title='声部：'+btnText;$('viewerPartsBtn').classList.toggle('on',partSel!=='all')}
 if(choiceParts!==parts){
  choiceParts=parts;
  choices.replaceChildren(...parts.map(part=>{
   const row=document.createElement('div'),label=document.createElement('label'),box=document.createElement('md-checkbox');
   const name=part.name===part.id?part.id:part.id+' · '+part.name;
   const text=Object.assign(document.createElement('span'),{className:'part-choice-name',textContent:name});
   row.className='part-choice';
   label.title=name;
   box.value=part.id;box.setAttribute('aria-label',part.name||part.id);
   label.append(box,text);
   row.append(label);
   if(multi){
    const solo=Object.assign(document.createElement('md-text-button'),{type:'button',className:'part-only',textContent:'只看'});
    solo.dataset.part=part.id;solo.setAttribute('aria-label',`只看${name}`);
    solo.onclick=()=>applyVisibleParts([part.id]);
    row.append(solo);
   }
   return row;
  }));
 }
 const soloMode=$('displaySoloMode').selected;
 $('displayPartsSection').classList.toggle('solo-mode',soloMode);
 for(const box of choices.querySelectorAll('md-checkbox')){
  box.checked=selected.has(box.value);box.disabled=!soloMode&&box.checked&&selected.size===1;
 }
 for(const solo of choices.querySelectorAll('.part-only')){
  solo.disabled=selected.size===1&&selected.has(solo.dataset.part);
 }
 const highlightChoices=$('partHighlightChoices'),visible=parts.filter(part=>selected.has(part.id));
 const signature=JSON.stringify([parts,visible.map(part=>part.id),themeRev]);
 if(signature!==highlightOptions){
  highlightOptions=signature;
  highlightChoices.replaceChildren(...visible.map(part=>{
   const chip=document.createElement('md-filter-chip');
   const name=part.name===part.id?part.id:`${part.id} · ${part.name}`;
   const role=highlightRole(parts.indexOf(part));
   chip.className='part-highlight-chip';chip.label=name;chip.title=name;
   chip.dataset.key=highlightKey(part);
   chip.setAttribute('aria-label','高亮 '+name);
   chip.style.setProperty('--part-hl-surface',role.surface);
   chip.style.setProperty('--part-hl-ink',role.ink);
   chip.style.setProperty('--part-hl-dot',role.dot);
   chip.innerHTML='<svg slot="icon" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="5"/></svg>';
   return chip;
  }));
 }
 let active=0;
 for(const chip of highlightChoices.querySelectorAll('md-filter-chip')){
  chip.selected=highlightedParts.has(chip.dataset.key);
  if(chip.selected)active++;
 }
 $('partHighlightCount').textContent='已高亮 '+active;
 $('partHighlightCount').hidden=!active;
 $('partHighlightOnly').selected=highlightOnly;
 $('partHighlightOnly').disabled=!active;
 $('displayPartsCount').textContent=selected.size+' / '+parts.length;
 $('displayAllParts').disabled=selected.size===parts.length;
 $('scorePartPlayback').hidden=parts.length<2;fillPartMixer();
}
function applyVisibleParts(ids){
 const parts=scoreParts();selectedParts=parts.filter(p=>ids.includes(p.id)).map(p=>p.id);
 if(!selectedParts.length)return false;
 partSel=selectedParts.length===parts.length?'all':selectedParts.length===1?selectedParts[0]:'__custom';
 try{localStorage.setItem('flute.partSel',partSel);localStorage.setItem('flute.visibleParts',JSON.stringify(selectedParts))}catch{}
 renderMain();if(viewerOpen)rebuild(vIndex,true);else ScorePlayer.refreshCursor();
 if(settings.partScope==='visible')resumeWithSettings();
 return true;
}
$('displaySoloMode').onclick=()=>setTimeout(()=>syncPartBar(),0);
$('displayAllParts').onclick=()=>{$('displaySoloMode').selected=false;applyVisibleParts(scoreParts().map(p=>p.id))};
$('partHighlightChoices').onclick=event=>{
 const chip=event.target?.closest?.('md-filter-chip');if(!chip)return;
 if(chip.selected)highlightedParts.add(chip.dataset.key);else highlightedParts.delete(chip.dataset.key);
 updateHighlights();
};
$('partHighlightOnly').onchange=()=>{
 highlightOnly=$('partHighlightOnly').selected;
 updateHighlights();
};
$('partDisplayChoices').onchange=event=>{
 const target=event.target;
 if($('displaySoloMode').selected&&target?.value){applyVisibleParts([target.value]);return}
 const boxes=$('partDisplayChoices').querySelectorAll('md-checkbox');
 applyVisibleParts(Array.from(boxes).filter(box=>box.checked).map(box=>box.value));
};

// ---------- custom transposition ----------
const KEY_NAMES=['C','D♭','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
for(let i=0;i<12;i++)$('transKey').add(new Option(`1 = ${KEY_NAMES[i]}`,i));
try{$('transKey').value=localStorage.getItem('flute.transKey')||'7';$('transMode').value=localStorage.getItem('flute.transMode')||'keep'}catch{}
let transLines=null,transAllLines=null,transSource=null,transChoice='',transNotation='jianpu';
try{if(localStorage.getItem('flute.transShow')==='staff')transNotation='staff'}catch{}
let transSections=[],transSectionSource=null;
function syncTransSections(){
 if(transSectionSource===lastConverted)return;
 transSectionSource=lastConverted;
 transSections=[];
 const lines=lastConverted?.source?.lines||[];
 for(const line of lines){
  if(line.kind!=='music')continue;
  let section=transSections.at(-1);
  if(section?.keyLabel!==line.keyLabel){
   section={key:line.keyPc,keyLabel:line.keyLabel,rows:[],firstMeasure:Infinity,lastMeasure:0};
   transSections.push(section);
  }
  section.rows.push(line);
 }
 if(transSections.length>1){
  const numbers=Jianpu.numberMeasures(lines);
  for(const section of transSections)for(const line of section.rows)for(const token of line.tokens){
   const number=numbers.get(token);if(number==null)continue;
   section.firstMeasure=Math.min(section.firstMeasure,number);section.lastMeasure=Math.max(section.lastMeasure,number);
  }
 }
 const select=$('transSection');
 select.replaceChildren(new Option('整首','all'),...transSections.map((section,index)=>{
  const {keyLabel,firstMeasure,lastMeasure}=section;
  const measures=lastMeasure?' · 第 '+firstMeasure+(lastMeasure===firstMeasure?'':'–'+lastMeasure)+' 小节':'';
  return new Option(`第 ${index+1} 段 · 1=${keyLabel}${measures}`,index);
 }));
 select.value='all';
 $('transSectionField').hidden=transSections.length<2;
}
function transposedRows(){
 syncTransSections();
 const target=Number($('transKey').value),move=$('transMode').value==='move',shift=Number($('shift').value);
 const selected=transSections[$('transSection').value],base=selected||transSections[0];
 let interval=move?mod(target-base.key):0;
 if(interval>6)interval-=12;
 const rows=new Map();
 for(const section of transSections){
  const active=!selected||section===selected,delta=active?interval:0;
  const key=active?(move?mod(section.key+delta):target):section.key;
  const label=active&&key!==section.key?KEY_NAMES[key]:section.keyLabel;
  const digits=label.includes('♭')?DIGITS_FLAT:DIGITS_SHARP;
  for(const line of section.rows){
   const movedOctave=line.tonicOctave+Math.floor((section.key+delta)/12);
   const octave=active&&!move?4:Math.min(6,Math.max(2,movedOctave));
   const noteFor=note=>{
    const midi=note.midi+delta;
    let written={octave:note.octave+movedOctave-octave};
    if(active&&(!move||Math.abs(note.acc)>1)){
     const spelling=spellIn({...note,midi:midi-shift-12*(octave-4)},key,section.keyLabel,digits);
     const degree=Number(spelling.label.slice(-1)),acc=spelling.label.startsWith('♭')?-1:spelling.label.startsWith('♯')?1:0;
     written={...spelling,degree,acc,natural:false};
    }
    return {...note,...written,src:note,midi,keyPc:key,keyLabel:label};
   };
   const tokens=line.tokens.map(token=>{
    if(token.t==='note')return noteFor(token);
    if(token.t==='chord'){
     const chord={...token,src:token,notes:token.notes.map(noteFor)};
     for(const note of chord.notes)note.chord=chord;
     return chord;
    }
    return ['percussion','rest'].includes(token.t)?{...token,src:token}:token;
   });
   rows.set(line,{...line,tokens,keyPc:key,keyLabel:label,tonicOctave:octave,transposed:active,sourceLine:line});
  }
 }
 return rows;
}
function buildTransposed(){
 const rows=transposedRows(),result=[];
 let keyLabel,keySource,octave=4;
 for(const line of lastConverted.source.lines){
  if(line.kind==='meta'&&line.name==='key'){keySource=line;continue}
  if(line.kind==='meta'&&line.name==='octave')continue;
  const row=rows.get(line);
  if(row&&row.keyLabel!==keyLabel){
   keyLabel=row.keyLabel;
   result.push({kind:'meta',name:'key',value:keyLabel,pc:row.keyPc,sourceLine:keySource||line});
  }
  if(row&&row.tonicOctave!==octave){
   octave=row.tonicOctave;
   result.push({kind:'meta',name:'octave',value:octave,sourceLine:line});
  }
  result.push(row||line);if(row)keySource=null;
 }
 return result;
}
// Writes the pitch in 1=X by scale degree: the source degree moves by the letter distance between the keys,
// then an accidental covers the rest (F in 1=G is ♭7, not ♯6). Falls back to chromatic digits for double accidentals.
const LETTER=l=>'CDEFGAB'.indexOf(String(l).replace(/[♭♯b#]/g,'')[0]);
function spellIn(t,X,fromKey,digits){
 const src=t.src||t,fromLetter=LETTER(fromKey),toLetter=LETTER(KEY_NAMES[X]);
 if(src.degree&&fromLetter>=0&&toLetter>=0){
  const deg=((src.degree-1+fromLetter-toLetter)%7+7)%7;
  for(let o=-3;o<=4;o++){const acc=t.midi-(60+X+12*o+STEPS[deg]);if(Math.abs(acc)<=1)return {label:(acc>0?'♯':acc<0?'♭':'')+(deg+1),octave:o}}
 }
 const rel=t.midi-(60+X);return {label:digits[((rel%12)+12)%12],octave:Math.floor(rel/12)};
}
window.makeTransposedScore=()=>{
 if(!lastConverted?.hasMusic)throw new Error('请先输入可转换的谱面。');
 const rows=transposedRows(),shift=Number($('shift').value);
 const raw=$('scoreInput').value.split(/\r\n?|\n/),lines=[],expected=[];
 let writtenKey,writtenOctave;
 for(const [index,line] of lastConverted.source.lines.entries()){
  const original=raw[index],comment=original.match(/[%％].*$/)?.[0];
  if(line.kind==='page'){writtenKey=writtenOctave=undefined;lines.push(original);continue}
  if(line.kind==='meta'&&['key','octave'].includes(line.name)){if(comment)lines.push(comment);continue}
  const row=rows.get(line);
  if(!row){lines.push(original);continue}
  // Write the active reference on each archived page so excerpts can open independently.
  if(writtenKey!==row.keyLabel){lines.push('@key 1='+row.keyLabel);writtenKey=row.keyLabel}
  if(writtenOctave!==row.tonicOctave){lines.push('@octave '+row.tonicOctave);writtenOctave=row.tonicOctave}
  const pitches=row.tokens.flatMap(token=>token.t==='chord'?token.notes:token.t==='note'?[token]:[]);
  expected.push(...pitches.map(note=>note.midi));
  if(!row.transposed){lines.push(original);continue}
  const music=Jianpu.serialize([row]);
  lines.push(comment?music.trimEnd()+' '+comment:music);
 }
 const text=lines.join('\n'),first=rows.values().next().value;
 const score=convertScore(text,first.keyPc,first.tonicOctave,shift,first.keyLabel.includes('♭'));
 if(score.notes.length!==expected.length||score.notes.some((pitch,index)=>pitch!==expected[index]))
  throw new Error('转调后的音高与预览不一致，谱面还未保存。');
 return {text,converted:exportText(score,$('keyBtnLabel').textContent),settings:{key:String(first.keyPc),octave:String(first.tonicOctave)}};
};
function refreshTransLines(){
 syncTransSections();
 if(!lastConverted?.hasMusic){$('transOutput').replaceChildren();$('transStaff').replaceChildren();transSource=null;transLines=transAllLines=null;return}
 const choice=[$('transKey').value,$('transMode').value,$('transSection').value].join('|');
 if(transSource!==lastConverted||transChoice!==choice){
  transSource=lastConverted;transChoice=choice;transAllLines=buildTransposed();
 }
 transLines=F(transAllLines);
}
const previewLayout={get reflowPreview(){return appearance.autoWrap},onReflow:()=>{if(!viewerOpen)ScorePlayer.refreshCursor()}};
$('transKey').onchange=$('transMode').onchange=$('transSection').onchange=()=>{
 try{localStorage.setItem('flute.transKey',$('transKey').value);localStorage.setItem('flute.transMode',$('transMode').value)}catch{}
 if(ScorePlayer.isPlaying()&&(viewerOpen?vView:view)==='trans')ScorePlayer.stop();
 idleSeek=null;renderedViews.delete('trans-jianpu');renderedViews.delete('trans-staff');
 if(view==='trans'||viewerOpen&&vView==='trans')refreshTransLines();
 if(view==='trans'){syncErhuBar();renderVisibleScore()}
 if(viewerOpen&&vView==='trans')rebuild(vIndex);
};
const transStaff=()=>transNotation==='staff';
window.scoreTransNotation=staff=>{
 if(staff===undefined)return transStaff();
 transNotation=staff?'staff':'jianpu';
 try{localStorage.setItem('flute.transShow',transNotation)}catch{}
 if(view==='trans'){syncErhuBar();renderVisibleScore()}
};
const isStaff=v=>v==='staff'||(v==='trans'&&transStaff());
const transOpeningKey=()=>transAllLines?.find(l=>l.kind==='music')?.keyPc??Number($('transKey').value);
const staffKey=(v,lines)=>lines?.find(l=>l.kind==='music')?.keyLabel
 ||(v==='trans'?KEY_NAMES[transOpeningKey()]:lastConverted.keyLabel);
// Lines that playback and export use for a tab: the transposition tab has its own pitches.

// ---------- experimental erhu fingering (original and transposed numbered views only) ----------
// Tuning list: "auto" follows the score's key; the fixed tunings stay available.
function currentKeyPc(){return view==='trans'?transOpeningKey():Number($('songKey').value)}
function fillTunings(){
 const sel=$('erhuTuning'),keep=sel.value||(()=>{try{return localStorage.getItem('flute.erhuTuning')||'auto'}catch{return 'auto'}})(),key=currentKeyPc();
 sel.replaceChildren(new Option(`自动 · ${ErhuFingering.tuningLabel(ErhuFingering.autoTuning(key),key)}`,'auto'));
 for(const [label,value] of ErhuFingering.TUNINGS)sel.add(new Option(`${ErhuFingering.stringsName(value,key)} · ${label}`,value.join(',')));
 sel.value=[...sel.options].some(o=>o.value===keep)?keep:'auto';
 labelKeys();
}
try{$('erhuFinger').selected=localStorage.getItem('flute.erhuFinger')==='1'}catch{}
const keySwitch=$('scoreErhuKey');
try{
 const saved=localStorage.getItem('flute.scoreErhuKey')??localStorage.getItem('flute.erhuKey');
 keySwitch.selected=saved==='1'||(saved!=='0'&&$('erhuFinger').selected);
}catch{}
bindDisplaySwitch(displaySurfaces.map(prefix=>$(prefix+'ErhuKey')),keySwitch.selected,'flute.scoreErhuKey',()=>syncErhuBar());
fillTunings();
function erhuPartIds(){
 const parts=scoreParts();if(parts.length<2)return parts.length?[parts[0].id]:[''];
 try{const stored=JSON.parse(localStorage.getItem('flute.erhuParts')||'null');if(stored?.signature===JSON.stringify(parts))return parts.filter(p=>stored.ids?.includes(p.id)).map(p=>p.id)}catch{}
 return [];
}
const erhuCache=new WeakMap();
const erhuAuto=new WeakMap();let lastErhuMap=null;
function selectedErhuTuning(key){
 const value=$('erhuTuning').value;
 return !value||value==='auto'?ErhuFingering.autoTuning(key):value.split(',').map(Number);
}
function erhuFor(lines,v,selectedParts){
 if(!$('erhuFinger').selected||!(v==='source'||v==='trans')||!lines)return null;
 const whole=v==='trans'?(transAllLines||lines):(lastConverted?.source?.lines||lines);
 const song=Number($('songKey').value),keyPc=whole.find(line=>line.kind==='music')?.keyPc??song;
 const tuning=selectedErhuTuning(keyPc);
 const ids=selectedParts||erhuPartIds(),res={tuning,map:new Map(),shifts:0,unplayable:0,trillUnavailable:0};
 // Each instrument has its own hand/bow history. Use the whole part so page breaks do not reset fingering.
 for(const id of ids){
  if(!lines.some(l=>l.kind==='music'&&(l.part||'')===id))continue;
  const only=whole.filter(l=>l.kind!=='music'||(l.part||'')===id);
  let cache=erhuCache.get(whole);if(!cache){cache=new Map();erhuCache.set(whole,cache)}
  const key=JSON.stringify([id,v,keyPc,tuning]);let r=cache.get(key);
  if(!r){r=ErhuFingering.annotate(only,{tuning,keyOf:t=>t.keyPc??keyPc,respectManual:v==='source'});cache.set(key,r)}
  for(const [t,value] of r.map)res.map.set(t,value);
  for(const k of ['shifts','unplayable','trillUnavailable'])res[k]+=r[k]||0;
 }
 // Hand-edited markings ([…] after a note in the text) replace the automatic result on the original score only.
 if(v==='source')for(const l of whole)if(l.kind==='music'&&ids.includes(l.part||''))for(const t of l.tokens)if(t.t==='note'&&t.erhu){erhuAuto.set(t,res.map.get(t))}
 if(v==='source'){res.map=ErhuFingering.applyOverrides(whole,res.map);lastErhuMap=res.map}
 return res.map.size?res:null;
}
function erhuOpts(lines,v,base={},selectedParts,showTuning){
 const options={...base,partNames:scoreParts(),...scoreDisplayOptions(lines,v,false,showTuning),developerChanges:v==='source'?window.ErhuDeveloper?.reviewMap(lastConverted?.source?.lines||lines):null};
 const res=erhuFor(lines,v,selectedParts);if(!res)return options;
 return {...options,annotations:res.map,label:ErhuFingering.label,summary:res};
}
function fillErhuParts(){
 const parts=scoreParts(),button=$('erhuPart'),ids=erhuPartIds();button.hidden=parts.length<2||!$('erhuFinger').selected;
 button.textContent=ids.length?`二胡声部 · 已选 ${ids.length} 个`:'选择二胡声部（未选择）';
 $('viewerErhuParts').hidden=parts.length<2||!$('erhuFinger').selected||!(vView==='source'||vView==='trans');
 $('viewerErhuParts').textContent=ids.length?`二胡声部 (${ids.length})`:'选择二胡声部';
}
function chooseErhuParts(){
 const box=$('erhuPartChoices'),ids=erhuPartIds();box.replaceChildren();$('erhuPartError').hidden=true;
 for(const p of scoreParts()){
  const label=document.createElement('label');label.className='switch-row';const cb=document.createElement('md-checkbox');cb.value=p.id;cb.checked=ids.includes(p.id);
  label.append(cb,p.name===p.id?p.id:`${p.id} · ${p.name}`);box.append(label);
 }
 const d=$('erhuPartDialog');d.showModal?d.showModal():d.setAttribute('open','');
}
$('erhuPart').onclick=$('viewerErhuParts').onclick=chooseErhuParts;
for(const [id,checked] of [['erhuSelectAll',true],['erhuSelectNone',false]])$(id).onclick=()=>{for(const cb of $('erhuPartChoices').querySelectorAll('md-checkbox'))cb.checked=checked};
$('erhuApplyParts').onclick=()=>{
 const ids=[...$('erhuPartChoices').querySelectorAll('md-checkbox')].filter(cb=>cb.checked).map(cb=>cb.value);
 if(!ids.length){$('erhuPartError').textContent='请至少选择一个声部；不需要指法时关闭二胡指法即可。';$('erhuPartError').hidden=false;return}
 try{localStorage.setItem('flute.erhuParts',JSON.stringify({signature:JSON.stringify(scoreParts()),ids}))}catch{}
 $('erhuPartDialog').close();fillErhuParts();renderMain();if(viewerOpen)rebuild(vIndex);
};
// With erhu tuning labels on, the key lists also name the usual strings for each key (1=G → 52 弦).
function labelKeys(){
 const on=$('scoreErhuKey').selected;
 for(const id of ['songKey','transKey'])for(const o of $(id).options){o.dataset.base??=o.text;const pc=Number(o.value);
  o.text=on&&Number.isFinite(pc)?`${o.dataset.base}（${ErhuFingering.stringDegrees(selectedErhuTuning(pc),pc).join('，')}）`:o.dataset.base}
}
function syncErhuBar(){
 const canFinger=view==='source'||(view==='trans'&&!transStaff());
 $('scoreBeatWrap').hidden=isStaff(view);fillErhuParts();
 $('fluteBar').hidden=!(view==='flute'||view==='staff');$('erhuBar').hidden=!canFinger;
 $('erhuTuning').hidden=!(keySwitch.selected||canFinger&&$('erhuFinger').selected);fillTunings();
}
bindDisplaySwitch(['erhuFinger','viewerErhu','prefErhu'].map($),$('erhuFinger').selected,'flute.erhuFinger',(on,control)=>{
 syncErhuBar();
 if(on&&control!==$('prefErhu')&&scoreParts().length>1&&!erhuPartIds().length)chooseErhuParts();
});
$('erhuTuning').onchange=()=>{
 try{localStorage.setItem('flute.erhuTuning',$('erhuTuning').value)}catch{}
 syncErhuBar();refreshDisplay();
};
// Only newly added concert songs take a snapshot. Keep part IDs and print settings local to each score.
window.scoreDisplayDefaults=()=>({
 edition:appearance.edition,names:appearance.names,rules:appearance.rules,flow:appearance.autoWrap,
 numbers:measureOn,interval:measureEvery,rests:mergeRests,beats:beatGuideOn,repeats:repeatHighlight,
 fingers:$('prefErhu').selected,tuning:keySwitch.selected,erhuTuning:$('erhuTuning')?.value||'auto'
});

// ---------- rendering ----------
const renderedViews=new Map();
let previewTicket=0,renderRevision=0;
const afterScorePaint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
const largeScore=()=>lastConverted&&(lastConverted.notes.length+lastConverted.percussionCount>=400||lastConverted.source.lines.length>=48);
function previewProgress(on){
 $('scoreRenderProgress').hidden=$('displayRenderProgress').hidden=!on;
}
function showErhuSummary(summary){
 $('erhuSummary').textContent=summary?`推算：换把 ${summary.shifts} 次${summary.unplayable?`，${summary.unplayable} 个音无法推算（音域或颤音手型，标 ?）`:''}；仅供参考`:'';
}
async function renderVisibleScore(){
 const ticket=++previewTicket,revision=renderRevision,score=lastConverted,v=view;
 const staff=isStaff(v),key=v==='trans'?'trans-'+transNotation:v;
 const host=$(v==='trans'?(staff?'transStaff':'transOutput'):VIEWS[v]);
 if(v==='trans'){$('transOutput').hidden=staff;$('transStaff').hidden=!staff}
 const current=()=>ticket===previewTicket&&score===lastConverted;
 if(!score?.hasMusic||viewerOpen){previewProgress(false);return}
 const cached=renderedViews.get(key);
 if(cached?.revision===revision){
  previewProgress(false);showErhuSummary(cached.summary);
  if(!viewerOpen)ScorePlayer.refreshCursor();
  return;
 }
 try{
  if(staff||largeScore()){previewProgress(true);await afterScorePaint()}
  if(!current())return;
  if(v==='trans')refreshTransLines();
  const lines=v==='trans'?transLines:F(v==='source'?score.source.lines:score.lines);
  let summary;
  if(staff)await Staff.render(host,lines,{keyLabel:staffKey(v,lines),partNames:scoreParts(),...scoreDisplayOptions(lines,v),...screenScoreOptions(),...previewLayout,shouldRender:current});
  else{
   const options=v==='flute'?{...scoreDisplayOptions(lines,v),...screenScoreOptions(),...previewLayout}:erhuOpts(lines,v,{...previewLayout,...screenScoreOptions()});
   Jianpu.render(host,lines,options);summary=options.summary;
  }
  if(!current())return;
  renderedViews.set(key,{revision,summary});showErhuSummary(summary);
  if(!viewerOpen)ScorePlayer.refreshCursor();
 }catch(error){if(current())host.textContent='谱面无法显示：'+error.message}
 finally{if(current())previewProgress(false)}
}
function renderMain(){
 renderRevision++;
 if(!lastConverted?.hasMusic){
  previewTicket++;previewProgress(false);
  if($('scoreOutput').closest('.output-card')?.classList.contains('stale'))return;
  $('displayPartsSection').hidden=$('partsBtn').hidden=$('scorePartPlayback').hidden=true;
  if($('viewerPartsBtn'))$('viewerPartsBtn').hidden=true;
  $('scoreOutput').replaceChildren('输入音符后在这里显示');
  for(const id of ['scorePreview','staffOutput','transOutput','transStaff'])$(id).replaceChildren();
  return;
 }
 syncPartBar();fillErhuParts();syncTransSections();renderVisibleScore();
}
function syncTimingWarning(lines){
 const timing=ScorePlayer.timingWarnings?.(lines||[],true)||[];
 const tempo=lastConverted?.source?.warnings||Jianpu.tempoWarnings(lines||[]);
 const warnings=[...timing,...tempo],panel=$('playbackWarning'),list=$('playbackWarningList');
 const fold=$('playbackWarningFold'),viewer=$('viewerPlaybackWarning');
 const close=$('playbackWarningClose'),recall=$('playbackWarningShow');
 const signature=warnings.map(w=>(w.line||'')+':'+w.message).join('\n');
 if(!warnings.length||syncTimingWarning._dismissed!==signature)syncTimingWarning._dismissed='';
 const rows=warnings.map(({line,message})=>{
  const row=document.createElement(line?'md-text-button':'span');
  row.className='playback-warning-row';row.textContent=message;row.title=message;
  if(line){row.type='button';row.onclick=()=>window.focusScoreLine(line,true)}
  return row;
 });
 list.replaceChildren(...rows);
 const label=timing.length&&tempo.length?'查看播放提示':timing.length?'声部时值不齐':'速度需手动设置';
 const recallLabel=`${label}（${rows.length} 条）`;
 viewer.hidden=!rows.length;
 viewer.title=label;viewer.setAttribute?.('aria-label',label);
 recall.title=recallLabel;recall.setAttribute?.('aria-label',recallLabel);
 const syncVisible=(animate=false)=>{
  const hidden=!rows.length||syncTimingWarning._dismissed===signature;
  panel.hidden=hidden;
  recall.hidden=!rows.length||!hidden;
  if(animate&&!hidden)window.AppControls?.animate(panel,[{opacity:0,translate:'0 6px'},{opacity:1,translate:'0 0'}],180);
 };
 close.onclick=()=>{
  syncTimingWarning._dismissed=signature;
  syncVisible();
  recall.focus?.({preventScroll:true});
 };
 recall.onclick=()=>{
  syncTimingWarning._dismissed='';
  syncVisible(true);
  list.querySelector?.('md-text-button')?.focus?.({preventScroll:true});
 };
 viewer.onclick=()=>{
  closeViewer();
  if(warnings.length===1&&warnings[0].line){window.focusScoreLine(warnings[0].line,true);return}
  syncTimingWarning._dismissed='';syncVisible();
  panel.scrollIntoView({block:'center'});
  list.querySelector('md-text-button')?.focus({preventScroll:true});
 };
 const paint=()=>{
  const collapsed=rows.length>1&&fold.getAttribute('aria-expanded')==='false';
  for(let i=1;i<rows.length;i++)rows[i].hidden=collapsed;
  list.classList.toggle('collapsed',collapsed);
  fold.hidden=rows.length<2;fold.textContent=collapsed?`展开 ${rows.length} 条`:'收起';
 };
 fold.onclick=()=>{
  fold.setAttribute('aria-expanded',String(fold.getAttribute('aria-expanded')==='false'));
  list.scrollTop=0;paint();
 };
 syncVisible();paint();
}
window.onScoreConverted=()=>{
 idleSeek=null;
 if(ScorePlayer.isPlaying())ScorePlayer.stop();
 if(view==='trans'&&lastConverted?.hasMusic)refreshTransLines();
 fillTunings();renderMain();syncTimingWarning(lastConverted?.lines);
 const t=lastConverted?.source.meta.tempo?.value??null;if(t&&t!==tempoFromScore){settings.tempo=t;save()}tempoFromScore=t;syncTempoLabel();
};
function setView(v){
 const keyChanged=(v==='trans')!==(view==='trans');
 view=v;if(keyChanged)idleSeek=null;try{localStorage.setItem('flute.scoreView',v)}catch{}
 for(const [k,id] of Object.entries(VIEWS)){$(id).hidden=k!==v;$(TAB_BUTTONS[k]).setAttribute('aria-pressed',String(k===v))}
 if(keyChanged&&ScorePlayer.isPlaying()&&!viewerOpen)ScorePlayer.stop();
 if(v==='trans'&&lastConverted?.hasMusic)refreshTransLines();
 syncErhuBar();renderVisibleScore();
}
window.setScoreView=setView;
$('viewTrans').onclick=()=>setView('trans');$('viewFlute').onclick=()=>setView('flute');$('viewSource').onclick=()=>setView('source');$('viewStaff').onclick=()=>setView('staff');

// ---------- playback ----------
function syncTempoLabel(){$('playTempoLabel').textContent='='+settings.tempo;$('playSettings').setAttribute('aria-label','播放设置，每分钟 '+settings.tempo+' 拍')}
function showBeat(index,count,signature){
 if(document.hidden||$('scorePanel').hidden)return;
 const box=$('beatDots');
 if(signature)box.title=`节拍器 ${signature}${settings.time==='auto'?' · 跟随谱面':' · 手动拍号'}`;
 ScorePlayer.paintBeatDots(box,index,count);
}
function setPlaying(on,preparing=false){
 setTransportAction(on);
 const seek=$('playSeek');
 seek.classList.toggle('playing',on&&!preparing);
 if(on&&!preparing)seek.classList.add('played');
 if(on)floatAvailable=true;syncFloatPlayer();

 if(!on){$('beatDots').replaceChildren();clearStaffCursor()}
}
function setTransportAction(on,continuing=false){
 const label=on?'暂停播放':continuing?'继续播放':'播放乐谱';
 for(const id of ['playScore','viewerPlay','floatStop']){
  const button=$(id);
  button.classList.toggle('playing',on);button.title=label;button.setAttribute('aria-label',label);
 }
}
function playbackLines(){
 const all=(viewerOpen?vView:view)==='trans'&&transAllLines?transAllLines:lastConverted?.lines;
 return {all,visible:settings.partScope==='visible'};
}
async function startPlayback(startToken,startSeconds,resume=false){
 if(!lastConverted?.hasMusic)return;
 const {all,visible}=playbackLines(),src=visible?F(all):all;
 if(!ScorePlayer.isPlaying()&&!(settings.metronome&&settings.balance>0)){
  const audibleParts=new Set(src.filter(line=>line.kind==='music'&&line.tokens.some(t=>['note','chord','percussion'].includes(t.t))).map(line=>line.part??''));
  const muted=audibleParts.size>0&&[...audibleParts].every(id=>Object.hasOwn(settings.partMute||{},id)&&settings.partMute[id]);
  const reason=settings.muteMelody?'「原曲旋律」已关闭。':settings.balance>=1?'音量已全部分给节拍器。':muted?'当前播放的声部均已静音。':'';
  if(audibleParts.size&&reason){
   const score=lastConverted;
   const restore=await AppDialogs.confirm({title:'恢复乐谱发声',message:reason,accept:'恢复并播放'});
   if(!restore||score!==lastConverted||ScorePlayer.isPlaying())return;
   settings.muteMelody=false;
   if(settings.balance>=1)settings.balance=.5;
   if(muted)applyPartMutes(Object.fromEntries(Object.entries(settings.partMute).filter(([id])=>!audibleParts.has(id))));
   else save();
  }
 }
 const saved=idleSeek;idleSeek=null;pendingSeek=startSeconds??(!startToken&&saved!=null&&saved<pieceLength()?saved:undefined);pendingTempo=settings.tempo;
 resume=resume||pendingSeek!=null;
 syncTimingWarning(src);
 clearTimeout(followTimer);followHold=false;
 const attempt=++playAttempt;
 try{const ok=await ScorePlayer.playReady(src,{...settings,partNames:scoreParts(),startToken,startSeconds:pendingSeek,resume,countIn:!resume&&settings.countIn,getFollowPart:()=>partSel==='all'?undefined:visiblePartIds()[0],onBeat:showBeat,isScoreVisible:()=>!document.hidden&&(viewerOpen||!$('scorePanel').hidden),isProgressVisible:()=>!document.hidden&&floatingSeekVisible(),onPosition:(time,total)=>paintSeek(time,total),onPreparing:seconds=>{pendingSeek=seconds;setPlaying(true,true);$('playScore').title='正在准备音色…'}},()=>{if(attempt===playAttempt){setPlaying(false);clearViewerHighlight()}});
 if(attempt!==playAttempt)return;
 if(ok)setPlaying(true);else if(!ScorePlayer.isPlaying())setPlaying(false);
 }catch{if(attempt===playAttempt){setPlaying(false);$('copyStatus').textContent='音色准备失败，请切换到现有音色后重试。'}}
 finally{if(attempt===playAttempt)pendingSeek=undefined}
}
function pausePlayback(){
 if(!ScorePlayer.isPlaying())return;
 idleSeek=ScorePlayer.position()?.elapsed??pendingSeek??0;
 pendingSeek=undefined;
 ScorePlayer.stop();showClock();
}
function stopPlayback(){
 idleSeek=null;pendingSeek=undefined;ScorePlayer.stop();showClock();
}
const toggle=()=>ScorePlayer.isPlaying()?pausePlayback():startPlayback();
$('playScore').onclick=()=>{floatDismissed=false;toggle()};$('floatStop').onclick=toggle;$('viewerPlay').onclick=toggle;
// The slider and the audio engine use the same seconds after repeats and fermata holds.
const mmss=t=>{t=Math.max(0,Math.round(t||0));return Math.floor(t/60)+':'+String(t%60).padStart(2,'0')};
let idleTotal={},idleSeek=null,seekDraft=null,pendingSeek,pendingTempo,playAttempt=0;
const seekControl=$('playSeek');
const floatingBar=$('floatPlayer'), progressGroup=seekControl.closest('.play-pos');
function floatingSeekVisible(){return progressGroup.parentElement===floatingBar&&!floatingBar.hidden}
function paintSeek(elapsed,total){
 if(!total||seekDraft!==null||seekControl.hasAttribute('data-scrubbing')||document.hidden||viewerOpen||($('scorePanel').hidden&&!floatingSeekVisible()))return;
 seekControl.style.setProperty('--score-progress',String(elapsed/total));
}
function pieceLength(){
 if(!lastConverted?.hasMusic)return 0;
 const {all,visible}=playbackLines(),parts=visible?visiblePartIds().join('\u0000'):'';
 if(idleTotal.all!==all||idleTotal.parts!==parts||idleTotal.tempo!==settings.tempo||idleTotal.shortRests!==settings.shortRests){
  idleTotal={all,parts,shortRests:settings.shortRests,tempo:settings.tempo,value:ScorePlayer.duration(visible?F(all):all,settings)};
 }
 return idleTotal.value;
}
function showClock(){
 const pos=ScorePlayer.position(),total=pos?.total??pieceLength(),now=Math.min(total,seekDraft??pos?.elapsed??pendingSeek??idleSeek??0);
 if(!$('scorePanel').hidden||floatingSeekVisible()){
  const text=mmss(now)+' / '+mmss(total);
  if($('playTime').textContent!==text)$('playTime').textContent=text;
  seekControl.disabled=total<=0;
  if(seekDraft===null&&!seekControl.hasAttribute('data-scrubbing')){seekControl.max=Math.max(1,Math.ceil(total*10)/10);seekControl.value=now}
  seekControl.setAttribute('aria-valuetext',`${mmss(now)}，总长 ${mmss(total)}`);
  seekControl.valueLabel=mmss(now);
  if(!ScorePlayer.isPlaying()){
   const continuing=idleSeek!=null&&idleSeek<total;
   if($('playScore').title!==(continuing?'继续播放':'播放乐谱'))setTransportAction(false,continuing);
  }
 }
 if(floatAvailable&&$('scorePanel').hidden&&!floatingBar.hidden&&!floatingSeekVisible()){
  for(const [id,value] of [['floatElapsed',mmss(now)],['floatTotal',' / '+mmss(total)],['floatTempo','♩ '+settings.tempo]]){
   const label=$(id);if(label.textContent!==value)label.textContent=value;
  }
 }
}
seekControl.addEventListener('pointerdown',()=>{seekControl.dataset.scrubbing=''},true);
const releaseScrub=()=>seekControl.removeAttribute('data-scrubbing');
window.addEventListener('pointerup',releaseScrub,true);
window.addEventListener('pointercancel',releaseScrub,true);
window.addEventListener('blur',releaseScrub);
seekControl.oninput=()=>{seekDraft=Number(seekControl.value);showClock()};
seekControl.onchange=()=>{
 const total=ScorePlayer.position()?.total??pieceLength(),time=Math.min(total,Number(seekControl.value));
 seekDraft=null;
 if(!ScorePlayer.isPlaying())idleSeek=time;
 else if(time>=total){ScorePlayer.stop();idleSeek=total}
 else startPlayback(undefined,time,true);
 showClock();
};
seekControl.onpointercancel=()=>{seekDraft=null;showClock()};
setInterval(()=>{if(!document.hidden)showClock();syncMediaSession()},300);
// System media controls where the platform exposes them (desktop browsers; WebViews mostly ignore Web Audio).
const media='mediaSession' in navigator?navigator.mediaSession:null;let mediaOn=null;
if(media){try{media.setActionHandler('play',()=>{if(!ScorePlayer.isPlaying())startPlayback()});media.setActionHandler('pause',pausePlayback);media.setActionHandler('stop',stopPlayback)}catch{}}
function syncMediaSession(){
 if(!media)return;const on=ScorePlayer.isPlaying();
 if(on!==mediaOn){mediaOn=on;try{media.playbackState=on?'playing':'paused';if(on&&window.MediaMetadata)media.metadata=new MediaMetadata({title:sheetTitle(lastConverted?.source,'')||'乐谱',artist:'笛调之间',album:`♩=${settings.tempo}`})}catch{}}
 const pos=ScorePlayer.position(),duration=pos?.total??pieceLength();
 if(duration>0&&media.setPositionState){try{media.setPositionState({duration,position:Math.min(pos?.elapsed??pendingSeek??idleSeek??0,duration),playbackRate:1})}catch{}}
}
// Floating bar: appears when playback starts and stays (▶ / ⏸) until closed with ✕; drag it anywhere, it snaps to
// the nearest side and remembers where it was.
let floatDismissed=false,floatAvailable=false;
function syncFloatPlayer(){$('floatPlayer').hidden=perform||!!$('scoreViewer').classList.contains?.('editing')||floatDismissed||!floatAvailable}
$('floatClose').onclick=()=>{floatDismissed=true;syncFloatPlayer();stopPlayback()};
(()=>{
 const bar=floatingBar,phone=matchMedia('(max-width:599px)'),EDGE=56,PAD=8;let drag=null,position=null;
 const home=progressGroup.parentElement,score=$('scorePanel');
 function syncProgressHost(){
  const floating=phone.matches&&score.hidden&&!bar.hidden;
  if((progressGroup.parentElement===bar)===floating)return;
  seekDraft=null;releaseScrub();
  if(floating)$('floatStop').after(progressGroup);
  else home.insertBefore(progressGroup,$('playSettings'));
  showClock();
 }
 const observer=new MutationObserver(syncProgressHost);
 for(const el of [score,bar])observer.observe(el,{attributes:true,attributeFilter:['hidden']});
 phone.addEventListener('change',syncProgressHost);
 syncProgressHost();
 const updateClearance=()=>{
  if(bar.hidden||!bar.getClientRects().length)return;
  const abovePlayer=Math.max(0,innerHeight-bar.getBoundingClientRect().top);
  document.documentElement.style.setProperty('--player-clearance',Math.ceil(abovePlayer)+'px');
 };
 const save=()=>{try{localStorage.setItem('flute.floatPos',JSON.stringify(position))}catch{}};
 try{const p=JSON.parse(localStorage.getItem('flute.floatPos')||'null');if(p&&['free','dock'].includes(p.mode)&&Number.isFinite(p.y))position=p}catch{}
 const place=(x,y)=>{
  const maxX=Math.max(PAD,innerWidth-bar.offsetWidth-PAD),maxY=Math.max(PAD,innerHeight-bar.offsetHeight-PAD);
  x=Math.min(maxX,Math.max(PAD,Number.isFinite(x)?x:maxX));y=Math.min(maxY,Math.max(PAD,Number.isFinite(y)?y:maxY));
  bar.style.left=x+'px';bar.style.top=y+'px';bar.style.right='auto';bar.style.bottom='auto';updateClearance();return {x,y,maxX,maxY};
 };
 const remember=(mode,side,placed)=>{position={version:2,mode,...(side?{side}:{}),x:(placed.x-PAD)/Math.max(1,placed.maxX-PAD),y:(placed.y-PAD)/Math.max(1,placed.maxY-PAD)};save()};
 const restore=()=>{
  if(bar.hidden||drag||!bar.getClientRects().length)return;
  if(phone.matches){for(const prop of ['left','right','top','bottom'])bar.style.removeProperty(prop);updateClearance();return}
  if(!position){const r=bar.getBoundingClientRect();const p=place(r.left,r.top);remember('free',null,p);return}
  const maxX=Math.max(PAD,innerWidth-bar.offsetWidth-PAD),maxY=Math.max(PAD,innerHeight-bar.offsetHeight-PAD),modern=position.version===2;
  const x=position.mode==='dock'?(position.side==='left'?PAD:maxX):modern?PAD+position.x*(maxX-PAD):position.x*innerWidth;
  const y=modern?PAD+position.y*(maxY-PAD):position.y*innerHeight;place(x,y);
 };
 const snap=point=>{
  const r=bar.getBoundingClientRect(),left=point.x<=EDGE||r.left<=EDGE,right=point.x>=innerWidth-EDGE||innerWidth-r.right<=EDGE;
  const side=left||right?(point.x<=EDGE?'left':point.x>=innerWidth-EDGE?'right':r.left+r.width/2<innerWidth/2?'left':'right'):null;
  const p=place(side==='left'?PAD:side==='right'?innerWidth-bar.offsetWidth-PAD:r.left,r.top);remember(side?'dock':'free',side,p);
 };
 new MutationObserver(()=>{if(!bar.hidden)requestAnimationFrame(restore)}).observe(bar,{attributes:true,attributeFilter:['hidden']});
 bar.addEventListener('pointerdown',e=>{
  if(phone.matches||e.target.closest('md-icon-button,md-filled-icon-button'))return;const r=bar.getBoundingClientRect();drag={pointer:e.pointerId,x:e.clientX,y:e.clientY,dx:e.clientX-r.left,dy:e.clientY-r.top,moved:false};bar.setPointerCapture(e.pointerId);bar.classList.add('dragging');
 });
 bar.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.pointer)return;if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;drag.moved=true;place(e.clientX-drag.dx,e.clientY-drag.dy)});
 const end=(e,cancelled=false)=>{if(!drag||e.pointerId!==drag.pointer)return;const moved=drag.moved;drag=null;bar.classList.remove('dragging');if(bar.hasPointerCapture(e.pointerId))bar.releasePointerCapture(e.pointerId);if(cancelled)restore();else if(moved)snap({x:e.clientX,y:e.clientY})};
 bar.addEventListener('pointerup',e=>end(e));bar.addEventListener('pointercancel',e=>end(e,true));
 addEventListener('resize',restore);
 if('ResizeObserver' in window)new ResizeObserver(()=>requestAnimationFrame(restore)).observe(bar);
})();
function resumeWithSettings(){
 if(!ScorePlayer.isPlaying())return;
 const beat=ScorePlayer.position()?.beat??(pendingSeek??0)*pendingTempo/60;
 startPlayback(undefined,beat*60/settings.tempo,true);
}

// Staff cursor: a translucent rounded block behind the playing note (drawn in the note's own SVG coordinates).
const SVGNS='http://www.w3.org/2000/svg';
function clearStaffCursor(){for(const r of document.querySelectorAll('.staff-cursor'))r.remove()}
function staffCursor(token,host=$('viewerBody')){
 clearStaffCursor();
 const els=(token?._staffEls||[]).filter(e=>host.contains(e)&&e.isConnected&&e.getClientRects().length);if(!els.length)return;
 const parent=els[0].parentNode;let x1=Infinity,y1=Infinity,x2=-Infinity,y2=-Infinity;
 for(const e of els){if(e.parentNode!==parent||!e.getBBox)continue;const b=e.getBBox();x1=Math.min(x1,b.x);y1=Math.min(y1,b.y);x2=Math.max(x2,b.x+b.width);y2=Math.max(y2,b.y+b.height)}
 if(!Number.isFinite(x1))return;
 const cy=(y1+y2)/2,h=Math.max(y2-y1+16,48),w=Math.max(x2-x1+10,18);
 const rect=document.createElementNS(SVGNS,'rect');
 rect.setAttribute('class','staff-cursor');rect.setAttribute('x',(x1+x2)/2-w/2);rect.setAttribute('y',cy-h/2);rect.setAttribute('width',w);rect.setAttribute('height',h);rect.setAttribute('rx',5);
 parent.insertBefore(rect,parent.firstChild);
}
// Keep the playing note on screen (the viewer turns pages itself).
let lastScroll=0;
document.addEventListener('scoreplay',e=>{
 if(viewerOpen){followInViewer(e.detail.token).then(()=>{if(isStaff(vView))staffCursor(e.detail.token)});return}
 const staff=isStaff(view),host=$(view==='trans'&&staff?'transStaff':VIEWS[view]==='transBox'?'transOutput':VIEWS[view]);
 if(staff)staffCursor(e.detail.token,host);
 const el=staff?e.detail.token._staffEls?.find(node=>host.contains(node)):e.detail.el;
 if(followHold||!el||!host.contains(el))return;
 const r=el.getBoundingClientRect(),now=performance.now(),edge=host.getBoundingClientRect();
 // When the score has its own scrollport, keep the toolbar and transport stationary.
 if(host.scrollHeight>host.clientHeight&&edge.top>=0&&edge.bottom<=innerHeight+1){
  const top=edge.top+host.clientTop,left=edge.left+host.clientLeft;
  const dy=r.top<top?r.top-top:Math.max(0,r.bottom-top-host.clientHeight);
  const dx=r.left<left?r.left-left:Math.max(0,r.right-left-host.clientWidth);
  if((dx||dy)&&(e.detail.refresh||now-lastScroll>400)){
   lastScroll=now;
   const centerNote=dy!==0&&!e.detail.refresh;
   const offset=centerNote?r.top-top+(r.height-host.clientHeight)/2:dy;
   host.scrollBy({top:offset,left:dx,behavior:e.detail.refresh?'instant':'smooth'});
  }
  return;
 }
 if(e.detail.refresh){el.scrollIntoView({block:'nearest',inline:'nearest'});return}
 const scrollY=r.top<70||r.bottom>innerHeight-110,scrollX=r.left<edge.left||r.right>edge.right;
 if((scrollY||scrollX)&&now-lastScroll>400){
  lastScroll=now;el.scrollIntoView({block:scrollY?'center':'nearest',inline:'nearest',behavior:'smooth'});
 }
});

// ---------- settings dialog ----------
const dialog=$('playDialog');
function fillSettings(){
 $('tempoRange').value=settings.tempo;$('playTempo').value=settings.tempo;$('tempoName').textContent=ScorePlayer.tempoName(settings.tempo);
 $('shortRests').selected=!!settings.shortRests;
 $('metroOn').selected=settings.metronome;$('metroAccent').selected=settings.accent;$('metroCountIn').selected=settings.countIn;$('metroTime').value=settings.time;
 fillPartMixer();$('timbreSelect').value=settings.timbre||'flute';$('mixBalance').value=settings.balance??0.5;const b=Number($('mixBalance').value);$('mixHint').textContent=b<0.45?`原曲更响（节拍器 ${Math.round(b*200)}%）`:b>0.55?`节拍器更响（原曲 ${Math.round((1-b)*200)}%）`:'原曲与节拍器一样响';$('playMelody').selected=!settings.muteMelody;
 $('metroOpts').classList.toggle('off',!settings.metronome);
 for(const b of $('patternGrid').children)b.setAttribute('aria-checked',String(b.dataset.id===settings.pattern));
}
function setTempo(v){
 const previous=settings.tempo;settings.tempo=Math.round(Math.min(240,Math.max(30,Number(v)||80)));
 if(idleSeek!=null)idleSeek*=previous/settings.tempo;
 save();fillSettings();syncTempoLabel();resumeWithSettings();
}
ScorePlayer.fillPatternGrid($('patternGrid'),id=>{settings.pattern=id;save();fillSettings();resumeWithSettings()});
const openSettings=()=>{if(dialog.showModal)dialog.showModal();else dialog.setAttribute('open','');fillSettings()};
$('playSettings').onclick=openSettings;
$('playSettingsPhone').onclick=openSettings;
$('viewerPlaySettings').onclick=openSettings;
// Full score: one row per part with its own timbre ("跟随默认" uses the main timbre) and a mute switch.
function applyPartMutes(mutes){
 settings.partMute=mutes;
 for(const p of scoreParts())ScorePlayer.setPartMute(p.id,!!mutes[p.id]);
 save();fillPartMixer();syncTempoLabel();
}
function partVoiceControls(part,name,defaultLabel,controlId,matched){
 const resolved=id=>id==='default'?settings.timbre:id||matched||settings.timbre;
 const stored=Object.hasOwn(settings.partTimbres,part)?settings.partTimbres[part]:'';
 const [primary,...additional]=Array.isArray(stored)?stored:[stored];
 const voices=[primary,...additional.filter(id=>id!==resolved(primary))];
 const selected=voices.map(resolved);
 const group=Object.assign(document.createElement('div'),{className:'part-voices'});
 function update(next,focusId){
  settings.partTimbres={...settings.partTimbres,[part]:next.length===1?next[0]:next};
  if(!next[0]&&next.length===1)delete settings.partTimbres[part];
  save();fillPartMixer();document.getElementById(focusId)?.focus({preventScroll:true});resumeWithSettings();
 }
 for(const [index,value] of voices.entries()){
  const row=Object.assign(document.createElement('div'),{className:'part-voice'});
  const select=document.createElement('app-option-select');
  select.id=controlId+'-timbre-'+index;
  select.setAttribute('aria-label',`${name} · 乐器 ${index+1}`);
  if(index===0){
   const label=ScorePlayer.TIMBRE_LIST.find(([id])=>id===matched)?.[1]||defaultLabel;
   const option=new Option('自动匹配（'+label+'）','');
   option.dataset.display='自动 · '+label;
   select.add(option);
   select.add(new Option('跟随默认（'+defaultLabel+'）','default'));
   if(!value)select.title=option.label;
  }
  for(const [id,label] of ScorePlayer.TIMBRE_LIST){
   if(!selected.includes(id)||selected[index]===id)select.add(new Option(label,id));
  }
  select.value=value;
  select.classList.toggle('is-default',!value);
  select.onchange=()=>{
   const next=voices.slice();next[index]=select.value;
   update([next[0],...next.slice(1).filter(id=>id!==resolved(next[0]))],select.id);
  };
  row.append(select);
  if(index===0){
   const add=document.createElement('md-icon-button');add.type='button';add.className='add-part-voice';add.title='添加合奏乐器';add.id=controlId+'-add';
   add.setAttribute('aria-label',`为${name}添加合奏乐器`);
   add.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M12 5v14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
   const menu=document.createElement('md-menu');menu.className='part-add-menu';menu.id=add.id+'-menu';
   menu.positioning='popover';menu.anchorElement=add;
   add.setAttribute('aria-haspopup','menu');add.setAttribute('aria-controls',menu.id);add.setAttribute('aria-expanded','false');
   for(const [id,label] of ScorePlayer.TIMBRE_LIST)if(!selected.includes(id)){
    const item=document.createElement('md-menu-item'),headline=document.createElement('span');
    headline.slot='headline';headline.textContent=label;item.append(headline);
    item.onclick=()=>{menu.close();update([...voices,id],add.id)};
    menu.append(item);
   }
   add.disabled=selected.length>=ScorePlayer.TIMBRE_LIST.length;
   add.onclick=()=>{if(menu.open)menu.close();else menu.show()};
   menu.addEventListener('opening',()=>add.setAttribute('aria-expanded','true'));
   menu.addEventListener('closed',()=>add.setAttribute('aria-expanded','false'));
   row.append(add,menu);
  }else{
   const remove=Object.assign(document.createElement('md-icon-button'),{type:'button',textContent:'−',title:'移除乐器'});
   remove.setAttribute('aria-label',`从${name}移除${ScorePlayer.TIMBRE_LIST.find(([id])=>id===value)?.[1]}`);
   remove.onclick=()=>update(voices.filter((_,i)=>i!==index),controlId+'-add');row.append(remove);
  }
  group.append(row);
 }
 return group;
}
function fillPartMixer(){
 const parts=scoreParts();
 const defaultLabel=ScorePlayer.TIMBRE_LIST.find(([id])=>id===settings.timbre)?.[1]||'笛子';
 settings.partTimbres=settings.partTimbres||{};settings.partMute=settings.partMute||{};
 const scopeEl=$('playPartScope');
 scopeEl.value=settings.partScope==='visible'?'visible':'all';
 for(const b of scopeEl.children||[])if(b.dataset?.scope)b.selected=b.dataset.scope===scopeEl.value;
 const state=JSON.stringify([parts,defaultLabel,settings.partTimbres,settings.partMute,settings.muteMelody,settings.partScope,partSel]);
 for(const id of ['partMixer','partMixerInline']){
  const box=$(id);if(box.closest&&!box.closest('dialog')?.open||box._mixerState===state)continue;
  box._mixerState=state;box.hidden=!parts.length;box.replaceChildren();if(!parts.length)continue;
  const heading=document.createElement('div');heading.className='part-mixer-heading';
  const title=Object.assign(document.createElement('div'),{className:'sub-title',textContent:'声部音色与发声'});
  const tools=document.createElement('div');tools.className='toolbar';
  const mutedCount=parts.filter(p=>!!settings.partMute[p.id]).length;
  const audibleCount=parts.length-mutedCount;
  for(const [label,muted] of [['全部发声',false],['全部静音',true]]){
   const b=document.createElement('md-text-button');b.type='button';b.textContent=label;
   b.disabled=muted?mutedCount===parts.length:mutedCount===0;
   b.onclick=()=>applyPartMutes(Object.fromEntries(parts.filter(()=>muted).map(p=>[p.id,true])));tools.append(b);
  }
  heading.append(title);if(parts.length>1)heading.append(tools);
  box.append(heading);
  const hint=settings.muteMelody?'开启「原曲旋律」后可听到声部。'
   :settings.partScope==='visible'&&partSel!=='all'?'当前只播放显示的声部。切换「全部声部」可听伴奏。':'';
  if(hint)box.append(Object.assign(document.createElement('p'),{className:'subtle compact',textContent:hint}));
  for(const p of parts){
   const muted=!!settings.partMute[p.id],isSolo=parts.length>1&&audibleCount===1&&!muted;
   const row=document.createElement('div');row.className='part-row';row.classList.toggle('is-muted',muted);
   const name=p.name===p.id?p.id:`${p.id} · ${p.name}`;
   const switchId=id+'-voice-'+p.id;
   const label=Object.assign(document.createElement('label'),{className:'part-name',textContent:name,title:name,htmlFor:switchId});
   const mute=document.createElement('span');mute.className='part-switch';
   const cb=Object.assign(document.createElement('md-icon-button'),{id:switchId,type:'button',toggle:true,selected:!muted,title:muted?'取消静音':'静音'});
   cb.setAttribute('aria-label',`${name}${muted?'取消静音':'静音'}`);
   cb.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="m16 9 5 6m0-6-5 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><svg slot="selected" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
   cb.onchange=()=>applyPartMutes({...settings.partMute,[p.id]:!cb.selected});mute.append(cb);
   const voices=partVoiceControls(p.id,name,defaultLabel,id+'-controls-'+encodeURIComponent(p.id),ScorePlayer.matchPartTimbre(p));
   const solo=document.createElement('md-text-button');solo.type='button';solo.textContent='只听';
   solo.classList.toggle('is-solo',isSolo);
   solo.title=isSolo?'恢复全部声部发声':`只听${name}`;
   solo.setAttribute('aria-label',isSolo?`取消只听${name}`:`只听${name}`);
   solo.setAttribute('aria-pressed',String(isSolo));
   solo.onclick=()=>applyPartMutes(isSolo?{}:Object.fromEntries(parts.map(x=>[x.id,x.id!==p.id])));
   const output=Object.assign(document.createElement('div'),{className:'part-output'});
   output.append(mute);if(parts.length>1)output.append(solo);
   row.append(label,voices,output);box.append(row);
  }
 }
}
window.refreshScoreMixer=fillPartMixer;
$('playPartScope').onclick=event=>{
 const button=event.target?.closest?.('[data-scope]');if(!button)return;
 const next=button.dataset.scope;if(next===settings.partScope)return;
 settings.partScope=next;save();fillPartMixer();resumeWithSettings();
};
for(const [id,label] of ScorePlayer.TIMBRE_LIST)$('timbreSelect').add(new Option(label,id));
$('timbreSelect').onchange=()=>{settings.timbre=$('timbreSelect').value;save();fillPartMixer();syncTempoLabel();if(ScorePlayer.isPlaying())resumeWithSettings()};
document.addEventListener('score-timbre-choice',({detail})=>{if(!ScorePlayer.TIMBRE_LIST.some(([id])=>id===detail.id))return;ScorePlayer.stop();settings.timbre=detail.id;save();fillSettings();syncTempoLabel();});
$('timbrePreview').onclick=()=>{if(ScorePlayer.isPlaying())ScorePlayer.stop();ScorePlayer.previewTimbre($('timbreSelect').value)};$('floatSettings').onclick=openSettings;
$('tempoRange').oninput=()=>{$('tempoName').textContent=ScorePlayer.tempoName(Number($('tempoRange').value));$('playTempo').value=$('tempoRange').value};
$('tempoRange').onchange=()=>setTempo(Number($('tempoRange').value));
$('playTempo').onchange=()=>setTempo($('playTempo').value);
for(const b of dialog.querySelectorAll('[data-step]'))b.onclick=()=>setTempo(settings.tempo+Number(b.dataset.step));
let taps=[];$('tapTempo').onclick=()=>{const now=performance.now();taps=taps.filter(t=>now-t<2500);taps.push(now);if(taps.length>=2){const gaps=taps.slice(1).map((t,i)=>t-taps[i]).slice(-4);setTempo(60000/(gaps.reduce((a,b)=>a+b,0)/gaps.length))}};
const applySound=()=>{if(!ScorePlayer.setPlaybackSound(settings))resumeWithSettings()};
const bindCheck=(id,key,update)=>{$(id).onchange=()=>{settings[key]=$(id).selected;save();fillSettings();update?.()}};
bindCheck('metroOn','metronome',applySound);
bindCheck('metroAccent','accent',resumeWithSettings);
bindCheck('metroCountIn','countIn');
bindCheck('shortRests','shortRests',()=>{
 const {all,visible}=playbackLines();if(!all)return;
 const running=ScorePlayer.isPlaying(),seconds=ScorePlayer.position()?.elapsed??pendingSeek??idleSeek;
 if(seconds!=null||running){
  const plan=ScorePlayer.schedule(visible?F(all):all,{...settings,shortRests:true});
  const beat=(seconds??0)*settings.tempo/60;
  const at=plan.practiceClock?(settings.shortRests?plan.practiceClock.shorten(beat):plan.practiceClock.expand(beat)):beat;
  const next=at*60/settings.tempo;
  if(running)startPlayback(undefined,next,true);else idleSeek=next;
 }
 showClock();
});
$('playMelody').onchange=()=>{settings.muteMelody=!$('playMelody').selected;save();fillSettings();applySound()};
$('metroTime').onchange=()=>{settings.time=$('metroTime').value;save();resumeWithSettings()};
// Balance changes apply live (no restart).
$('mixBalance').oninput=()=>{settings.balance=Number($('mixBalance').value);fillSettings();ScorePlayer.setBalance(settings.balance)};$('mixBalance').onchange=()=>{settings.balance=Number($('mixBalance').value);save();ScorePlayer.setBalance(settings.balance)};
dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});

// ---------- double tap: play from here ----------
// ---------- hand-editing erhu markings: tap a marking, change it, the text gets 「[外二⊓]」 after that note ----------
const ERHU_GROUPS=[['bow','弓法',[['','自动'],['⊓','出弓 ⊓'],['V','进弓 V'],['无弓','不标']]],['string','弦',[['','自动'],['内','内弦'],['外','外弦']]],
 ['finger','指法',[['','自动'],['〇','〇'],['一','一'],['二','二'],['三','三'],['四','四']]],['shift','上下滑',[['','自动'],['↓','↓ 往下（音变高）'],['↑','↑ 往上（音变低）'],['无换','不标']]]];
let erhuDlg=null,erhuTok=null;
function erhuEditor(){
 if(erhuDlg)return erhuDlg;
 const d=document.createElement('dialog');d.className='sheet erhu-edit-sheet';d.setAttribute('aria-label','修改二胡指法');
 d.innerHTML='<div class="sheet-body"><div class="sheet-head"><h2>修改指法 <small class="erhu-edit-note"></small></h2><md-icon-button type="button" class="sheet-close" data-close aria-label="关闭" title="关闭"><span aria-hidden="true">×</span></md-icon-button></div>'
  +ERHU_GROUPS.map(([k,label,opts])=>`<div class="erhu-edit-row"><span>${label}</span><div class="erhu-edit-opts" role="radiogroup" aria-label="${label}" data-k="${k}">${opts.map(([v,t])=>`<md-filled-tonal-button type="button" role="radio" data-v="${v}">${t}</md-filled-tonal-button>`).join('')}</div></div>`).join('')
  +'<div class="erhu-edit-row"><span>其他</span><div class="erhu-edit-opts"><md-filled-tonal-button type="button" data-x="滑" aria-pressed="false">滑（带指换把）</md-filled-tonal-button><md-filled-tonal-button type="button" data-x="伸" aria-pressed="false">伸（四指延伸）</md-filled-tonal-button><md-filled-tonal-button type="button" data-x="-" aria-pressed="false">隐藏这个音的标记</md-filled-tonal-button></div></div>'
  +'<p class="subtle erhu-edit-auto"></p><p class="erhu-edit-warning" role="status" hidden></p><div class="dialog-actions"><md-text-button type="button" data-reset>恢复自动</md-text-button><md-text-button type="button" data-reset-all>整首恢复自动</md-text-button><span class="grow"></span><md-filled-button type="button" class="primary" data-save>保存</md-filled-button></div></div>';
 document.body.append(d);
 d.querySelector('[data-close]').onclick=()=>d.close();d.addEventListener('click',e=>{if(e.target===d)d.close()});
 for(const g of d.querySelectorAll('[data-k]'))g.addEventListener('click',e=>{const b=e.target.closest('[data-v]');if(!b)return;for(const x of g.children)x.setAttribute('aria-checked',String(x===b))});
 for(const b of d.querySelectorAll('[data-x]'))b.onclick=()=>b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'));
 // Resets ask twice: the first tap arms the button for 3 seconds.
 const twice=(b,label,run)=>{let t=0;b.onclick=()=>{if(b.classList.contains('armed')){clearTimeout(t);b.classList.remove('armed');b.textContent=label;run();return}b.classList.add('armed');b.textContent='确认'+label+'？';t=setTimeout(()=>{b.classList.remove('armed');b.textContent=label},3000)}};
 twice(d.querySelector('[data-reset]'),'恢复自动',()=>{d.close();writeErhu(erhuTok,'')});
 twice(d.querySelector('[data-reset-all]'),'整首恢复自动',()=>{d.close();clearAllErhu()});
 d.querySelector('[data-save]').onclick=()=>{d.close();writeErhu(erhuTok,erhuText())};
 return erhuDlg=d;
}
function erhuText(){
 const d=erhuDlg,pick=k=>d.querySelector(`[data-k="${k}"] :is([aria-checked=true],[data-aria-checked=true])`)?.dataset.v||'',on=x=>d.querySelector(`[data-x="${x}"]`).getAttribute('aria-pressed')==='true';
 if(on('-'))return '-';
 return pick('string')+pick('finger')+(on('滑')?'滑':'')+(on('伸')?'伸':'')+pick('bow')+pick('shift');
}
function openErhuEditor(t){
 if(vEdit)editSelect(t);
 const d=erhuEditor();erhuTok=t;const o=t.erhu?ErhuFingering.parseOverride(t.erhu):{},auto=erhuAuto.get(t)??(lastErhuMap?.get(t))??null;
 const cur={bow:'bow' in o?(o.bow==='down'?'⊓':o.bow==='up'?'V':'无弓'):'',string:'string' in o?(o.string===0?'内':'外'):'',finger:'finger' in o?'〇一二三四'[o.finger]:'',shift:'shift' in o?(o.shift==='up'?'↓':o.shift==='down'?'↑':'无换'):''};
 for(const g of d.querySelectorAll('[data-k]'))for(const b of g.children)b.setAttribute('aria-checked',String(b.dataset.v===cur[g.dataset.k]));
 d.querySelector('[data-x="滑"]').setAttribute('aria-pressed',String(!!o.guide));d.querySelector('[data-x="伸"]').setAttribute('aria-pressed',String(!!o.extended));d.querySelector('[data-x="-"]').setAttribute('aria-pressed',String(!!o.hide));
 d.querySelector('.erhu-edit-note').textContent=`第 ${t.line} 行`;
 const shown=lastErhuMap?.get(t),warning=d.querySelector('.erhu-edit-warning');warning.hidden=!shown?.review?.length;warning.textContent=shown?.review?.join('；')||'';
 const a=auto||{};d.querySelector('.erhu-edit-auto').textContent=auto?`当前手型推算：${a.string===0?'内':'外'}弦 ${a.finger==null?'?':'〇一二三四'[a.finger]}指${a.bow?' · '+(a.bow==='down'?'出弓 ⊓':'进弓 V'):''}${a.shift?' · 上下滑 '+(a.shift==='up'?'↓':'↑'):''}。没改的项保持自动。`:'没改的项保持自动。';
 d.showModal();
}
// Rewrites the note's […] in the score text (the source text keeps columns 1:1 for these lines).
function writeErhu(t,text){
 const ta=$('scoreInput'),lines=ta.value.replace(/\r\n?/g,'\n').split('\n'),i=(t.line||0)-1,line=lines[i];
 if(line==null||t.col==null||!t.len)return;
 if(Jianpu.normalize(line).length!==line.length||Jianpu.normalize(line).slice(t.col,t.col+t.len)!==noteSlice(line,t)){$('copyStatus').textContent='这一行有需要规范化的字符，请直接在乐谱文本里修改。';return}
 const beforeText=ta.value,beforeShown=lastErhuMap?.get(t),tuning=$('erhuTuning').value;
 const end=t.col+t.len;lines[i]=line.slice(0,end)+(text?`[${text}]`:'')+line.slice(end+(t.erhuLen||0));
 if(vEdit){const inp=$('viewerBody').querySelector(`.edit-line[data-i="${i}"]`);editFocus={i,start:t.col,end:end+(text?text.length+2:0),scrollLeft:inp?.scrollLeft||0}}
 ta.value=lines.join('\n');ta.dispatchEvent(new Event('input',{bubbles:true}));
 const afterToken=lastConverted?.source?.notes.find(n=>n.line===t.line&&n.col===t.col);window.ErhuDeveloper?.recordEdit(beforeText,ta.value,t,beforeShown,lastErhuMap?.get(afterToken),tuning);
 $('copyStatus').textContent=text?'已修改这个音的二胡标记，会随乐谱一起保存和导出。':'已恢复自动推算的标记。';
 if(viewerOpen)rebuild(vIndex);
}
// Removes every hand-edited […] marking from the score text.
function clearAllErhu(){
 const ta=$('scoreInput'),before=ta.value,after=before.replace(/(^|[^\s\[])\[([^\]\d\s][^\]\s]{0,15})\]/gm,(m,a,b,o,str)=>{const lineStart=str.lastIndexOf('\n',o)+1;return /^\s*$/.test(str.slice(lineStart,o+a.length))?m:a});
 if(after===before){$('copyStatus').textContent='这首谱子没有手改的二胡标记。';return}
 const snapshots=new Map((lastConverted?.source.notes||[]).map(t=>[t.line+':'+t.col,lastErhuMap?.get(t)]));
 ta.value=after;ta.dispatchEvent(new Event('input',{bubbles:true}));window.ErhuDeveloper?.recordReset(before,after,snapshots,new Map((lastConverted?.source.lines.flatMap(l=>l.kind==='music'?l.tokens.filter(t=>t.t==='note'):[])||[]).map((t,i)=>[i,lastErhuMap?.get(t)])),$('erhuTuning').value);$('copyStatus').textContent='已把整首的二胡标记恢复为自动推算。';if(viewerOpen)rebuild(vIndex);
}
const noteSlice=(line,t)=>Jianpu.normalize(line).slice(t.col,t.col+t.len);
document.addEventListener('click',e=>{
 const a=e.target.closest?.('.jp-anno');if(!a||a.closest('.jp-dev-change')||!a.closest('#scorePreview,.viewer-body')||a.closest('.viewer.perform'))return;
 const t=tokenAt(a);if(!t||t.t!=='note')return;e.stopPropagation();
 if(t.src||!t.line){$('copyStatus').textContent='请在「原调」简谱里修改二胡标记。';return}
 openErhuEditor(t);
},true);
function tokenAt(target){for(let el=target;el&&el!==document.body;el=el.parentNode)if(el._token)return el._token;return null}
let lastTap={t:0,x:0,y:0},startToken=null,hideTimer=0;
// Note actions are available by mouse double-click or touch hold.
function showStartHere(x,y,token){
 startToken=token;const b=$('startHere'),src=token.src||token;
 $('startHereErhu').hidden=!(token.t==='note'&&!token.src&&token.line&&$('erhuFinger').selected&&lastErhuMap?.has(token));
 $('startHereEdit').hidden=!(src.line&&src.col!=null);
 b.hidden=false;
 const w=b.offsetWidth||260;b.style.left=Math.max(8,Math.min(innerWidth-w-8,x-w/2))+'px';b.style.top=Math.max(8,y-64)+'px';
 clearTimeout(hideTimer);hideTimer=setTimeout(()=>{b.hidden=true},6000);
}
// 编辑: in full screen go to edit mode at this note; on the page select its text in 乐谱文本.
async function editAtNote(token){
 const src=token.src||token;if(!src.line)return;
 if(viewerOpen){if(!vEdit){vEdit=true;syncReaderTools();syncFloatPlayer();await rebuild(vIndex)}editSelect(src);return}
 const ta=$('scoreInput'),lines=ta.value.replace(/\r\n?/g,'\n').split('\n');let start=0;for(let i=0;i<src.line-1&&i<lines.length;i++)start+=lines[i].length+1;
 start+=src.col||0;const end=start+(src.len||1)+(src.erhuLen||0);
 window.setScorePane?.('text');ta.focus();ta.setSelectionRange(start,end);
 const lh=parseFloat(getComputedStyle(ta).lineHeight)||28;ta.scrollTop=Math.max(0,(src.line-3)*lh);
}
function onTap(e){
 if(perform)return; // taps turn pages in performance mode
 const token=tokenAt(e.target);if(!token||!['note','rest','percussion','chord','dash'].includes(token.t)){lastTap.t=0;return}
 const now=performance.now();
 if(now-lastTap.t<380&&Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y)<30){lastTap.t=0;e.preventDefault();showStartHere(e.clientX,e.clientY,token);return}
 lastTap={t:now,x:e.clientX,y:e.clientY};
}
let hold=null;
function cancelHold(){if(hold)clearTimeout(hold.timer);hold=null}
for(const id of ['scoreOutput','scorePreview','staffOutput','transOutput','transStaff','viewerBody']){
 const host=$(id);
 host.addEventListener('pointerdown',e=>{
  cancelHold();const token=tokenAt(e.target);
  if(perform||!e.isPrimary||e.pointerType==='mouse'||!token||!['note','rest','percussion','chord','dash'].includes(token.t))return;
  const {clientX:x,clientY:y}=e;
  hold={x,y,timer:setTimeout(()=>{lastTap.t=0;showStartHere(x,y,token);cancelHold()},500)};
 });
 host.addEventListener('pointermove',e=>{if(hold&&Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>8)cancelHold()});
 for(const name of ['pointercancel','pointerleave','pointerup'])host.addEventListener(name,cancelHold);
 host.addEventListener('contextmenu',e=>{if(!perform&&tokenAt(e.target)&&e.pointerType!=='mouse')e.preventDefault()});
 host.addEventListener('pointerup',e=>{if(e.pointerType==='mouse')onTap(e)});
}
$('startHerePlay').onclick=()=>{$('startHere').hidden=true;ScorePlayer.stop();startPlayback(startToken)};
$('startHereEdit').onclick=()=>{$('startHere').hidden=true;editAtNote(startToken)};
$('startHereErhu').onclick=()=>{$('startHere').hidden=true;openErhuEditor(startToken)};
document.addEventListener('pointerdown',e=>{if(!$('startHere').contains(e.target)&&!tokenAt(e.target))$('startHere').hidden=true});

// ---------- practice selected written measures ----------
let drillIndex=null,drillSelection=new Set(),drillPresets=new Map(),drillLines=[],drillRun=0,drillPlaying=false,drillMode='range',drillAnchor=null,drillLoopTimer=0;
const drill=$('drillDialog');
const drillNumbers=()=>[...drillSelection].sort((a,b)=>a-b);
function formatDrillRanges(nums){
 if(!nums.length)return '';
 const ranges=[];let start=nums[0],end=nums[0];
 for(let i=1;i<nums.length;i++){
  if(nums[i]===end+1)end=nums[i];
  else{ranges.push(start===end?String(start):`${start}–${end}`);start=end=nums[i]}
 }
 ranges.push(start===end?String(start):`${start}–${end}`);
 return ranges.join('、');
}
function stopDrill(){
 ++drillRun;clearTimeout(drillLoopTimer);drillLoopTimer=0;
 if(drillPlaying)ScorePlayer.stop();drillPlaying=false;$('drillPlay').textContent='播放';$('drillDots').replaceChildren();
}
function syncDrillSelection(){
 const nums=drillNumbers(),total=drillIndex?.bars.length||0;
 for(const b of $('drillBars').children){
  const n=Number(b.dataset.bar),on=drillSelection.has(n);
  b.setAttribute('aria-pressed',String(on));
  b.classList.toggle('is-edge',on&&(!drillSelection.has(n-1)||!drillSelection.has(n+1)));
 }
 $('drillCount').textContent=nums.length?`第 ${formatDrillRanges(nums)} 小节（共 ${nums.length} 节）`:'未选择小节';
 $('drillPickHint').textContent=drillMode==='range'
  ?(drillAnchor!=null?`已选起点第 ${drillAnchor} 小节，再点结束小节框选区间`:'先后点击起止小节，快速框选练习乐句；较暗格为全休止小节')
  :'点选任意小节单独加入或移出练习';
 $('drillClear').disabled=!nums.length;
 $('drillAll').disabled=total>0&&nums.length===total;
 $('drillEnter').disabled=!nums.length;
}
function setDrillMode(mode){
 drillMode=mode;drillAnchor=null;
 for(const b of $('drillPickMode').children)if(b.dataset?.mode)b.selected=b.dataset.mode===mode;
 syncDrillSelection();
}
function enterDrill(){
 if(!drillSelection.size)return;stopDrill();
 drillLines=ScoreDrills.excerpt(drillIndex,drillSelection);
 const displayLines=F(drillLines);
 const rangeText=formatDrillRanges(drillNumbers());
 $('drillChoose').hidden=true;$('drillSession').hidden=false;$('drillStatus').textContent='';
 $('drillSelection').textContent=`第 ${rangeText} 小节（共 ${drillSelection.size} 节）`;
 if(!$('drillName').value)$('drillName').value=('练习 · 第 '+rangeText+' 小节').slice(0,60);
 Jianpu.render($('drillScore'),displayLines,{partNames:scoreParts(),measureEvery:0});
}
function chooseDrill(){stopDrill();drillAnchor=null;$('drillSession').hidden=true;$('drillChoose').hidden=false;syncDrillSelection()}
function fillDrillPresets(){
 drillPresets=ScoreDrills.saved($('scoreInput').value,drillIndex);
 $('drillSavedRow').hidden=!drillPresets.size;
 $('drillSaved').replaceChildren(new Option('选择已存练习',''),...Array.from(drillPresets.keys(),name=>new Option(name,name)));
}
function openDrill(token){
 if(!lastConverted?.hasMusic)return;
 ScorePlayer.stop();$('startHere').hidden=true;$('drillStatus').textContent='';
 drillIndex=ScoreDrills.indexScore(lastConverted.source.lines);
 const t=token?.src||token,n=drillIndex.byToken.get(t)||drillIndex.byToken.get(t?.chord);
 drillSelection=new Set(n?[n]:[]);drillAnchor=null;$('drillName').value='';$('drillTempo').value=settings.tempo;$('drillClick').selected=settings.metronome;
 setDrillMode('range');fillDrillPresets();$('drillBars').replaceChildren();
 const visible=new Set(visiblePartIds()),fragment=document.createDocumentFragment();
 drillIndex.bars.forEach((group,i)=>{
  const activeGroup=group.filter(s=>!s.line.part||visible.has(s.line.part));
  const checkGroup=activeGroup.length?activeGroup:group;
  const hasSound=checkGroup.some(s=>s.chunk.some(tok=>tok.t==='note'||tok.t==='chord'||tok.t==='percussion'));
  const previewSource=checkGroup.find(s=>s.chunk.some(tok=>tok.t==='note'||tok.t==='chord'||tok.t==='percussion'))||checkGroup[0];
  const preview=Jianpu.serialize([{kind:'music',tokens:previewSource.chunk}]).trim();
  const b=document.createElement('button');b.type='button';b.className='drill-bar-cell'+(hasSound?'':' is-rest');
  b.dataset.bar=String(i+1);b.textContent=String(i+1);
  b.setAttribute('aria-label',`第 ${i+1} 小节${hasSound?'':'（休止）'}`);
  b.title=`第 ${i+1} 小节 · ${preview}`;
  fragment.append(b);
 });
 $('drillBars').append(fragment);chooseDrill();drill.showModal();
 $('drillBars').querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
}
$('startHereDrill').onclick=()=>openDrill(startToken);$('openScoreDrills').onclick=()=>openDrill(null);
$('drillPickMode').onclick=e=>{const b=e.target?.closest?.('[data-mode]');if(b)setDrillMode(b.dataset.mode)};
$('drillClear').onclick=()=>{drillSelection.clear();drillAnchor=null;syncDrillSelection()};
$('drillAll').onclick=()=>{drillSelection=new Set(drillIndex.bars.map((_,i)=>i+1));drillAnchor=null;syncDrillSelection()};
$('drillBars').onclick=e=>{
 const b=e.target.closest('.drill-bar-cell');if(!b)return;
 const n=Number(b.dataset.bar);
 if(drillMode==='range'&&!e.shiftKey){
  if(drillAnchor==null){drillAnchor=n;drillSelection=new Set([n])}
  else{
   const a=Math.min(drillAnchor,n),z=Math.max(drillAnchor,n);
   drillSelection=new Set();for(let k=a;k<=z;k++)drillSelection.add(k);
   drillAnchor=null;
  }
 }else{
  if(e.shiftKey&&drillAnchor!=null){
   const a=Math.min(drillAnchor,n),z=Math.max(drillAnchor,n);
   for(let k=a;k<=z;k++)drillSelection.add(k);
  }else{
   if(drillSelection.has(n))drillSelection.delete(n);else drillSelection.add(n);
   drillAnchor=n;
  }
 }
 syncDrillSelection();
};
$('drillEnter').onclick=enterDrill;$('drillReselect').onclick=chooseDrill;
$('drillSaved').onchange=()=>{const name=$('drillSaved').value,p=drillPresets.get(name);if(!p)return;
 drillSelection=new Set(p.bars);$('drillTempo').value=p.tempo;$('drillClick').selected=p.click;$('drillName').value=name;enterDrill();
};
$('drillClose').onclick=()=>drill.close();drill.addEventListener('close',stopDrill);
function drillTempo(){const input=$('drillTempo');if(!input.value||!input.reportValidity())return null;return Number(input.value)}
function nudgeDrillTempo(delta){
 const cur=Number($('drillTempo').value)||settings.tempo||80;
 const next=Math.max(20,Math.min(300,cur+delta));
 $('drillTempo').value=String(next);
 if(drillPlaying)playDrill((ScorePlayer.position()?.beat||0)*60/next);
}
$('drillTempoDown').onclick=()=>nudgeDrillTempo(-5);
$('drillTempoUp').onclick=()=>nudgeDrillTempo(5);
async function playDrill(startSeconds){
 const tempo=drillTempo();if(!tempo)return;stopDrill();
 const run=drillRun;drillPlaying=true;$('drillPlay').textContent='停止';$('drillStatus').textContent='';
 const playLines=settings.partScope==='visible'?F(drillLines):drillLines;
 try{
  const ok=await ScorePlayer.playReady(playLines,{...settings,partNames:scoreParts(),tempo,startSeconds,metronome:$('drillClick').selected,muteMelody:false,time:'auto',countIn:settings.countIn&&startSeconds==null,
   onBeat:(i,n)=>{if(run===drillRun)ScorePlayer.paintBeatDots($('drillDots'),i,n)}},()=>{
   if(run!==drillRun)return;
   if($('drillLoop').selected){
    $('drillDots').replaceChildren();
    drillLoopTimer=setTimeout(()=>{if(run===drillRun&&drillPlaying)playDrill()},Math.round(60000/tempo));
   }else{drillPlaying=false;$('drillPlay').textContent='再练一次';$('drillDots').replaceChildren()}
  });
  if(!ok&&run===drillRun)stopDrill();
 }catch{if(run===drillRun){stopDrill();$('drillStatus').textContent='音色准备失败，请重试。'}}
}
$('drillPlay').onclick=()=>drillPlaying?stopDrill():playDrill();
$('drillTempo').onchange=()=>{const bpm=drillTempo();if(bpm&&drillPlaying)playDrill((ScorePlayer.position()?.beat||0)*60/bpm)};
$('drillClick').onchange=()=>{if(drillPlaying){ScorePlayer.setPlaybackSound({metronome:$('drillClick').selected,muteMelody:false});if(!$('drillClick').selected)$('drillDots').replaceChildren()}};
$('drillSave').onclick=async()=>{
 const name=$('drillName').value.trim(),bpm=drillTempo();if(!bpm)return;
 if(!name){$('drillName').focus();$('drillStatus').textContent='请输入练习名称。';return}
 stopDrill();const b=$('drillSave');b.disabled=true;
 try{
  const input=$('scoreInput');
  input.value=ScoreDrills.write(input.value,drillIndex,drillSelection,name,bpm,$('drillClick').selected);
  input.dispatchEvent(new Event('input',{bubbles:true}));
  const ok=await window.saveDrillArchive();
  fillDrillPresets();$('drillSaved').value=name;$('drillStatus').textContent=ok?'练习已随谱存入谱库。':$('copyStatus').textContent;
 }finally{b.disabled=false}
};

// ---------- PDF export: choose notation, key, bar numbers and erhu markings ----------
let printReflow=false;
function openPdfDialog(e){
 const custom=e?.data?e:null;
 const target=custom?.data||lastConverted;
 if(!target)return;
 const prevConverted=lastConverted;
 lastConverted=target;
 let options,parts,partList;
 try{
 options=document.createElement('div');options.className='print-score-options';
 options._custom=custom;
 options.innerHTML=`<div class="print-basics">
  <div class="pdf-field"><span>记谱法</span><md-outlined-segmented-button-set class="material-tabs" aria-label="记谱法">
   <md-outlined-segmented-button no-checkmark data-n="jp" label="简谱"></md-outlined-segmented-button>
   <md-outlined-segmented-button no-checkmark data-n="staff" label="五线谱"></md-outlined-segmented-button>
  </md-outlined-segmented-button-set></div>
  <div class="pdf-field"><label for="pdfKey">调性</label><app-option-select id="pdfKey"><select><option value="orig">原调</option><option value="fixed">音名谱（固定 1=C）</option><option value="trans">转调</option></select></app-option-select></div>
  <p class="subtle pdf-trans-note"></p>
 </div>
 <div class="print-flow">
  <label class="pdf-switch" title="忽略 @page，按纸面剩余空间换页">连续分页<md-switch id="pdfReflow"></md-switch></label>
  <label class="pdf-switch">合并空小节<md-switch id="pdfMergeRests"></md-switch></label>
 </div>
 <div class="print-marks">
  <label class="pdf-switch">小节号<md-switch id="pdfMeasures"></md-switch></label>
  <div class="measure-step"><label for="pdfInterval">小节间隔</label><div class="step-value">
   <md-icon-button type="button" aria-label="减少小节间隔">−</md-icon-button>
   <md-filled-text-field id="pdfInterval" aria-label="小节间隔" inputmode="numeric" maxlength="3"></md-filled-text-field>
   <md-icon-button type="button" aria-label="增加小节间隔">+</md-icon-button>
  </div></div>
  <label class="pdf-switch">节拍线<md-switch id="pdfBeats"></md-switch></label>
  <label class="pdf-switch">二胡定调<md-switch id="pdfErhuKey"></md-switch></label>
  <label class="pdf-switch">二胡指法与弓法<md-switch id="pdfErhu"></md-switch></label>
 </div>`;
 const field=id=>options.querySelector('#'+id);
 parts=scoreParts();partList=document.createElement('fieldset');
 if(parts.length>1){
  const legend=document.createElement('legend');legend.textContent='二胡声部';partList.append(legend);
  const selected=custom?parts.filter(p=>/二胡/.test(p.name)).map(p=>p.id):erhuPartIds();
  const checkedIds=selected.length?selected:parts.map(p=>p.id);
  for(const part of parts){
   const label=document.createElement('label'),cb=document.createElement('md-checkbox');
   cb.value=part.id;cb.checked=checkedIds.includes(part.id);
   label.append(cb,part.name||part.id);partList.append(label);
  }
  options.querySelector('.print-marks').append(partList);
 }
 options.dataset.n=custom?'jp':(isStaff(view)?'staff':'jp');
 field('pdfKey').value=custom?'orig':(view==='trans'?'trans':view==='flute'?'fixed':'orig');
 field('pdfMergeRests').selected=mergeRests;field('pdfReflow').selected=printReflow;field('pdfMeasures').selected=measureOn;field('pdfInterval').value=measureEvery;
 field('pdfErhuKey').selected=keySwitch.selected;field('pdfBeats').selected=beatGuideOn;field('pdfErhu').selected=$('erhuFinger').selected;
 const interval=field('pdfInterval'),steps=options.querySelectorAll('.step-value md-icon-button');
 steps.forEach((button,i)=>button.onclick=()=>{
  interval.value=Number(interval.value)+(i?1:-1);
  interval.dispatchEvent(new Event('change',{bubbles:true}));
 });
 function sync(){
  const staff=options.dataset.n==='staff',key=field('pdfKey').value;
  for(const button of options.querySelectorAll('[data-n]'))button.selected=options.dataset.n===button.dataset.n;
  field('pdfBeats').disabled=staff;field('pdfErhu').disabled=staff||key==='fixed';
  for(const id of ['pdfBeats','pdfErhu'])field(id).parentElement.hidden=field(id).disabled;
  interval.closest('.measure-step').hidden=!field('pdfMeasures').selected;
  interval.value=Math.min(100,Math.max(1,Math.round(Number(interval.value)||measureEvery)));
  steps[0].disabled=interval.value<=1;steps[1].disabled=interval.value>=100;
  partList.hidden=field('pdfErhu').disabled||!field('pdfErhu').selected;
  options.querySelector('.pdf-trans-note').textContent=key==='trans'?`1=${KEY_NAMES[Number($('transKey').value)]} · ${$('transMode').value==='move'?'整曲移调':'保持原音高'}`:'';
  printReflow=field('pdfReflow').selected;
 }
 for(const button of options.querySelectorAll('[data-n]'))button.onclick=()=>{
  if(options.dataset.n===button.dataset.n)return;
  options.dataset.n=button.dataset.n;options.dispatchEvent(new Event('change'));
 };
 sync();options.addEventListener('change',sync);
 const initParts=custom?undefined:(partSel==='all'?undefined:[...visiblePartIds(),'']);
 const highlights=parts.filter(p=>highlightedParts.has(highlightKey(p))).map(p=>p.id);
 options._colors={parts,repeats:repeatHighlight,highlights,highlight:!!highlights.length,only:highlightOnly};
 openScorePrintPreview(()=>exportPdf(options),options,initParts,appearance);
 }finally{lastConverted=prevConverted}
}
function exportPdf(d){
 const custom=d._custom,prevConverted=lastConverted;
 if(custom?.data)lastConverted=custom.data;
 const staff=d.dataset.n==='staff',key=d.querySelector('#pdfKey').value,name=sheetTitle(lastConverted.source,custom?.title||'');
 const showTuning=d.querySelector('#pdfErhuKey').selected;
 const printable=lines=>d.querySelector('#pdfReflow').selected?reflowLines(lines):lines;
 const parts=d.querySelector('fieldset')?[...d.querySelectorAll('fieldset md-checkbox')].filter(cb=>cb.checked).map(cb=>cb.value):undefined;
 const keepAll=transAllLines,keepMap=lastErhuMap;
 const keepMerge=mergeRests;mergeRests=d.querySelector('#pdfMergeRests').selected;
 const keepEvery=measureEvery;measureEvery=Number(d.querySelector('#pdfInterval').value);
 const keepBeats=beatGuideOn;beatGuideOn=!staff&&d.querySelector('#pdfBeats').selected;
 const keepMeasure=measureOn,keepErhu=$('erhuFinger').selected;measureOn=d.querySelector('#pdfMeasures').selected;$('erhuFinger').selected=!staff&&key!=='fixed'&&d.querySelector('#pdfErhu').selected;
 try{
  if(key==='trans'){
   const lines=buildTransposed(),k=lines.find(line=>line.name==='key')?.value||lastConverted.keyLabel;
   transAllLines=lines;
   const extra=staff?{partNames:scoreParts(),...scoreDisplayOptions(lines,'trans',true,showTuning)}:erhuOpts(lines,'trans',{},parts,showTuning);
   return {lines:printable(lines),heading:`${name||'转调谱'} 1=${k}${staff?' 五线谱':''}`,kind:staff?'staff':'jianpu',keyLabel:k,options:extra};
  }else if(staff){
   const lines=lastConverted.lines;
   return {lines:printable(lines),heading:`${name||'乐谱'} 五线谱`,kind:'staff',keyLabel:key==='fixed'?'C':lastConverted.keyLabel,options:{partNames:scoreParts(),...scoreDisplayOptions(lines,'staff',true,showTuning)}};
  }else if(key==='fixed'){
   const lines=lastConverted.lines;return {lines:printable(lines),heading:`${name||'乐谱'} 音名谱`,kind:'jianpu',options:{partNames:scoreParts(),...scoreDisplayOptions(lines,'flute',false,showTuning)}};
  }else{
   const lines=lastConverted.source.lines;return {lines:printable(lines),heading:`${name||'简谱'}`,kind:'jianpu',options:erhuOpts(lines,'source',{},parts,showTuning)};
  }
 }finally{lastConverted=prevConverted;mergeRests=keepMerge;measureEvery=keepEvery;beatGuideOn=keepBeats;transAllLines=keepAll;lastErhuMap=keepMap;measureOn=keepMeasure;$('erhuFinger').selected=keepErhu}
}
$('printScore').onclick=openPdfDialog;
window.openScorePdfExport=function(record){
 const text=ArchiveWorkspace.textFor(record.results).trim();
 const s=record.settings||{};
 const key=Number(s.key||0),spelling=s.spelling||'auto';
 const flat=spelling==='flat'||(spelling==='auto'&&[1,3,5,8,10].includes(key));
 const data=convertScore(text,key,Number(s.octave||4),Number(s.shift||0),flat,spelling);
 if(!data.hasMusic)throw new Error('这份存档的谱文还没有可排版的音符。');
 openPdfDialog({data,title:record.title});
};

// ---------- edit mode (full-screen, side by side) ----------
// Text on the left, each line beside the row it draws (@page separators line up too); the preview on the right
// follows the viewer's notation × key (a staff preview is not row-aligned). Tapping a note selects its text and
// highlights it; moving the caret highlights the note. Edits re-render the preview live; playback works as in the viewer.
let vEdit=false,editTimer=0,editFocus=null,editorBuildId=0;
let releaseOriginal=null;
function setEditorOriginal(show){
 const viewer=$('scoreViewer'),body=$('viewerBody');
 releaseOriginal?.();releaseOriginal=null;
 body.querySelector('.edit-original')?.remove();
 viewer.classList.toggle('with-original',show);
 $('editOriginalTab').setAttribute('aria-pressed',String(show));
 $('editTextTab').setAttribute('aria-pressed',String(!show));
 if(!show)return;
 clearTimeout(editTimer);flushEdit();
 const host=document.createElement('section');host.className='edit-original original-pages';host.setAttribute('aria-label','原谱');
 body.prepend(host);
 releaseOriginal=window.showScoreOriginal(host,window.scoreOriginal());
}
$('editTextTab').onclick=()=>setEditorOriginal(false);
$('editOriginalTab').onclick=()=>setEditorOriginal(true);
async function openEditor(){
 if(!lastConverted)return;const hasOriginal=!!window.scoreOriginal();$('editOriginalTab').disabled=!hasOriginal;$('editOriginalTab').title=hasOriginal?'查看原谱':'这份曲谱没有关联原谱';vEdit=true;syncReaderTools();syncFloatPlayer();
 await openViewer();
}
const editLines=()=>$('scoreInput').value.replace(/\r\n?/g,'\n').split('\n');
// Preserve a visible text row as an anchor, as well as caret/selection and both scroll axes.
function editorPosition(){
 const scroll=$('viewerBody').querySelector('.edit-scroll');if(!scroll)return null;
 const box=scroll.getBoundingClientRect(),active=document.activeElement;
 const capture=inp=>inp?{i:Number(inp.dataset.i),start:inp.selectionStart,end:inp.selectionEnd,direction:inp.selectionDirection,scrollLeft:inp.scrollLeft}:null;
 const focus=active?.classList?.contains('edit-line')&&scroll.contains(active)?capture(active):null,selected=focus||capture(scroll.querySelector('.edit-line.edit-selected'));
 const visible=inp=>{const r=inp.getBoundingClientRect();return r.bottom>box.top&&r.top<box.bottom};
 const anchor=focus&&visible(active)?active:[...scroll.querySelectorAll('.edit-line')].find(visible);
 return {top:scroll.scrollTop,left:scroll.scrollLeft,focus,selected,anchor:anchor?{i:Number(anchor.dataset.i),offset:anchor.getBoundingClientRect().top-box.top}:null};
}
function restoreEditorPosition(position,restoreFocus=true){
 const scroll=$('viewerBody').querySelector('.edit-scroll');if(!scroll)return;
 const focus=restoreFocus&&(editFocus||position?.focus);
 if(focus){const inp=scroll.querySelector(`.edit-line[data-i="${focus.i}"]`);if(inp){
  const start=Math.min(focus.start??focus.pos??0,inp.value.length),end=Math.min(focus.end??start,inp.value.length);
  inp.focus({preventScroll:true});inp.setSelectionRange(start,end,focus.direction||'none');inp.scrollLeft=focus.scrollLeft||0;markEditSelection(inp);
 }}else if(restoreFocus&&position?.selected){const p=position.selected,inp=scroll.querySelector(`.edit-line[data-i="${p.i}"]`);if(inp){inp.setSelectionRange(Math.min(p.start,inp.value.length),Math.min(p.end,inp.value.length));inp.scrollLeft=p.scrollLeft||0;markEditSelection(inp)}}
 if(restoreFocus)editFocus=null;
 if(!position)return;
 scroll.scrollTop=position.top;scroll.scrollLeft=position.left;
 const anchor=position.anchor&&scroll.querySelector(`.edit-line[data-i="${position.anchor.i}"]`);
 if(anchor)scroll.scrollTop+=anchor.getBoundingClientRect().top-scroll.getBoundingClientRect().top-position.anchor.offset;
}
function buildEditor(){
 if(!lastConverted)return; // text currently has an error: keep the last good preview and lines
 const position=editorPosition(),buildId=++editorBuildId,body=$('viewerBody');body.className='viewer-body edit-body';
 let scroll=body.querySelector('.edit-scroll');if(scroll)scroll.replaceChildren();else{scroll=document.createElement('div');scroll.className='edit-scroll';body.replaceChildren(scroll)}
 const grid=document.createElement('div');grid.className='edit-grid';
 const left=document.createElement('div');left.className='jp-score viewer-sheet edit-left';const right=document.createElement('div');right.className='edit-right';
 grid.append(left,right);scroll.append(grid);
 // The preview follows the viewer's notation × key. Converted lines drop @octave rows, so map them back to text lines.
 if(vView==='trans')refreshTransLines();
 const src=lastConverted.source.lines,v=vView,trans=v==='trans'&&transAllLines,lines=trans?transAllLines:v==='source'?src:lastConverted.lines;
 const positions=new Map(src.map((line,index)=>[line,index]));
 const srcIndex=src.map((l,i)=>i).filter(i=>!(src[i].kind==='meta'&&src[i].name==='octave'));
 const indices=trans||lines===src?positions:new Map(lines.map((line,i)=>[line,srcIndex[i]]));
 const indexOf=l=>indices.get(trans?l.sourceLine||l:l)??-1;
 const text=editLines();
 if(isStaff(v)){
  left.classList.remove('jp-score');left.classList.add('edit-staff');
  const drawing=Staff.render(left,lines,{keyLabel:staffKey(v,lines),partNames:scoreParts(),...scoreDisplayOptions(lines,v==='trans'?'trans':'staff'),...screenScoreOptions()});
  buildEditorFromText(text,true,position);const restoredTop=scroll.scrollTop;
  $('viewerEditStatus').textContent='';$('viewerEditStatus').classList.remove('error','jump');
  return drawing.then(()=>{if(buildId===editorBuildId&&scroll.isConnected&&scroll.scrollTop===restoredTop)restoreEditorPosition(position,false)}).catch(error=>{left.textContent='五线谱无法显示：'+error.message});
 }
 Jianpu.render(left,lines,{...erhuOpts(lines,v,{minFont:12,...screenScoreOptions()}),mergeRests:false,manualOverlay:true});
 if(lines!==src)for(const l of lines)if(l.kind==='music')for(const t of l.tokens){for(const n of t.t==='chord'?t.notes:[t])if(n.src)n.src._editCell=n._cell}
 // Blocks: each rendered row with the text lines it came from; lines that draw nothing join the block before them.
 const blocks=[];
 for(const el of left.children){
  if(!el._src||el.classList.contains('jp-overlay'))continue;
  const start=Math.min(...el._src.map(indexOf).filter(i=>i>=0));
  if(Number.isFinite(start))blocks.push({el,start,lines:[]});
 }
 if(!blocks.length){restoreEditorPosition(position);return}
 blocks.sort((a,b)=>a.start-b.start);
 for(let i=0,k=0;i<text.length;i++){
  while(k+1<blocks.length&&blocks[k+1].start<=i)k++;
  blocks[k].lines.push(i);
 }
 const inputs=[];
 for(const b of blocks){
  b.box=document.createElement('div');b.box.className='edit-block';right.append(b.box);
  for(const i of b.lines){const inp=document.createElement('input');inp.className='edit-line';inp.value=text[i];inp.dataset.i=i;inp.spellcheck=false;inp.autocomplete='off';inp.setAttribute('autocapitalize','off');
   if(/^\s*$/.test(text[i]))inp.classList.add('blank');else if(/^\s*@/.test(text[i]))inp.classList.add('meta');
   b.box.append(numbered(inp,i));inputs[i]=inp}
 }
 // Batch geometry reads separately from writes. Interleaving them forces WebKit
 // to lay out the whole score again for every line on both sides.
 const lineHeight=30,taller=blocks.filter(b=>b.el.offsetHeight<b.lines.length*lineHeight);
 for(const b of taller)b.el.style.minHeight=b.lines.length*lineHeight+'px';
 Jianpu.redraw(left);
 const bounds=blocks.map(({el})=>({top:el.offsetTop,height:el.offsetHeight}));
 const height=left.scrollHeight;
 blocks.forEach(({box},i)=>{box.style.top=bounds[i].top+'px';box.style.height=bounds[i].height+'px'});
 right.style.minHeight=height+'px';
 for(const inp of inputs.filter(Boolean)){
  bindEditInput(inp);
  inp.onkeydown=e=>editKey(e,inp);
  inp.onkeyup=inp.onclick=()=>caretFlash(inp);
 }
 restoreEditorPosition(position);
 $('viewerEditStatus').textContent='';$('viewerEditStatus').classList.remove('error','jump');
 // A rebuild (resize, view switch) while the text has an error keeps the error visible.
 if(!$('scoreError').hidden&&$('scoreError').textContent){$('viewerEditStatus').textContent=$('scoreError').textContent;$('viewerEditStatus').classList.add('error');markEditError()}
}
function savePendingViewerEdits(){if(vEdit){clearTimeout(editTimer);flushEdit(false)}}
$('scoreAgent').addEventListener('beforetoggle',event=>{if(event.newState==='open')savePendingViewerEdits()});
addEventListener('pagehide',savePendingViewerEdits);
document.addEventListener('visibilitychange',()=>{if(document.hidden)savePendingViewerEdits()});
function bindEditInput(inp){
 inp.oninput=e=>{clearTimeout(editTimer);if(e?.isComposing)return;editTimer=setTimeout(flushEdit,450)};
 inp.addEventListener('compositionstart',()=>clearTimeout(editTimer));inp.addEventListener('compositionend',()=>inp.oninput());
}
// Each text line sits in a row that shows its line number (as in the workbench text pane).
function numbered(inp,i){const row=document.createElement('div');row.className='edit-row';row.dataset.n=i+1;row.append(inp);return row}
function editText(){return [...$('viewerBody').querySelectorAll('.edit-line')].sort((a,b)=>a.dataset.i-b.dataset.i).map(i=>i.value).join('\n')}
// Writes the edited text back to the score input; on a format error the left side keeps the last good version.
function flushEdit(renderPreview=true){
 if(!vEdit)return;const inputs=$('viewerBody').querySelectorAll('.edit-line');if(!inputs.length)return;
 const text=editText();if(text===$('scoreInput').value)return;
 $('scoreInput').value=text;updateScore();
 if(!$('scoreError').hidden&&$('scoreError').textContent){$('viewerEditStatus').textContent=$('scoreError').textContent;$('viewerEditStatus').classList.add('error');editFocus=null;markEditError();return}
 if(ScorePlayer.isPlaying())ScorePlayer.stop();if(renderPreview)buildEditor();
}
// Enter splits a line, Backspace at the start joins it to the previous one, ↑ / ↓ move between lines.
function editKey(e,inp){
 const i=Number(inp.dataset.i),pos=inp.selectionStart;
 const move=d=>{const t=$('viewerBody').querySelector(`.edit-line[data-i="${i+d}"]`);if(t){e.preventDefault();t.focus();const p=Math.min(pos,t.value.length);t.setSelectionRange(p,p);caretFlash(t)}};
 if(e.key==='ArrowUp')return move(-1);if(e.key==='ArrowDown')return move(1);
 if(e.key==='Enter'){e.preventDefault();const lines=editText().split('\n');lines.splice(i,1,inp.value.slice(0,pos),inp.value.slice(inp.selectionEnd));editFocus={i:i+1,pos:0};commitLines(lines);return}
 if(e.key==='Backspace'&&pos===0&&inp.selectionEnd===0&&i>0){e.preventDefault();const lines=editText().split('\n'),prev=lines[i-1].length;lines.splice(i-1,2,lines[i-1]+lines[i]);editFocus={i:i-1,pos:prev};commitLines(lines)}
}
function commitLines(lines){
 clearTimeout(editTimer);const keep=editFocus;$('scoreInput').value=lines.join('\n');updateScore();
 if(!$('scoreError').hidden&&$('scoreError').textContent){$('viewerEditStatus').textContent=$('scoreError').textContent;$('viewerEditStatus').classList.add('error')}
 editFocus=keep;buildEditorFromText(lines);markEditError();
}
window.applyScoreEdit=(original,start,end,replacement)=>{
 if(!vEdit||!viewerOpen||releaseOriginal||editText()!==original||$('scoreInput').value!==original)throw new Error('谱文已变化，请重新选取。');
 const prefix=original.slice(0,start),lines=prefix.split('\n');
 const after=prefix+replacement+original.slice(end);
 if(ScorePlayer.isPlaying())ScorePlayer.stop();
 $('scoreAgent').close();
 const column=lines.at(-1).length;
 editFocus={i:lines.length-1,start:column,end:column+replacement.split('\n')[0].length};
 commitLines(after.split('\n'));
 $('viewerBody').querySelector('.edit-line.edit-selected')?.scrollIntoView({block:'nearest'});
};
// Format error: mark its text line red (as in the design); tapping the status jumps to it.
function markEditError(){
 const body=$('viewerBody');for(const e of body.querySelectorAll('.edit-line.has-error'))e.classList.remove('has-error');
 const msg=$('scoreError').hidden?'':$('scoreError').textContent,m=msg.match(/第\s*(\d+)\s*行/),inp=m&&body.querySelector(`.edit-line[data-i="${Number(m[1])-1}"]`);
 if(inp)inp.classList.add('has-error');$('viewerEditStatus').classList.toggle('jump',!!inp);
}
$('viewerEditStatus').addEventListener('click',()=>{const inp=$('viewerBody').querySelector('.edit-line.has-error');if(inp){if(releaseOriginal)setEditorOriginal(false);inp.focus();inp.scrollIntoView({block:'center'})}});
// When the text does not parse, still rebuild the right side so lines match what was typed.
function buildEditorFromText(lines,force=false,position=editorPosition()){
 if(!force&&($('scoreError').hidden||!$('scoreError').textContent)){buildEditor();return}
 const right=$('viewerBody').querySelector('.edit-right');if(!right)return;
 const box=document.createElement('div');box.className='edit-block plain';
 lines.forEach((t,i)=>{const inp=document.createElement('input');inp.className='edit-line';inp.value=t;inp.dataset.i=i;inp.spellcheck=false;bindEditInput(inp);inp.onkeydown=e=>editKey(e,inp);box.append(numbered(inp,i))});
 box.querySelectorAll('.edit-line').forEach(inp=>{inp.onkeyup=inp.onclick=()=>caretFlash(inp)});
 right.replaceChildren(box);right.style.height='auto';
 restoreEditorPosition(position);
}
// Source tokens of a text line, in column order (spaces dropped).
function lineTokens(i){
 const l=lastConverted?.source.lines[i];if(!l||l.kind!=='music')return [];
 return l.tokens.filter(t=>t.t!=='space'&&t.col!=null).sort((a,b)=>a.col-b.col);
}
// Tap on a note (left): keep its text and preview selected until selection changes.
function editSelect(token){
 const src=token.src||token,i=(src.line??0)-1,inp=$('viewerBody').querySelector(`.edit-line[data-i="${i}"]`);if(!inp)return;
 const toks=lineTokens(i),k=toks.indexOf(src),end=k>=0&&k+1<toks.length?toks[k+1].col:inp.value.length;
 let stop=end;while(stop>src.col&&/\s/.test(inp.value[stop-1]))stop--;
 inp.focus({preventScroll:true});inp.setSelectionRange(src.col,stop);inp.scrollIntoView({block:'nearest'});
 markEditSelection(inp);
}
// Selection stays highlighted until another row/note is selected, including after a rebuild.
function markEditSelection(inp,scroll=false){
 const body=$('viewerBody');for(const old of body.querySelectorAll('.edit-selected'))old.classList.remove('edit-selected');for(const old of body.querySelectorAll('.edit-selected-note'))old.classList.remove('edit-selected-note');
 inp.classList.add('edit-selected');
 const toks=lineTokens(Number(inp.dataset.i)).filter(t=>['note','rest','chord','percussion'].includes(t.t)),start=inp.selectionStart,end=inp.selectionEnd;
 let selected=toks.filter(t=>start<end&&t.col<end&&t.col+(t.len||1)+(t.erhuLen||0)>start);
 if(start===end){let hit=null;for(const t of toks)if(t.col<=start)hit=t;else break;selected=hit?[hit]:[]}
 const cells=selected.map(t=>[t._editCell,t._cell].find(c=>c?.isConnected&&body.contains(c))).filter(Boolean);
 for(const cell of cells)cell.classList.add('edit-selected-note');if(scroll)cells[0]?.scrollIntoView({block:'nearest'});
}
function caretFlash(inp){markEditSelection(inp,true)}
$('viewerBody').addEventListener('click',e=>{if(!vEdit||releaseOriginal)return;const t=tokenAt(e.target);if(t&&t.t!=='bar')editSelect(t)});

// ---------- full-screen viewer ----------
let viewerOpen=false,vView='flute',vPages=[],vIndex=0,vHighlight=[],savedScroll=0,viewerRenderId=0;
// Layout preference; "auto" shows two pages in landscape and one page in portrait. vLayout is the layout in use.
let vLayoutPref=(()=>{try{return localStorage.getItem('flute.viewerLayout.v2')||'auto'}catch{return 'auto'}})(),vLayout='page';
function applyLayout(){
 const landscape=innerWidth>innerHeight,select=$('viewerLayout');
 // A saved spread acts like Auto in portrait. Keep the preference for the next rotation.
 select.querySelector('option[value="two"]').hidden=!landscape;
 select.value=!landscape&&vLayoutPref==='two'?'auto':vLayoutPref;
 vLayout=select.value==='auto'?(landscape?'two':'page'):select.value;
 reading.sync(vLayout==='width'?'scroll':vLayout==='two'?'spread':'page',landscape);
 // Reserve the navigation row before measuring pages, even on the first spread.
 $('viewerFoot').hidden=vLayout==='width';
}
// Continuous layout ignores fixed pages; full-score separators still delimit systems.
let vReflow=(()=>{try{return localStorage.getItem('flute.viewerReflow')!=='0'}catch{return true}})(),followHold=false;
let followTimer;
function holdScoreFollow(){
 if(!ScorePlayer.isPlaying())return;
 followHold=true;clearTimeout(followTimer);
 followTimer=setTimeout(()=>{
  followHold=false;
  if(ScorePlayer.isPlaying()&&(viewerOpen||!$('scorePanel').hidden))ScorePlayer.refreshCursor();
 },3000);
}
for(const surface of [$('scorePanel'),$('viewerBody')]){
 for(const type of ['wheel','touchmove'])surface.addEventListener(type,holdScoreFollow,{passive:true});
 surface.addEventListener('pointerdown',e=>{
  const el=e.target,box=el.getBoundingClientRect();
  if(el.scrollHeight>el.clientHeight&&e.clientX>=box.left+el.clientWidth)holdScoreFollow();
 });
}
document.addEventListener('scroll',e=>{
 if(followHold&&(e.target===document||$('scorePanel').contains(e.target)||$('viewerBody').contains(e.target)))holdScoreFollow();
},{capture:true,passive:true});
const vLines=()=>vView==='trans'?transLines:vView==='source'?F(lastConverted.source.lines):F(lastConverted.lines);
function splitExplicit(lines){
 const pages=[[]];for(const l of lines){if(l.kind==='page'){const current=pages[pages.length-1];if(current.some(x=>x.kind==='music')){let last=current.length-1;while(last>=0&&current[last].kind!=='music')last--;pages.push(current.splice(last+1))}continue}pages[pages.length-1].push(l)}
 return pages.filter(p=>p.some(l=>l.kind==='music'));
}
function box(){
 const b=$('viewerBody'),css=getComputedStyle(b),n=v=>parseFloat(v)||0;
 const w=Math.max(1,b.clientWidth-n(css.paddingLeft)-n(css.paddingRight)),h=Math.max(1,b.clientHeight-n(css.paddingTop)-n(css.paddingBottom));
 return vLayout==='two'?{w:Math.max(1,(w-n(css.columnGap||css.gap))/2),h}:{w,h};
}
function reflowLines(lines){
 lines=window.Jianpu.continuousLines(lines);
 const full=new Set(lines.filter(l=>l.kind==='music'&&l.part).map(l=>l.part)).size>1;
 return full?lines:lines.filter(l=>l.kind!=='blank');
}
function paginateStaffLines(lines,per){
 const pages=[];let cur=[],count=0,pending=[];
 for(const block of Jianpu.groupSystems(lines)){
  const music=block.lines.filter(l=>l.kind==='music').length;
  if(!music){pending.push(...block.lines);continue}
  if(count&&count+music>per){pages.push(cur);cur=[];count=0}
  cur.push(...pending,...block.lines);pending=[];count+=music;
 }
 cur.push(...pending);
 if(count||!pages.length)pages.push(cur);else if(cur.length)pages[pages.length-1].push(...cur);
 return pages;
}
// Packs rendered rows at their final width-constrained font, keeping each full-score system intact.
let vFont=null;
function numberedProbe(lines,w,font){
 const probe=document.createElement('div');probe.className='jp-score viewer-sheet jp-probe';probe.style.fontSize=font+'px';probe.style.width=w+'px';document.body.append(probe);
 Jianpu.render(probe,lines,erhuOpts(lines,vView,{fit:false,...screenScoreOptions()}));return probe;
}
function widthFont(lines,w){
 const probe=numberedProbe(lines,w,22);probe.style.width='max-content';
 for(const r of probe.querySelectorAll(':scope>.jp-line')){r.style.minWidth='0';r.classList.remove('jp-justify')}
 const natural=Math.max(1,probe.getBoundingClientRect().width-12);probe.remove();
 return Math.max(10,Math.min(48,22*(w-12)/natural*.98));
}
function reflowProbe(lines,w,h){
 const probe=document.createElement('div');probe.className='jp-score viewer-sheet jp-probe jp-flow-preview';probe.style.width=w+'px';document.body.append(probe);
 if(!probe.clientWidth){probe.remove();return null}
 const options=erhuOpts(lines,vView,{fit:false,reflowPreview:true,manualOverlay:true,...screenScoreOptions()});
 const first=lines.findIndex(line=>line.kind==='music'),opening=lines[first];
 if((vView==='source'||vView==='trans')&&opening?.keyLabel&&!lines.slice(0,first).some(line=>line.name==='key')){
  options.implicitKey={before:opening,line:{kind:'meta',name:'key',value:opening.keyLabel,pc:opening.keyPc}};
 }
 Jianpu.render(probe,lines,options);
 // A short portrait score can use larger notes. Rewrap at the new size and
 // reject it if a measure break would push the last system onto another page.
 const used=probe.offsetHeight;
 if(vLayout==='page'&&h>w&&used>0&&used<h*.75&&!probe._flowFont){
  const base=parseFloat(getComputedStyle(probe).fontSize);
  const size=Math.floor(base*Math.min(1.5,Math.sqrt(h*.9/used)));
  if(size>base){
   Jianpu.render(probe,lines,{...options,reflowFont:size+'px'});
   if(probe.offsetHeight>h-4||probe.scrollWidth>probe.clientWidth+1)Jianpu.render(probe,lines,options);
  }
 }
 return probe;
}
function packReflowPages(probe,h,out){
 const isMusic=el=>el.matches?.('.jp-line,.jp-system');
 const makePage=rows=>{
  const tokens=new Set();
  for(const row of rows)for(const cell of row.querySelectorAll('.jp-n')){
   if(cell._token)tokens.add(cell._token);
   for(const member of cell._members||[])tokens.add(member);
  }
  return {
   reflowSheet:true,rows,tokens,
   className:probe.className.replace(/\bjp-probe\b/g,'').trim(),
   edition:probe.dataset?.edition||'',
   systemGap:probe.style.getPropertyValue?.('--system-gap')||'',
   fontSize:probe.style.fontSize||'',
   arcs:probe._arcs||[],tuplets:probe._tuplets||[],measureLabels:probe._measureLabels||[]
  };
 };
 let cur=[],used=0,pending=[],pendingHeight=0;
 for(const row of [...probe.children]){
  const css=getComputedStyle(row),rh=row.getBoundingClientRect().height+(parseFloat(css.marginTop)||0)+(parseFloat(css.marginBottom)||0);
  if(!isMusic(row)){pending.push(row);pendingHeight+=rh;continue}
  if(cur.some(isMusic)&&used+pendingHeight+rh>h-4){out.push(makePage(cur));cur=[];used=0}
  cur.push(...pending,row);used+=pendingHeight+rh;pending=[];pendingHeight=0;
 }
 cur.push(...pending);if(cur.length)out.push(makePage(cur));
}
function paginate(){
 const {w,h}=box(),out=[];
 const source=vReflow?[reflowLines(vLines())]:splitExplicit(vLines());
 vFont=null;if(vLayout==='width')return source;
 if(vReflow&&!isStaff(vView)){
  const probe=reflowProbe(source[0],w,h);
  if(probe){packReflowPages(probe,h,out);probe.remove();return out.length?out:[vLines()]}
 }
 if(!isStaff(vView))vFont=Math.min(...source.map(lines=>widthFont(lines,w)));
 for(const part of source){
  if(isStaff(vView)){const per=Math.max(2,Math.floor(h/Math.max(70,w*0.13)));out.push(...paginateStaffLines(part,per));continue}
  // Re-render at the final size: measure alignment, borders and minimum-width underlines are not purely scalable.
  const probe=numberedProbe(part,w,vFont);
  let cur=[],used=0,pending=[],pendingHeight=0;
  for(const row of [...probe.children].filter(c=>c._src)){
   const css=getComputedStyle(row),rh=row.getBoundingClientRect().height+(parseFloat(css.marginTop)||0)+(parseFloat(css.marginBottom)||0);
   if(!row._src.some(l=>l.kind==='music')){pending.push(...row._src);pendingHeight+=rh;continue}
   if(cur.some(l=>l.kind==='music')&&used+pendingHeight+rh>h-4){out.push(cur);cur=[];used=0}
   cur.push(...pending,...row._src);used+=pendingHeight+rh;pending=[];pendingHeight=0;
  }
  cur.push(...pending);if(cur.length)out.push(cur);probe.remove();
 }
 return out.length?out:[vLines()];
}
// Font is fixed before packing, so fitting a dense row never leaves already-paginated pages half empty.
function computeFont(){if(isStaff(vView)||vLayout==='width')vFont=null}
function drawRows(host,lines,endsPiece){
  const sheet=document.createElement('div');sheet.className=lines.className;
  if(lines.edition)sheet.dataset.edition=lines.edition;
  if(lines.systemGap)sheet.style.setProperty('--system-gap',lines.systemGap);
  if(lines.fontSize)sheet.style.fontSize=lines.fontSize;
  sheet.append(...lines.rows);host.append(sheet);
  sheet._arcs=lines.arcs.filter(([a,b])=>sheet.contains(a)||sheet.contains(b));
  sheet._tuplets=lines.tuplets.filter(([a])=>sheet.contains(a));
  sheet._measureLabels=lines.measureLabels.filter(l=>sheet.contains(l.row));
  sheet._endsPiece=endsPiece;Jianpu.redraw(sheet);return;
}
async function drawPage(host,lines,endsPiece=true){
 const {w,h}=box();host.replaceChildren();host.style.width=w+'px';host.style.height=h+'px';
 if(isStaff(vView)){
  await Staff.render(host,lines,{keyLabel:staffKey(vView,lines),partNames:scoreParts(),...scoreDisplayOptions(lines,vView),...screenScoreOptions(),width:w,fitPage:true});
  return;
 }
 if(lines?.reflowSheet)return drawRows(host,lines,endsPiece);
 const sheet=document.createElement('div');sheet.className='jp-score viewer-sheet';host.append(sheet);sheet.style.fontSize='22px';
 const options=erhuOpts(lines,vView,{fit:false,...screenScoreOptions()});
 const first=lines.findIndex(line=>line.kind==='music'),opening=lines[first];
 if((vView==='source'||vView==='trans')&&opening?.keyLabel&&!lines.slice(0,first).some(line=>line.name==='key')){
  options.implicitKey={before:opening,line:{kind:'meta',name:'key',value:opening.keyLabel,pc:opening.keyPc}};
 }
 Jianpu.render(sheet,lines,options);
 sheet.style.width='max-content';for(const r of sheet.querySelectorAll(':scope>.jp-line'))r.style.minWidth='0';
 const cw=sheet.getBoundingClientRect().width||1,ch=sheet.scrollHeight||1,k=Math.min((w-12)/cw,h/ch)*0.98;
 sheet.style.width='';for(const r of sheet.querySelectorAll(':scope>.jp-line'))r.style.minWidth='';
 sheet.style.fontSize=(vFont??Math.max(10,Math.min(48,22*k)))+'px';sheet._endsPiece=endsPiece;Jianpu.justify(sheet,endsPiece);Jianpu.redraw(sheet);
}
async function showPage(i,dir=0){
 const renderId=++viewerRenderId;
 const step=vLayout==='two'?2:1;vIndex=Math.max(0,Math.min(i,Math.max(0,vPages.length-1)));if(vLayout==='two')vIndex-=vIndex%2;
 const startIndex=vIndex,pages=vPages;
 const body=$('viewerBody');body.replaceChildren();body.className='viewer-body layout-'+vLayout;
 if(vLayout==='width'){
  const sheet=document.createElement('div');body.append(sheet);
  const lines=vLines();
  if(isStaff(vView))await Staff.render(sheet,lines,{keyLabel:staffKey(vView,lines),partNames:scoreParts(),...scoreDisplayOptions(lines,vView),...screenScoreOptions(),width:body.clientWidth-24,reflowPreview:vReflow});
  else{sheet.className='jp-score viewer-sheet';if(!vReflow)sheet.style.fontSize='30px';Jianpu.render(sheet,lines,erhuOpts(lines,vView,{...screenScoreOptions(),reflowPreview:vReflow}))}
  if(renderId!==viewerRenderId)return;
  $('viewerPage').textContent='';$('viewerPrev').disabled=$('viewerNext').disabled=true;return;
 }
 for(let k=0;k<step&&startIndex+k<pages.length;k++){if(renderId!==viewerRenderId)return;const page=document.createElement('div');page.className='viewer-page';page.setAttribute('aria-label',`第 ${startIndex+k+1} 页`);body.append(page);await drawPage(page,pages[startIndex+k],startIndex+k===pages.length-1);if(renderId!==viewerRenderId)return}
 const last=Math.min(vPages.length,vIndex+step);$('viewerPage').textContent=`${vIndex+1}${last>vIndex+1?'–'+last:''} / ${vPages.length}`;
 $('viewerPrev').disabled=vIndex===0;$('viewerNext').disabled=last>=vPages.length;
 if(dir)window.AppControls?.animate(body,[{translate:`${dir*28}px 0`,opacity:.35},{translate:'0 0',opacity:1}],210);
}
// Read the first visible note, including staff notes and merged rests, before a layout change.
const readerPositions=new WeakMap();
function readerAnchor(body){
 // A new line width can put earlier notes on the same row, or clamp the last
 // scroll position. Reuse the exact note until the reader moves again.
 const saved=readerPositions.get(body);
 readerPositions.delete(body);
 if(saved&&body.contains(saved.el)&&Math.abs(body.scrollTop-saved.top)<2)return saved.token;
 const top=body.getBoundingClientRect().top;
 for(const cell of body.querySelectorAll('.jp-n,.abcjs-note,.abcjs-rest,.abcjs-note path,.abcjs-rest path')){
  if(cell._token&&cell.getBoundingClientRect().bottom>top+2)return cell._token;
 }
}
function restoreAnchor(body,token,scroll=true){
 const el=[token?._cell,...(token?._staffEls||[])].find(e=>e&&body.contains(e));
 if(!el)return;
 const row=el.closest('.jp-system')||el.closest('.jp-line')||el;
 if(scroll)body.scrollTop+=row.getBoundingClientRect().top-body.getBoundingClientRect().top-(row===el?50:12);
 readerPositions.set(body,{el,token,top:body.scrollTop});
}
function readerMode(initial,change){
 const el=document.createElement('md-outlined-segmented-button-set');
 el.className='material-tabs reader-mode';el.setAttribute('aria-label','阅读方式');
 const defs=[['scroll','滚动'],['page','翻页'],['spread','双页']];
 let current=initial;
 for(const [id,label] of defs){
  const b=document.createElement('md-outlined-segmented-button');
  b.noCheckmark=true;b.setAttribute('label',label);b.dataset.mode=id;
  b.onclick=()=>{if(id!==current){sync(id);change(id)}};
  el.append(b);
 }
 function sync(value,allowSpread=true){
  current=value;
  const spreadBtn=el.querySelector('[data-mode=spread]');
  if(spreadBtn)spreadBtn.hidden=!allowSpread;
  const active=value==='spread'&&!allowSpread?'page':value;
  for(const b of el.children){
   b.selected=b.dataset.mode===active;
   b.setAttribute('aria-pressed',String(b.selected));
  }
 }
 sync(current);
 return {el,sync};
}

function bindSwipe(body,turn,signal){
 let start;
 body.addEventListener('touchstart',e=>{
  start=e.touches.length===1?e.touches[0]:null;
 },{passive:true,signal});
 body.addEventListener('touchcancel',()=>{start=null},{signal});
 body.addEventListener('touchend',e=>{
  if(!start)return;
  const t=e.changedTouches[0],dx=t.clientX-start.clientX,dy=t.clientY-start.clientY;
  start=null;
  if(Math.abs(dx)>60&&Math.abs(dx)>Math.abs(dy)*1.5)turn(dx<0?1:-1);
 },{signal});
}
// Keyboard-mode pedals and the settings tester share the exact same mapping.
const pedalSwitch=$('prefPageTurner'),reverseSwitch=$('reversePageTurner'),tester=$('testPageTurner');
let pedalOn=true,reversed=false,testing=false;
try{
 pedalOn=localStorage.getItem('flute.pageTurner')!=='0';
 reversed=localStorage.getItem('flute.pageTurner.reverse')==='1';
}catch{}
function testPedal(on){
 testing=on;
 tester.textContent=on?'结束测试':'开始测试';
 tester.setAttribute('aria-pressed',String(on));
 $('pedalResult').textContent=on?'等待踩下踏板…':'测试踏板';
 $('pedalHint').textContent=on?'按 Esc 或点「结束测试」退出。':'点「开始测试」后踩踏板，查看按键和翻页方向。';
}
function syncPedal(){
 pedalSwitch.selected=pedalOn;reverseSwitch.selected=reversed;
 $('pageTurnerKeys').hidden=!pedalOn;
 testPedal(false);
}
syncPedal();
pedalSwitch.onchange=reverseSwitch.onchange=()=>{
 pedalOn=pedalSwitch.selected;reversed=reverseSwitch.selected;
 syncPedal();
 try{
  localStorage.setItem('flute.pageTurner',pedalOn?'1':'0');
  localStorage.setItem('flute.pageTurner.reverse',reversed?'1':'0');
 }catch{}
};
tester.onclick=()=>{tester.focus();testPedal(!testing)};
tester.addEventListener('focusout',e=>{if(testing&&!tester.contains(e.relatedTarget))testPedal(false)});
function pedalStep(e){
 let step=0;
 if(e.shiftKey){
  if(pedalOn&&e.key===' ')step=-1;
 }else if(e.key==='PageUp'||e.key==='ArrowUp')step=-1;
 else if(e.key==='PageDown'||e.key==='ArrowDown')step=1;
 else if(pedalOn){
  if(['ArrowLeft','Backspace','MediaTrackPrevious'].includes(e.key))step=-1;
  if(['ArrowRight',' ','Enter','MediaTrackNext'].includes(e.key))step=1;
 }
 return pedalOn&&reversed?-step:step;
}
tester.addEventListener('keydown',e=>{
 if(!testing||e.isComposing||e.altKey||e.metaKey||e.ctrlKey||e.key==='Tab')return;
 e.preventDefault();e.stopPropagation();
 if(e.key==='Escape')return testPedal(false);
 if(e.repeat)return;
 const step=pedalStep(e),name=e.key===' '?'空格':e.key;
 $('pedalResult').textContent=(e.shiftKey?'Shift + ':'')+name+' · '+(step<0?'上一页':step>0?'下一页':'未绑定');
},true);
function bindPageKeys(active,turn,signal){
 document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.isComposing||e.altKey||e.metaKey||e.ctrlKey||!active())return;
  if(e.target.closest?.('input,textarea,select,[contenteditable=true],md-filled-text-field,md-outlined-text-field,md-slider,app-option-select,md-outlined-select,md-menu[open]'))return;
  const step=pedalStep(e);
  if(!step)return;
  e.preventDefault();e.stopPropagation();
  if(!e.repeat)turn(step);
 },{capture:true,signal});
}
window.ScoreReader={readerMode,bindSwipe,bindPageKeys,readerAnchor,restoreAnchor,packReflowPages,drawRows,paginateStaffLines};
async function rebuild(keep=0,follow=false,anchor){
 if(!viewerOpen)return;
 const ticket=++viewerBuildTicket,current=()=>viewerOpen&&ticket===viewerBuildTicket;
 try{
  if(isStaff(vView)||largeScore()){viewerProgress(true);await afterScorePaint()}
  if(!current())return;
  if(vEdit)await buildEditor();
  else{
   vPages=paginate();computeFont();
   const token=anchor||(follow&&ScorePlayer.currentToken()),page=token?pageOf(token):-1;
   await showPage(page>=0?page:keep);
   if(current()&&anchor)restoreAnchor($('viewerBody'),anchor,vLayout==='width');
  }
  if(current()&&follow)ScorePlayer.refreshCursor();
 }finally{if(current())viewerProgress(false)}
}
let viewerBuildTicket=0;
function viewerProgress(on){$('viewerRenderProgress').hidden=$('displayRenderProgress').hidden=!on}
// The erhu toggle in the viewer mirrors the card's switch and only shows for the numbered original / transposed views.
function syncViewerErhu(){$('viewerBeatWrap').hidden=isStaff(vView);fillErhuParts();$('viewerErhuParts').hidden||=!(vView==='source'||vView==='trans');$('viewerErhuWrap').hidden=!(vView==='source'||vView==='trans');$('viewerErhu').selected=$('erhuFinger').selected}
function setViewerView(v){
 if(vEdit){clearTimeout(editTimer);flushEdit(false)}
 const keyChanged=(v==='trans')!==(vView==='trans');
 if(keyChanged){idleSeek=null;if(ScorePlayer.isPlaying())ScorePlayer.stop()}
 vView=v;if(v==='trans')refreshTransLines();
 for(const [k,id] of Object.entries(VIEWER_BUTTONS))$(id).setAttribute('aria-pressed',String(k===v));
 syncViewerErhu();rebuild(keyChanged?0:vIndex,true);
}
let viewerCloseHook=null;
async function openViewer(opts){
 if(!lastConverted?.hasMusic)return;
 viewerCloseHook=opts?.onClose||null;
 savedScroll=scrollY;viewerOpen=true;$('scoreViewer').hidden=false;document.body.classList.add('viewer-open');
 $('viewerPiece').textContent=sheetTitle(lastConverted.source,'')||'未命名乐谱';
 applyLayout();vView=view;if(vView==='trans')refreshTransLines();syncViewerErhu();for(const [k,id] of Object.entries(VIEWER_BUTTONS))$(id).setAttribute('aria-pressed',String(k===vView));
 await new Promise(r=>requestAnimationFrame(r));await rebuild(0,true);
}
function closeViewer(){
 clearTimeout(resizeTimer);window.AppControls.closeMenu();
 if($('scoreAgent').open)$('scoreAgent').close();
 viewerRenderId++;viewerBuildTicket++;viewerProgress(false);
 if(perform)setPerform(false);
 if(vEdit){setEditorOriginal(false);clearTimeout(editTimer);flushEdit(false);vEdit=false;editorBuildId++;syncReaderTools()}
 window.ErhuDeveloper?.endReview();viewerOpen=false;$('scoreViewer').hidden=true;document.body.classList.remove('viewer-open');$('viewerBody').replaceChildren();clearViewerHighlight();
 const onClose=viewerCloseHook;viewerCloseHook=null;
 if(onClose){
  if(ScorePlayer.isPlaying())ScorePlayer.stop();
  onClose();
 }
 syncFloatPlayer();
 // The viewer re-rendered tokens into its own cells; draw the card again so highlights land there.
 renderMain();scrollTo(0,savedScroll);ScorePlayer.refreshCursor();
 if(!$('scorePanel').hidden)window.AppControls?.animate($('scorePanel'),[{opacity:.4},{opacity:1}],190);
}
function clearViewerHighlight(){for(const el of vHighlight)el.classList.remove('jp-playing');vHighlight=[]}
function pageOf(token){
 const want=vView==='source'?token.src||token:token;
 return vPages.findIndex(p=>p.tokens?p.tokens.has(want):p.some(l=>l.kind==='music'&&l.tokens.some(t=>t===want||t.members?.includes(want))));
}
let turning=false;
async function followInViewer(token){
 if(vEdit){const el=[token._cell,token.src?._editCell,token.src?._cell].find(c=>c?.isConnected&&$('viewerBody').contains(c));clearViewerHighlight();if(el?.isConnected){el.classList.add('jp-playing');vHighlight.push(el);if(!followHold)el.scrollIntoView({block:'nearest'})}return}
 if(vLayout==='width'){if(followHold)return;const el=(vView==='source'?token.src?._cell:isStaff(vView)?token._staffEls?.[0]:token._cell);el?.scrollIntoView?.({block:'center',behavior:'smooth'});return}
 const p=pageOf(token);if(p<0||turning)return;
 const step=vLayout==='two'?2:1,onScreen=p>=vIndex&&p<vIndex+step;
 if(followHold&&!onScreen){clearViewerHighlight();return}
 if(!onScreen){turning=true;await showPage(p,p>vIndex?1:-1);turning=false}
 clearViewerHighlight();
 const els=isStaff(vView)?token._staffEls||[]:[vView==='source'?token.src?._cell:token._cell].filter(Boolean);
 for(const el of els)if(el.isConnected){el.classList.add('jp-playing');vHighlight.push(el)}
}
// Performance mode keeps compact playback controls and hides system bars (Android); tap the left or right half
// of the page to turn back or forward.
let perform=false;
function setPerform(on){
 perform=on;syncFloatPlayer();$('startHere').hidden=true;$('scoreViewer').classList.toggle('perform',on);$('performExit').hidden=!on;
 Platform.setImmersive(on).catch(()=>{})
 $(on?'performExit':'viewerPerform').focus({preventScroll:true});
 window.AppControls?.animate($('viewerBody'),[{opacity:.72,scale:on?.975:1.015},{opacity:1,scale:1}],240);
 setTimeout(()=>rebuild(vIndex),320);
}
$('viewerPerform').onclick=()=>setPerform(true);$('performExit').onclick=e=>{e.stopPropagation();setPerform(false)};
$('viewerBody').addEventListener('click',e=>{
 if(!perform||vLayout==='width')return;
 (e.clientX<innerWidth/2?$('viewerPrev'):$('viewerNext')).click();
});
window.openDeveloperScore=async data=>{
 const text=ArchiveWorkspace.textFor(data.record.results);
 if($('scoreInput').value.trim()&&$('scoreInput').value.trim()!==text.trim()&&!await AppDialogs.confirm({title:'打开改善资料',message:'将加载这份资料到转谱。当前尚未保存的修改请先存档。',accept:'打开'}))return false;
 window.detachScoreArchive?.();window.ErhuDeveloper.begin(data.record);$('scoreInput').value=text;
 for(const [id,key] of [['songKey','key'],['tonicOctave','octave'],['shift','shift']])$(id).value=data.record.settings[key];
 $('erhuFinger').selected=true;$('erhuTuning').value='auto';partSel='all';selectedParts=[];updateScore();
 const ids=[...new Set(data.changes.map(c=>c[3]))];try{localStorage.setItem('flute.erhuParts',JSON.stringify({signature:JSON.stringify(scoreParts()),ids}))}catch{}
 const tuning=[...new Set(data.changes.map(c=>c[10]))];if(tuning.length===1&&[...$('erhuTuning').options].some(o=>o.value===tuning[0]))$('erhuTuning').value=tuning[0];
 showTab('score');renderMain();setView('source');await openViewer();return true;
};
window.refreshDeveloperScore=()=>{renderMain();if(viewerOpen)rebuild(vIndex)};
window.openScoreViewer=async(opts)=>{setView('source');await openViewer(opts)};
$('fullView').onclick=openViewer;$('editView').onclick=openEditor;$('viewerClose').onclick=closeViewer;
$('viewerTrans').onclick=()=>setViewerView('trans');$('viewerFlute').onclick=()=>setViewerView('flute');$('viewerSource').onclick=()=>setViewerView('source');$('viewerStaff').onclick=()=>setViewerView('staff');
const reading=readerMode('page',mode=>{
 $('viewerLayout').value=mode==='scroll'?'width':mode==='spread'?'two':'page';
 $('viewerLayout').dispatchEvent(new Event('change'));
});
$('viewerPiece').after(reading.el);
function syncReaderTools(){
 window.AppControls.closeMenu();
 $('scoreViewer').classList.toggle('editing',vEdit);
}
syncReaderTools();
$('viewerLayout').onchange=()=>{
 const anchor=readerAnchor($('viewerBody'));
 vLayoutPref=$('viewerLayout').value;
 try{
  localStorage.setItem('flute.viewerLayout.v2',vLayoutPref);
 }catch{}
 applyLayout();rebuild(vIndex,false,anchor);
};
$('viewerPrev').onclick=()=>{holdScoreFollow();showPage(vIndex-(vLayout==='two'?2:1),-1)};$('viewerNext').onclick=()=>{holdScoreFollow();showPage(vIndex+(vLayout==='two'?2:1),1)};
$('viewerReflow').selected=vReflow;$('viewerReflow').onchange=()=>{vReflow=$('viewerReflow').selected;try{localStorage.setItem('flute.viewerReflow',vReflow?'1':'0')}catch{}rebuild(0)};
function turnReader(dir){
 if(vLayout==='width'){
  holdScoreFollow();const body=$('viewerBody');body.scrollBy({top:dir*body.clientHeight*.9});
 }else (dir>0?$('viewerNext'):$('viewerPrev')).click();
}
bindPageKeys(()=>viewerOpen&&!vEdit&&!document.querySelector('dialog[open],md-dialog[open]'),turnReader);
document.addEventListener('keydown',e=>{
 if(!viewerOpen||e.defaultPrevented||document.querySelector('dialog[open],md-dialog[open]'))return;
 const display=$('viewerDispBtn');
 if(e.key==='Escape'){
  if(display?.getAttribute('aria-expanded')==='true'){display.click();display.focus();}
  else if(perform)setPerform(false);
  else closeViewer();
  return;
 }
 if(e.target.closest?.('input,textarea,select,button,summary,app-option-select,md-filled-text-field,md-slider,md-outlined-select,md-outlined-segmented-button,md-icon-button,md-filled-icon-button,[contenteditable=true]'))return;
 if(vEdit&&e.key!==' ')return;
 if(e.key==='ArrowRight')$('viewerNext').click();
 if(e.key==='ArrowLeft')$('viewerPrev').click();
 if(e.key===' '){e.preventDefault();toggle()}
});
bindSwipe($('viewerBody'),dir=>{
 if(vLayout!=='width'&&!vEdit)(dir>0?$('viewerNext'):$('viewerPrev')).click();
});
// In edit mode only a width change re-lays out (the on-screen keyboard changes the height while typing).
let resizeTimer=0,lastW=innerWidth;
addEventListener('resize',()=>{
 if(!viewerOpen||vEdit&&innerWidth===lastW)return;
 lastW=innerWidth;clearTimeout(resizeTimer);
 resizeTimer=setTimeout(()=>{
  if(!viewerOpen)return;
  const follow=!followHold&&ScorePlayer.isPlaying();
  const anchor=vEdit||follow?undefined:readerAnchor($('viewerBody'));
  applyLayout();rebuild(vIndex,follow,anchor);
 },250);
});
// Android back button closes the viewer first.
window.handleAppBack=()=>{const modal=[...document.querySelectorAll('dialog[open],md-dialog[open]')].at(-1);if(modal){
 if(modal.localName!=='dialog'||modal.dispatchEvent(new Event('cancel',{cancelable:true})))modal.close();
 return true;
}if($('erhuPartDialog').open){$('erhuPartDialog').close();return true}if(dialog.open){dialog.close();return true}if(viewerOpen&&perform){setPerform(false);return true}if(viewerOpen){closeViewer();return true}if(!$('startHere').hidden){$('startHere').hidden=true;return true}return false};

setView(view);syncTempoLabel();if(lastConverted)window.onScoreConverted();
})();
// Modified by AI on 2027-01-01 11:50:13
