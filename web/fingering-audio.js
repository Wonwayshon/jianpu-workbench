'use strict';
(() => {
const panel=document.getElementById('fingeringPanel');
if(!panel)return;
const interval=320;
let audio=null,voice=null,taps=null,details=0;
function stop(){
 if(!voice)return;
 const old=voice,now=audio.currentTime;voice=null;
 old.row.classList.remove('chart-audition-on');
 old.volume.gain.cancelScheduledValues(now);
 old.volume.gain.setTargetAtTime(0,now,.009);
 old.oscillator.stop(now+.03);
}
function setEnd(note,seconds){
 const gain=note.volume.gain,end=note.start+seconds;
 gain.cancelScheduledValues(note.start+.025);
 gain.setValueAtTime(.17,end-.055);
 gain.linearRampToValueAtTime(0,end);
 note.oscillator.stop(end);
}
function toggle(row,midi){
 const same=voice?.row===row&&voice.midi===midi;
 stop();
 if(same)return null;
 try{
  audio??=new (window.AudioContext||window.webkitAudioContext)();
  const oscillator=audio.createOscillator(),volume=audio.createGain(),start=audio.currentTime+.01;
  const note={row,midi,oscillator,volume,start};
  if(audio.state==='suspended')audio.resume().catch(()=>{if(voice===note)stop()});
  oscillator.frequency.value=440*2**((midi-69)/12);
  oscillator.connect(volume);volume.connect(audio.destination);
  volume.gain.setValueAtTime(0,start);
  volume.gain.linearRampToValueAtTime(.17,start+.02);
  oscillator.onended=()=>{
   if(voice===note){voice=null;row.classList.remove('chart-audition-on')}
   oscillator.disconnect();volume.disconnect();
  };
  oscillator.start(start);setEnd(note,5);
  voice=note;row.classList.add('chart-audition-on');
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
 if(event.detail===0)return;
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
 if(voice&&(!voice.row.isConnected||voice.row.closest('[hidden]')||Number(voice.row.dataset.auditionMidi)!==voice.midi))stop();
}).observe(panel,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','data-audition-midi']});
window.addEventListener('pagehide',stop);
window.FingeringAudio={
 label(row,midi,frequencyLabel=row){
  row.dataset.auditionMidi=String(midi);
  frequencyLabel.tabIndex=0;
  frequencyLabel.classList.add('chart-audition-target');
  frequencyLabel.setAttribute('aria-describedby','chartAuditionHelp');
 },
 detail(event,show){
  if(event.detail===0){show();return}
  if(taps?.count===1){
   clearTimeout(details);
   details=setTimeout(()=>{if(event.target.isConnected)show()},interval);
  }
 }
};
})();
// Modified by AI on 2026-12-04 11:26:22
