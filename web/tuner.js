'use strict';
// Microphone tuner: YIN pitch detection on the live input, nearest equal-tempered note, cents needle.
(() => {
const $=id=>document.getElementById(id);
const NAMES=['C','C♯','D','E♭','E','F','F♯','G','G♯','A','B♭','B'];
const DEG=['1','♯1','2','♭3','3','4','♯4','5','♯5','6','♭7','7'];
let listening=null;
let erhuTargets=[62,69],erhuString='auto';
const erhuStrings=[...document.querySelectorAll('[data-erhu-string]')];
const noteName=midi=>NAMES[midi%12]+(Math.floor(midi/12)-1);
const referenceA4=()=>Number($('tunerA4').value)||440;
const store=(k,v)=>{try{v===undefined?null:localStorage.setItem(k,v);return localStorage.getItem(k)}catch{return null}};

// YIN (de Cheveigné & Kawahara): cumulative mean normalized difference, first dip under the threshold.
function yin(data,rate){
 const n=data.length,half=n>>1,diff=new Float32Array(half);
 let rms=0;for(let i=0;i<n;i++)rms+=data[i]*data[i];rms=Math.sqrt(rms/n);if(rms<0.008)return null;
 const minTau=Math.floor(rate/4200),maxTau=Math.min(half-1,Math.ceil(rate/120));
 for(let tau=1;tau<=maxTau;tau++){let s=0;for(let i=0;i<half;i++){const d=data[i]-data[i+tau];s+=d*d}diff[tau]=s}
 let running=0,tau=-1;diff[0]=1;
 for(let t=1;t<=maxTau;t++){running+=diff[t];diff[t]=diff[t]*t/(running||1)}
 // First dip under the threshold, then walk down to its local minimum.
 for(let t=Math.max(2,minTau);t<maxTau;t++)if(diff[t]<0.12){while(t+1<maxTau&&diff[t+1]<diff[t])t++;tau=t;break}
 if(tau<0){let best=Math.max(2,minTau);for(let t=best;t<maxTau;t++)if(diff[t]<diff[best])best=t;if(diff[best]<0.3)tau=best;else return null}
 const a=diff[tau-1]??diff[tau],b=diff[tau],c=diff[tau+1]??diff[tau],shift=(a-c)/(2*(a-2*b+c)||1);
 return {freq:rate/(tau+(Number.isFinite(shift)?shift:0)),clarity:1-b,rms};
}
function jianpu(rel,octave){
 const deg=DEG[((rel%12)+12)%12],box=document.createElement('span');box.className='jp';
 if(deg.length>1){const a=document.createElement('span');a.className='jp-acc';a.textContent=deg[0];box.append(a)}
 const d=document.createElement('span');d.className='jp-digit';d.textContent=deg.slice(-1);
 if(octave){const dots=document.createElement('span');dots.className='jp-dots '+(octave>0?'up':'down');for(let i=0;i<Math.abs(octave);i++){const e=document.createElement('i');e.textContent='•';dots.append(e)}d.append(dots)}
 box.append(d);return box;
}
// Long-tone stability: last 8 s of cents deviation in 200 ms bins, reset when the note changes.
const STEADY_MS=8000,BIN_MS=200,BINS=STEADY_MS/BIN_MS;let steady=[],steadyMidi=null;
function steadyBars(){const box=$('tunerSteadyBars');if(box&&!box.children.length)for(let i=0;i<BINS;i++)box.append(document.createElement('i'));return box}
function drawSteady(now){
 const box=steadyBars();if(!box)return;steady=steady.filter(s=>now-s.t<=STEADY_MS);
 const bins=Array.from({length:BINS},()=>[]);for(const s of steady){const i=BINS-1-Math.floor((now-s.t)/BIN_MS);if(i>=0)bins[i].push(s.c)}
 [...box.children].forEach((bar,i)=>{const v=bins[i];if(!v.length){bar.className='';bar.style.removeProperty('--h');bar.style.removeProperty('--y');return}const c=v.reduce((a,b)=>a+b,0)/v.length,h=Math.max(3,Math.min(48,Math.abs(c)*1.6));bar.className=Math.abs(c)<=5?'ok':'off';bar.style.setProperty('--h',h+'px');bar.style.setProperty('--y',(c<0?h/2:-h/2)+'px')});
 const note=$('tunerSteadyNote');if(!note)return;
 if(steady.length<8){note.textContent='吹一个长音，这里显示最近 8 秒的音分偏差';return}
 const cs=steady.map(s=>s.c),mean=cs.reduce((a,b)=>a+b,0)/cs.length,sd=Math.sqrt(cs.reduce((a,b)=>a+(b-mean)**2,0)/cs.length);
 note.textContent=`平均 ${mean>0?'+':''}${Math.round(mean)} 音分 · 波动 ±${Math.round(sd)}${sd<=5&&Math.abs(mean)<=5?' · 很稳':''}`;
}
function noteSteady(midi,cents,now){if(midi!==steadyMidi){steady=[];steadyMidi=midi}steady.push({t:now,c:cents});drawSteady(now)}
function clearPitch(){
 $('tunerPanelCard').classList.add('idle');
 $('tunerPanelCard').classList.remove('in-tune');
 $('tunerNote').textContent='–';$('tunerCents').textContent='';
 for(const id of ['tunerOct','tunerFreq','tunerMovable','tunerFixed'])$(id).replaceChildren();
 $('tunerNeedle').removeAttribute('transform');
}
function show(freq){
 const midiFloat=69+12*Math.log2(freq/referenceA4()),midi=Math.round(midiFloat),cents=Math.round((midiFloat-midi)*100);
 const tonic=Number($('tunerKey').value)||0,oct=Math.floor(midi/12)-1;
 $('tunerNote').textContent=NAMES[midi%12];$('tunerOct').textContent=oct;$('tunerFreq').textContent=`${freq.toFixed(1)} Hz`;
 $('tunerCents').textContent=`${cents>0?'+':''}${cents} 音分`;
 $('tunerFixed').replaceChildren(jianpu(midi-60,Math.floor((midi-60)/12)));
 const rel=midi-(60+tonic);$('tunerMovable').replaceChildren(jianpu(rel,Math.floor(rel/12)));
 const angle=Math.max(-50,Math.min(50,cents))*0.9;$('tunerNeedle').setAttribute('transform',`rotate(${angle} 150 150)`);
 noteSteady(midi,(midiFloat-midi)*100,performance.now());const ok=Math.abs(cents)<=5;$('tunerPanelCard').classList.toggle('in-tune',ok);$('tunerHint').textContent=ok?'音准 ✓':cents<0?'偏低，往上调 / 吹得更集中':'偏高，往下调 / 气息放缓';
}
function showErhu(freq, hint='请拉一根空弦'){
 const midi=69+12*Math.log2(freq/referenceA4());
 const cents=erhuTargets.map(target=>Math.round((midi-target)*100));
 const auto=erhuString==='auto';
 const index=auto?Number(Math.abs(cents[1])<Math.abs(cents[0])):Number(erhuString==='outer');
 const deviation=cents[index];
 const valid=Number.isFinite(deviation)&&(!auto||Math.abs(deviation)<=350);
 const target=noteName(erhuTargets[index]);
 const label=(index?'外弦':'内弦')+' '+target;
 $('erhuDetectedString').textContent=valid||!auto?label:'等待空弦';
 $('erhuDetectedFreq').textContent=freq?`${freq.toFixed(1)} Hz`:'';
 for(const [i,button] of erhuStrings.slice(1).entries())button.classList.toggle('detected',valid&&auto&&i===index);
 const needle=$('erhuNeedle');
 needle.hidden=!valid;
 $('erhuTuner').classList.toggle('in-tune',valid&&Math.abs(deviation)<=5);
 if(!valid){
  $('erhuTunerHint').textContent=freq?'请单独拉一根空弦，或手选内弦、外弦':hint;
  return;
 }
 needle.style.left=`${50+Math.max(-50,Math.min(50,deviation))}%`;
 const text=Math.abs(deviation)<=5?'已准':deviation<0?'偏低':'偏高';
 $('erhuTunerHint').textContent=`${text} · ${deviation>0?'+':''}${deviation} 音分`;
}

function setErhuTargets(targets){
 if(erhuTargets.every((note,i)=>note===targets[i]))return;
 erhuTargets=targets.slice();
 if(listening?.mode==='erhu')listening.history=[];
 showErhu(null);
}

function loop(session){
 const {ctx,analyser,buffer,erhu}=session;
 analyser.getFloatTimeDomainData(buffer);
 const pitch=yin(buffer,ctx.sampleRate),now=performance.now();
 if(pitch&&pitch.clarity>0.8&&pitch.freq>120&&pitch.freq<4200){
  session.history.push(pitch.freq);if(session.history.length>5)session.history.shift();
  const sorted=[...session.history].sort((a,b)=>a-b),freq=sorted[sorted.length>>1];
  if(erhu)showErhu(freq);
  else {show(freq);$('tunerPanelCard').classList.remove('idle')}
  session.lastSeen=now;
 }else if(now-session.lastSeen>900){
  session.history=[];
  if(erhu)showErhu(null);
  else{
   if(steady.length)drawSteady(now);
   if(!$('tunerPanelCard').classList.contains('idle'))clearPitch();
   $('tunerHint').textContent='等待长音…';
  }
 }
 session.raf=requestAnimationFrame(()=>loop(session));
}

function setErhuListening(on){
 $('erhuTunerReadout').hidden=!on;
 $('erhuTunerToggle').setAttribute('aria-expanded',String(on));
 $('erhuInnerTone').disabled=$('erhuOuterTone').disabled=on;
}

async function start(mode='tuner'){
 if(listening||$(mode+'Panel').hidden||document.hidden)return;
 const erhu=mode==='erhu',toggle=$(erhu?'erhuTunerToggle':'tunerToggle'),status=$(erhu?'erhuTunerStatus':'tunerStatus');
 const label=erhu?toggle:$('tunerActionLabel');
 const session={mode,erhu,label,status,history:[],lastSeen:0,raf:0};
 listening=session;label.textContent='取消';status.textContent='正在打开麦克风…';
 if(!erhu)$('tunerHint').textContent='';
 if(erhu){window.stopErhuReference();setErhuListening(true);showErhu(null,'正在打开麦克风…')}
 try{
  if(!navigator.mediaDevices?.getUserMedia)throw new Error('当前环境无法使用麦克风');
  const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
  if(listening!==session){stream.getTracks().forEach(track=>track.stop());return}
  session.stream=stream;
  const ctx=session.ctx=new (window.AudioContext||window.webkitAudioContext)();
  await ctx.resume();
  if(listening!==session)return;
  const analyser=session.analyser=ctx.createAnalyser();
  analyser.fftSize=4096;session.buffer=new Float32Array(analyser.fftSize);
  ctx.createMediaStreamSource(stream).connect(analyser);
  if(!erhu){steady=[];steadyMidi=null;drawSteady(performance.now())}
  label.textContent='停止调音';
  if(!erhu)$('tunerHint').textContent='等待长音…';
  status.textContent=erhu?'麦克风已开启，声音仅在本机分析。':'';
  loop(session);
 }catch(error){
  if(listening!==session)return;
  stop();status.textContent=error.name==='NotAllowedError'?'没有麦克风权限。请在系统设置里允许本应用使用麦克风。':`无法打开麦克风：${error.message}`;
 }
}
function stop(){
 const session=listening;if(!session)return;
 listening=null;cancelAnimationFrame(session.raf);
 session.stream?.getTracks().forEach(track=>track.stop());
 session.ctx?.close().catch(()=>{});
 session.label.textContent='开始调音';session.status.textContent='';
 if(session.erhu){setErhuListening(false);showErhu(null)}
 else {clearPitch();$('tunerHint').textContent='麦克风未开启'}
}
const a4=$('tunerA4');
function syncReference(){
 const hz=referenceA4();
 $('tunerA4Value').textContent=hz+' Hz';
 $('tunerA4Down').disabled=hz<=Number(a4.min);
 $('tunerA4Up').disabled=hz>=Number(a4.max);
 window.syncErhuHz();
}
const savedA4=Number(store('flute.tunerA4'));
a4.value=Number.isInteger(savedA4)&&savedA4>=430&&savedA4<=446?savedA4:440;
a4.oninput=syncReference;
a4.onchange=()=>{syncReference();store('flute.tunerA4',a4.value)};
for(const [id,step] of [['tunerA4Down',-1],['tunerA4Up',1]]){
 $(id).onclick=()=>{a4.value=referenceA4()+step;a4.dispatchEvent(new Event('change',{bubbles:true}))};
}
for(let i=0;i<12;i++)$('tunerKey').add(new Option(`1 = ${NAMES[i]}`,i));
$('tunerKey').value=store('flute.tunerKey')||'0';
$('tunerKey').onchange=()=>store('flute.tunerKey',$('tunerKey').value);
for(const [mode,id] of [['tuner','tunerToggle'],['erhu','erhuTunerToggle']]){
 $(id).onclick=()=>listening?.mode===mode?stop():start(mode);
 const panel=$(mode+'Panel');
 new MutationObserver(()=>{if(panel.hidden&&listening?.mode===mode)stop()}).observe(panel,{attributes:true,attributeFilter:['hidden']});
}
for(const button of erhuStrings)button.onclick=()=>{
 erhuString=button.dataset.erhuString;
 erhuStrings.forEach(key=>key.setAttribute('aria-pressed',String(key===button)));
 if(listening?.mode==='erhu')listening.history=[];
 showErhu(null);
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
window.Tuner={yin,start,stop,setErhuTargets};
syncReference();
})();
// Modified by AI on 2026-12-09 16:12:38
