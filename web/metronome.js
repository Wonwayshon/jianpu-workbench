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
 accent:value?.accent!==false
});
let settings=normalize({...local,...window.metronomeWindow?.settings}),clock=null,wantPlay=false,rev=0,paint=0,lastBeat=-2,lastTap=0;
tool.innerHTML=`
 <div class="metro-controls">
  <label class="metro-tempo"><span>速度 · BPM</span><input aria-label="速度 · BPM" type="number" min="30" max="240" step="1" inputmode="numeric" data-field="tempo"></label>
  ${inWindow?'':'<button type="button" data-tap>点拍</button>'}
  <button type="button" class="primary" data-play>开始</button>
 </div>
 <div class="metro-lights beat-dots" aria-hidden="true"></div>
 <div class="metro-options" id="metronomeOptions"${inWindow?' hidden':''}>
  <label>拍号<select data-field="time"></select></label>
  <label>节奏型<select data-field="pattern"></select></label>
  <label class="metro-accent"><input type="checkbox" data-accent>首拍重音</label>
  ${inWindow?'<button type="button" data-tap>点拍</button>':''}
 </div>
 <p class="metro-status" data-status role="status" hidden></p>`;
const $=sel=>tool.querySelector(sel),tempo=$('[data-field="tempo"]'),time=$('[data-field="time"]'),pattern=$('[data-field="pattern"]');
const lights=$('.metro-lights'),button=$('[data-play]'),status=$('[data-status]'),accent=$('[data-accent]');
for(const value of meters)time.add(new Option(value));
for(const p of patterns)pattern.add(new Option(p.label,p.id));
function message(text){status.textContent=text;status.hidden=!text}
function showBeat(index){
 if(index===lastBeat)return;lastBeat=index;
 ScorePlayer.paintBeatDots(lights,index,ScorePlayer.meter(settings.time).beats);
}
function render(){
 tempo.value=settings.tempo;time.value=settings.time;pattern.value=settings.pattern;accent.checked=settings.accent;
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
  clock=next;
  const frame=()=>{showBeat(next.beat());paint=requestAnimationFrame(frame)};frame();
 }catch{if(request===rev){stop();message('无法播放节拍，请重试。')}}
}
function change(update){
 settings=normalize({...settings,...update});
 if(!inWindow)try{localStorage.setItem(store,JSON.stringify(settings))}catch{}
 if(wantPlay)start();else render();
}
for(const input of [tempo,time,pattern])input.onchange=()=>change({[input.dataset.field]:input.value});
accent.onchange=()=>change({accent:accent.checked});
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
 function apply(data){surface.dataset.theme=data?.dark?'dark':'light';if(!wantPlay){settings=normalize(data?.settings);render()}}
 window.applyMetronomeWindow=apply;apply(window.metronomeWindow);
 const invoke=(action)=>window.__TAURI_INTERNALS__?.invoke('erhu_overlay_action',{action}).catch(()=>{});
 const options=document.getElementById('metronomeOptions'),settingsButton=document.getElementById('metronomeSettings');
 function setOptions(open){
  options.hidden=!open;settingsButton.setAttribute('aria-expanded',String(open));
  if(window.MetroFloat)window.MetroFloat.resize(open);else invoke(open?'expand':'collapse');
 }
 settingsButton.onclick=()=>setOptions(options.hidden);
 const close=()=>{stop();if(window.MetroFloat)window.MetroFloat.close();else invoke('close')};
 document.getElementById('metronomeClose').onclick=close;
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(options.hidden)close();else setOptions(false)}});
 head.addEventListener('pointerdown',e=>{
  if(e.button!==0||e.target.closest('button'))return;
  if(window.MetroFloat){
   const x=e.screenX,y=e.screenY;
   window.MetroFloat.beginDrag();head.setPointerCapture(e.pointerId);
   head.onpointermove=move=>window.MetroFloat.move(Math.round(move.screenX-x),Math.round(move.screenY-y));
   head.onlostpointercapture=()=>{head.onpointermove=null};
  }else invoke('drag');
 });
 window.addEventListener('pagehide',stop);
}
render();
})();
// Modified by AI on 2026-12-04 11:30:37
