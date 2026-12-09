'use strict';
(() => {
const panel=document.getElementById('fingeringPanel');
if(!panel)return;
const interval=320;
let audio=null,voice=null,taps=null,details=0;
const buttons=new WeakMap();
function stop(){
 if(!voice)return;
 const old=voice,now=audio.currentTime;voice=null;
 showPlaying(old,false);
 old.volume.gain.cancelScheduledValues(now);
 old.volume.gain.setTargetAtTime(0,now,.009);
 old.source.stop(now+.03);
}
function setEnd(note,seconds){
 const gain=note.volume.gain,end=note.start+seconds;
 gain.cancelScheduledValues(note.start+.025);
 gain.setValueAtTime(note.level,end-.055);
 gain.linearRampToValueAtTime(0,end);
 note.source.stop(end);
}
function showPlaying(note,playing){
 note.row.classList.toggle('chart-audition-on',playing);
 note.button?.setAttribute('aria-pressed',String(playing));
}
function trillSamples(engine,timbre,midi,upper,rate){
 // Crossfade the steady parts of the sampled notes to avoid repeated tongue attacks.
 const stride=Math.round(rate*.115),blend=Math.round(rate*.008),steady=Math.round(rate*.13);
 const alternating=20,tail=Math.round(rate*.23);
 const samples=[midi,upper].map(pitch=>engine.render(timbre,pitch,.42,rate,null));
 const output=new Float32Array(stride*alternating+tail);
 for(let step=0;step<=alternating;step++){
  const source=samples[step%2],offset=step===0?0:steady;
  const length=step===alternating?tail:stride+blend;
  for(let i=0;i<length;i++){
   const gain=i<blend&&step>0?i/blend:step<alternating&&i>=stride?1-(i-stride)/blend:1;
   output[step*stride+i]+=source[offset+i]*gain;
  }
 }
 return output;
}
function toggle(row,midi,upper=null){
 const button=buttons.get(row);
 const same=voice?.row===row&&voice.midi===midi;
 stop();
 if(same)return null;
 try{
  audio??=new (window.AudioContext||window.webkitAudioContext)();
  const timbre=row.dataset.auditionTimbre;
  let source,level=.17,seconds=5;
  const engine=window.SampleEngine?.has(timbre)?window.SampleEngine:window.FaustEngine;
  if(timbre&&(engine?.available||engine?.has?.(timbre))){
   const samples=upper===null?engine.render(timbre,midi,10,audio.sampleRate,null)
    :trillSamples(engine,timbre,midi,upper,audio.sampleRate);
   if(upper!==null)seconds=samples.length/audio.sampleRate;
   const buffer=audio.createBuffer(1,samples.length,audio.sampleRate);
   let peak=0;
   if(engine===window.SampleEngine)for(const sample of samples)peak=Math.max(peak,Math.abs(sample));
   buffer.copyToChannel(samples,0);
   source=audio.createBufferSource();source.buffer=buffer;level=peak>0?.21/peak:.27;
  }else{
   if(upper!==null)return null;
   source=audio.createOscillator();source.frequency.value=440*2**((midi-69)/12);
  }
  const volume=audio.createGain(),start=audio.currentTime+.01,note={row,midi,upper,source,volume,start,level,button};
  if(audio.state==='suspended')audio.resume().catch(()=>{if(voice===note)stop()});
  source.connect(volume);volume.connect(audio.destination);
  volume.gain.setValueAtTime(0,start);
  volume.gain.linearRampToValueAtTime(level,start+.02);
  source.onended=()=>{
   if(voice===note){voice=null;showPlaying(note,false)}
   source.disconnect();volume.disconnect();
  };
  source.start(start);setEnd(note,seconds);
  voice=note;showPlaying(note,true);
  return note;
 }catch{return null}
}
function eventNote(event){
 const row=event.target.closest('[data-audition-midi]');
 if(!row)return null;
 const midi=Number(row.dataset.auditionMidi);
 return Number.isInteger(midi)&&midi>=24&&midi<=108?{row,midi}:null;
}
panel.addEventListener('click',event=>{
 if(event.detail===0||event.target.closest('.chart-play'))return;
 const note=eventNote(event);
 if(!note)return;
 const {row,midi}=note,now=performance.now();
 if(!taps||taps.row!==row||taps.midi!==midi||now-taps.last>interval){
  clearTimeout(details);taps={row,midi,last:now,count:1,started:null};return;
 }
 taps.last=now;clearTimeout(details);
 if(++taps.count===2)taps.started=toggle(row,midi);
 else if(taps.count===4){
  if(voice&&voice===taps.started)setEnd(voice,10);
  taps=null;
 }
},true);
panel.addEventListener('keydown',event=>{
 if(event.repeat||!['Enter',' '].includes(event.key)||!event.target.classList.contains('chart-audition-target'))return;
 const note=eventNote(event);
 if(note){event.preventDefault();toggle(note.row,note.midi)}
});
new MutationObserver(()=>{
 if(voice&&(!voice.row.isConnected||voice.row.closest('[hidden]')||voice.button?.isConnected===false||
  (voice.upper===null&&Number(voice.row.dataset.auditionMidi)!==voice.midi)))stop();
}).observe(panel,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','data-audition-midi']});
window.addEventListener('pagehide',stop);
window.FingeringAudio={
 label(row,midi,frequencyLabel=row,timbre){
  row.dataset.auditionMidi=String(midi);
  if(timbre)row.dataset.auditionTimbre=timbre;
  frequencyLabel.tabIndex=0;
  frequencyLabel.classList.add('chart-audition-target');
  frequencyLabel.setAttribute('aria-describedby','chartAuditionHelp');
 },
 button(row,name,{midi,upper=null,timbre}={}){
  const button=document.createElement('md-icon-button');
  const glyph=document.createElement('span');glyph.className='chart-play-glyph';glyph.setAttribute('aria-hidden','true');button.append(glyph);
  button.type='button';button.className='chart-play';button.setAttribute('aria-pressed','false');
  button.setAttribute('aria-label','试听 '+name);
  if(timbre)row.dataset.auditionTimbre=timbre;
  buttons.set(row,button);
  if(voice?.row===row){voice.button=button;showPlaying(voice,true)}
  button.onclick=()=>{
   clearTimeout(details);taps=null;
   toggle(row,midi??Number(row.dataset.auditionMidi),upper);
  };
  return button;
 },
 stopIn(container){if(voice?.button&&container.contains(voice.button))stop()},
 detail(event,show){
  if(event.detail===0){show();return}
  if(taps?.count===1){
   clearTimeout(details);
   details=setTimeout(()=>{if(event.target.isConnected&&!event.target.closest('[hidden]'))show()},interval);
  }
 }
};
})();
// Modified by AI on 2026-12-09 15:50:19
