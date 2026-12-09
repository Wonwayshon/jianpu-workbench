'use strict';
(() => {
const tool=document.getElementById('metronomeTool');
if(!tool)return;
const inWindow=document.body.classList.contains('metro-overlay');
const meters=['1/4','2/4','3/4','4/4','5/4','2/2','3/8','6/8','9/8','12/8'];
const patterns=ScorePlayer.PATTERNS,defaults={tempo:80,time:'4/4',pattern:'quarter',accent:true};
const store='flute.metronome.v1';
let local={};
if(!inWindow)try{local=JSON.parse(localStorage.getItem(store))||{}}catch{}
const normalize=value=>({
 tempo:Math.max(30,Math.min(240,Math.round(Number(value?.tempo)||defaults.tempo))),
 time:meters.includes(value?.time)?value.time:defaults.time,
 pattern:patterns.some(p=>p.id===value?.pattern)?value.pattern:defaults.pattern,
 accent:value?.accent!==false,
 sound:ScorePlayer.metronomeSoundId(value?.sound)
});
let settings=normalize({...local,...window.metronomeWindow?.settings}),clock=null,wantPlay=false,rev=0,paint=0,lastBeat=-2,lastTap=0;
const tempoInput="<md-filled-text-field aria-label=\"速度数值\" type=\"number\" min=\"30\" max=\"240\" step=\"1\" inputmode=\"numeric\" data-field=\"tempo\"></md-filled-text-field>";
const accentSwitch='<label class="metro-accent ui-switch"><md-switch data-accent></md-switch>首拍重音</label>';
const playButton='<md-filled-button type="button" data-play>开始</md-filled-button>';
const lightsMarkup='<div class="metro-lights beat-dots" aria-hidden="true"></div>';
const tapButton='<md-outlined-button type="button" class="tap-btn" data-tap aria-label="点拍设定速度">点拍</md-outlined-button>';
function optionField(field,label){
 const control=`<app-option-select aria-label="${label}" data-field="${field}" ${inWindow?`label="${label}"`:''}><select></select></app-option-select>`;
 return inWindow?control:`<label>${label}${control}</label>`;
}
const soundField=`<div class="metro-sound" data-controls="compact">${optionField('sound','节拍音色')}</div>`;
const layout=inWindow?`
 <div class="metro-controls" data-controls="compact">
  <label class="metro-tempo">${tempoInput}<span aria-hidden="true">BPM</span></label>${playButton}
 </div>
 ${lightsMarkup}
 <div class="metro-options" data-controls="compact" id="metronomeOptions" hidden>
  <div class="metro-signature" data-controls="compact">${optionField('time','拍号')}${optionField('pattern','分拍')}</div>
  ${soundField}${accentSwitch}${tapButton}
 </div>`:`
 <div class="metro-playback">
  <div class="tempo-row">
   <div class="tempo-big"><span data-tempo-name></span>${tempoInput}<small>拍 / 分钟（♩）</small></div>
   <div class="metro-main-actions" data-controls="standard">${tapButton}</div>
  </div>
<md-slider min="30" max="240" step="1" aria-label="速度" data-tempo-range></md-slider>
<div class="tempo-steps" data-controls="compact">
  <md-outlined-button type="button" data-step="-5" aria-label="减慢 5 BPM">−5</md-outlined-button>
  <md-outlined-button type="button" data-step="-1" aria-label="减慢 1 BPM">−1</md-outlined-button>
  <md-outlined-button type="button" data-step="1" aria-label="加快 1 BPM">+1</md-outlined-button>
  <md-outlined-button type="button" data-step="5" aria-label="加快 5 BPM">+5</md-outlined-button>
</div>
  <div class="metro-transport">${accentSwitch}${lightsMarkup}${playButton}</div>
 </div>
 <div class="metro-rhythm">
  <div class="metro-options" data-controls="compact" id="metronomeOptions">${optionField('time','拍号')}${soundField}</div>
  <section class="metro-patterns" aria-labelledby="metroPatternTitle">
   <header class="metro-pattern-heading"><h2 id="metroPatternTitle">分拍</h2><span data-pattern-name></span></header>
   <div class="pattern-grid" role="radiogroup" aria-labelledby="metroPatternTitle"></div>
  </section>
 </div>`;
tool.innerHTML=layout+'<p class="metro-status" data-status role="status" hidden></p>';
const $=sel=>tool.querySelector(sel),tempo=$('[data-field="tempo"]'),time=$('[data-field="time"]'),pattern=$('[data-field="pattern"]');
const lights=$('.metro-lights'),button=$('[data-play]'),status=$('[data-status]'),accent=$('[data-accent]');
const grid=$('.pattern-grid'),range=$('[data-tempo-range]'),sound=$('[data-field="sound"]');
const tempoName=$('[data-tempo-name]'),patternName=$('[data-pattern-name]');
for(const value of meters)time.add(new Option(value));
for(const [id,label] of ScorePlayer.METRONOME_SOUNDS)sound.add(new Option(label,id));
if(pattern)for(const p of patterns)pattern.add(new Option(p.label,p.id));
if(grid)ScorePlayer.fillPatternGrid(grid,id=>change({pattern:id}));
function showTempo(value){
 tempo.value=value;
 if(tempoName)tempoName.textContent=ScorePlayer.tempoName(Number(value));
}
function message(text){status.textContent=text;status.hidden=!text}
function showBeat(index){
 if(index===lastBeat)return;lastBeat=index;
 ScorePlayer.paintBeatDots(lights,index,ScorePlayer.meter(settings.time).beats);
}
function render(){
 showTempo(settings.tempo);time.value=settings.time;accent.selected=settings.accent;
 if(range)range.value=settings.tempo;
 if(pattern)pattern.value=settings.pattern;
 if(grid){
  patternName.textContent=patterns.find(p=>p.id===settings.pattern).label;
  for(const b of grid.children)b.setAttribute('aria-checked',String(b.dataset.id===settings.pattern));
 }
 sound.value=settings.sound;
 button.textContent=wantPlay?'停止':'开始';lights.dataset.accent=String(settings.accent);
 lastBeat=-2;showBeat(-1);
}
function stop(){
 rev++;wantPlay=false;cancelAnimationFrame(paint);clock?.close();clock=null;render();
}
async function start(){
 stop();wantPlay=true;const request=rev;render();
 try{
  const next=await ScorePlayer.startMetronome(settings);
  if(request!==rev){next.close();return}
  clock=next;clock.setSound(settings.sound);
  const frame=()=>{showBeat(next.beat());paint=requestAnimationFrame(frame)};frame();
 }catch{if(request===rev){stop();message('无法播放节拍，请重试。')}}
}
function change(update){
 const previous=settings;
 settings=normalize({...settings,...update});
 message('');
 if(!inWindow)try{localStorage.setItem(store,JSON.stringify(settings))}catch{}
 if(previous.tempo===settings.tempo&&previous.time===settings.time&&previous.pattern===settings.pattern&&previous.accent===settings.accent){
  clock?.setSound(settings.sound);sound.value=settings.sound;showTempo(settings.tempo);return;
 }
 if(wantPlay)start();else render();
}
for(const input of [tempo,time,sound,pattern].filter(Boolean))input.onchange=()=>change({[input.dataset.field]:input.value});
if(range){
 range.oninput=()=>showTempo(range.value);
 range.onchange=()=>change({tempo:range.value});
 for(const step of tool.querySelectorAll('[data-step]'))step.onclick=()=>change({tempo:settings.tempo+Number(step.dataset.step)});
}
accent.onchange=()=>change({accent:accent.selected});
$('[data-tap]').onclick=()=>{
 const now=performance.now(),gap=now-lastTap;
 if(lastTap&&gap>=250&&gap<=2000)change({tempo:60000/gap});
 lastTap=now;
};
button.onclick=()=>{message('');if(wantPlay)stop();else start()};
const float=document.getElementById('metronomeFloat');
if(float&&window.Platform?.showMetronomeOverlay){
 float.hidden=false;float.onclick=async()=>{
  float.disabled=true;message('');
  try{
   const result=await Platform.showMetronomeOverlay(settings,document.documentElement.dataset.theme==='dark');
   if(result==='permission')message('允许应用显示在其他应用上层，再点一次打开悬浮窗。');
   else stop();
  }catch(error){message(error.message||String(error))}finally{float.disabled=false}
 };
}
if(inWindow){
 const surface=document.documentElement,head=document.querySelector('.metro-window-head');
 function apply(data){
  surface.dataset.theme=data?.dark?'dark':'light';
  if(!data?.settings)return;
  change(normalize(data.settings));
 }
 window.applyMetronomeWindow=apply;apply(window.metronomeWindow);
 const invoke=(action,height)=>window.__TAURI_INTERNALS__?.invoke('erhu_overlay_action',{action,height}).catch(()=>{});
 const options=document.getElementById('metronomeOptions'),settingsButton=document.getElementById('metronomeSettings');
 function setOptions(open){
  options.hidden=!open;settingsButton.setAttribute('aria-expanded',String(open));
 }
 let lastHeight=0;
 function fitWindow(){
  const height=Math.ceil(document.body.getBoundingClientRect().height);
  if(height===lastHeight||!height)return;
  lastHeight=height;
  if(window.MetroFloat)window.MetroFloat.resize(height);else invoke('resize',height);
 }
 new ResizeObserver(fitWindow).observe(document.body);
 settingsButton.onclick=()=>setOptions(options.hidden);
 const close=()=>{stop();if(window.MetroFloat)window.MetroFloat.close();else invoke('close')};
 document.getElementById('metronomeClose').onclick=close;
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(options.hidden)close();else setOptions(false)}});
 head.addEventListener('pointerdown',e=>{
  if(e.button!==0||e.target.closest('md-icon-button'))return;
  if(window.MetroFloat){
   const x=e.screenX,y=e.screenY;
   window.MetroFloat.beginDrag();head.setPointerCapture(e.pointerId);
   head.onpointermove=move=>window.MetroFloat.move(Math.round(move.screenX-x),Math.round(move.screenY-y));
   head.onlostpointercapture=()=>{head.onpointermove=null};
  }else invoke('drag');
 });
}
window.addEventListener('pagehide',stop);
render();
})();
// Modified by AI on 2026-12-09 16:57:01
