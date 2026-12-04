'use strict';
// The sample bank contains short mono IMA ADPCM recordings. Decode each zone once.
(() => {
const bank=window.InstrumentSamples,decoded=new Map(),oneShots=new Set(bank?.oneShots??['piano']);
const steps=[7,8,9,10,11,12,13,14,16,17,19,21,23,25,28,31,34,37,41,45,50,55,60,66,73,80,88,97,107,118,130,143,157,173,190,209,230,253,279,307,337,371,408,449,494,544,598,658,724,796,876,963,1060,1166,1282,1411,1552,1707,1878,2066,2272,2499,2749,3024,3327,3660,4026,4428,4871,5358,5894,6484,7132,7845,8630,9493,10442,11487,12635,13899,15289,16818,18500,20350,22385,24623,27086,29794,32767];
const adjust=[-1,-1,-1,-1,2,4,6,8];
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
function has(id){return !!bank?.instruments&&Object.hasOwn(bank.instruments,id)}
function decode(zone,pluck){
 if(decoded.has(zone))return decoded.get(zone);
 const bytes=atob(zone.data),wave=new Float32Array(zone.frames);
 let at=0;
 for(let p=0;p+4<=bytes.length&&at<wave.length;p+=bank.block){
  let value=(bytes.charCodeAt(p)|bytes.charCodeAt(p+1)<<8)<<16>>16;
  let index=clamp(bytes.charCodeAt(p+2),0,88);
  wave[at++]=value/32768;
  for(let i=p+4;i<Math.min(bytes.length,p+bank.block)&&at<wave.length;i++){
   const word=bytes.charCodeAt(i);
   for(let shift=0;shift<=4&&at<wave.length;shift+=4){
    const code=(word>>shift)&15,step=steps[index],delta=((2*(code&7)+1)*step)>>3;
    value=clamp(value+((code&8)?-delta:delta),-32768,32767);
    index=clamp(index+adjust[code&7],0,88);
    wave[at++]=value/32768;
   }
  }
 }
 if(at!==wave.length)throw Error('Incomplete instrument sample');
 if(pluck){
  const sample={wave};decoded.set(zone,sample);return sample;
 }
 const overlap=Math.round(bank.rate*.038),loopStart=Math.round(wave.length*.39);
 const target=wave.length-overlap;
 const cycle=bank.rate/(440*2**((zone.pitch-69)/12));
 let loopEnd=target,best=-Infinity;
 for(let end=target-Math.ceil(cycle);end<=target;end++){
  let xy=0,xx=0,yy=0;
  for(let j=0;j<overlap;j+=4){
   const a=wave[end-overlap+j],b=wave[loopStart+j];
   xy+=a*b;xx+=a*a;yy+=b*b;
  }
  const match=xy/(Math.sqrt(xx*yy)||1);
  if(match>best){best=match;loopEnd=end}
 }
 const sample={wave,loopStart,loopEnd,overlap};
 decoded.set(zone,sample);
 return sample;
}
function render(id,midi,dur,sr,fromMidi,{grace=false}={}){
 if(!has(id)||!Number.isFinite(midi)||!Number.isFinite(dur)||dur<=0||dur>120||!Number.isFinite(sr)||sr<8000||sr>192000)throw Error('Invalid sample request');
 const zones=bank.instruments[id],zone=zones.reduce((a,b)=>Math.abs(a.pitch-midi)<=Math.abs(b.pitch-midi)?a:b);
 const pluck=oneShots.has(id),{wave,loopStart,loopEnd,overlap}=decode(zone,pluck);
 const ratio=bank.rate/sr*2**((midi-zone.pitch)/12),end=Math.round(dur*sr);
 const tail=Math.ceil((grace?Math.min(.008,dur/4):pluck?.14:.056)*sr);
 const attack=Math.max(1,Math.round(Math.min(grace?.002:.0035,dur/4)*sr));
 const pos0=grace&&!pluck?Math.round(bank.rate*.045):0;
 const out=new Float32Array(end+tail);
 const bend=id==='erhu'&&!grace&&Number.isFinite(fromMidi)&&Math.abs(fromMidi-midi)<=7?fromMidi-midi:0;
 const bendFrames=Math.round(sr*.075);
 const read=pos=>{
  const n=Math.floor(pos),fraction=pos-n;
  return wave[n]*(1-fraction)+wave[n+1]*fraction;
 };
 for(let i=0,pos=pos0;i<out.length;i++){
  if(!pluck&&pos>=loopEnd)pos=loopStart+overlap+(pos-loopEnd)%(loopEnd-loopStart-overlap);
  if(pos>=wave.length-1)break;
  let sample=read(pos);
  if(!pluck&&pos>=loopEnd-overlap){
   const distance=pos-loopEnd+overlap,mix=distance/overlap;
   sample=sample*(1-mix)+read(loopStart+distance)*mix;
  }
  const fade=pluck?Math.min(1,(wave.length-1-pos)/(bank.rate*.035)):1;
  out[i]=sample*fade*Math.min(1,i/attack,(out.length-i-1)/tail);
  pos+=bend&&i<bendFrames?ratio*2**(bend*(1-i/bendFrames)/12):ratio;
 }
 return out;
}
window.SampleEngine={has,render};
})();
// Modified by AI on 2026-12-04 17:28:49
