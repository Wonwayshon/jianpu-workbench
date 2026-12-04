import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mark,root} from './build.mjs';
import {vscoVoices} from './vsco-voices.mjs';

const orchestra='https://raw.githubusercontent.com/sgossner/VSCO-2-CE/440300901dfe9275fd84e0b7763af1f8443ae62e/';
const pianoRoot='https://raw.githubusercontent.com/facebookincubator/Meta-open-sound/514c926efecdb3c7812bf00eedf8e5c8d61dd681/systems/instruments/meta-piano/ogg/';
const noteMidi=(name,octaveShift=0)=>12*(Number(name.at(-1))+1+octaveShift)+'C C# D D# E F F# G G# A A# B'.split(' ').indexOf(name.slice(0,-1));
const orchestral=(folder,names,filename,shift=0)=>names.map(name=>[noteMidi(name,shift),orchestra+folder.split('/').concat(filename(name)).map(encodeURIComponent).join('/')]);
const sources={
 concertFlute:orchestral('Woodwinds/Flute/susNV',['C3','E3','A3','C4','E4','A4','C5','E5','A5'],n=>'LDFlute_susNV_'+n+'_v1_1.wav',1),
 violin:orchestral('Strings/Solo Violin/Arco Vib',['G3','C4','G4','C5','G5','C6','G6'],n=>'LLVln_ArcoVib_'+n+'_f.wav'),
 clarinet:orchestral('Woodwinds/Clarinet/susLong',['D2','F2','A#2','D3','F3','A#3','D4','F4','A#4'],n=>'DCClar_susLong_'+n+'_v2_rr1_sum.wav',1),
 oboe:orchestral('Woodwinds/Oboe/Sus',['A#2','D3','A#3','D4','A#4','D5'],n=>'Oboe_Sus_'+n+'_v3_Main.wav',1),
 whistle:[[74.09,394740],[76.10,394738],[79.06,394741],[80.62,394736],[82.97,394735],[86.10,394739]].map(([pitch,id])=>[pitch,'https://cdn.freesound.org/previews/394/'+id+'_6676530-hq.mp3']),
 piano:['C2','G2','C3','F3','C4','G4','E5','C6','G6','C7'].map(name=>[noteMidi(name),pianoRoot+'INSPiano_Vel03_'+name+'_01.ogg']),
 ...Object.fromEntries(vscoVoices.map(({id,notes})=>[id,notes]))
};
const oneShots=['piano',...vscoVoices.filter(({pluck})=>pluck).map(({id})=>id)];
const base=path.join(root,'work/sample-sources'),rate=24000;
fs.mkdirSync(base,{recursive:true});
const ffmpeg=(args,input)=>execFileSync('ffmpeg',['-v','error',...args],{input,maxBuffer:4*1024*1024});
function chunk(wav,tag){
 for(let i=12;i+8<=wav.length;){
  const size=wav.readUInt32LE(i+4);
  if(wav.toString('ascii',i,i+4)===tag)return wav.subarray(i+8,i+8+size);
  if(size>wav.length-i-8)break;
  i+=8+size+(size%2);
 }
 throw Error('Missing WAV chunk '+tag);
}

async function prepare(id,pitch,url){
 const file=path.join(base,id+'-'+pitch+path.extname(new URL(url).pathname));
 if(!fs.existsSync(file)){
  const response=await fetch(url,{signal:AbortSignal.timeout(35000)});
  if(!response.ok)throw Error(url+' · '+response.status);
  fs.writeFileSync(file,Buffer.from(await response.arrayBuffer()));
 }
 const pcm=ffmpeg(['-i',file,'-t','3.5','-af','highpass=f=45','-ar',String(rate),'-ac','1','-f','s16le','pipe:1']);
 const pluck=oneShots.includes(id),frames=pcm.length/2,window=160,levels=[];
 for(let at=0;at+window<=frames;at+=window){
  let energy=0;
  for(let i=at;i<at+window;i++)energy+=pcm.readInt16LE(i*2)**2;
  levels.push(Math.sqrt(energy/window));
 }
 const peak=Math.max(...levels),first=levels.findIndex(x=>x>peak*(pluck?.018:.065));
 if(!Number.isFinite(peak)||peak<20||first<0)throw Error('Silent sample: '+file);
 const start=Math.max(0,first*window-(pluck?80:192));
 const end=Math.min(frames,start+rate*(pluck?2.2:1.03));
 if(end-start<rate*.65)throw Error('Sample too short: '+file);
 return pack(pitch,pcm.subarray(start*2,end*2));
}
function pack(pitch,pcm){
 const wav=ffmpeg(['-f','s16le','-ar',String(rate),'-ac','1','-i','pipe:0','-c:a','adpcm_ima_wav','-block_size','512','-f','wav','pipe:1'],pcm);
 const fmt=chunk(wav,'fmt ');
 if(fmt.readUInt16LE(0)!==17||fmt.readUInt16LE(12)!==512)throw Error('Unexpected sample compression format');
 return {pitch,frames:pcm.length/2,data:chunk(wav,'data').toString('base64')};
}
// Berklee BISA one-shots. Each steady window starts after the initial bow attack.
const erhuSources=[
 [62.02,'accented/13',.022,.085],
 [65.09,'accented/15',.003,.071],
 [68.48,'accented/11',.021,.073],
 [69.12,'vibrato/1',.01,.135],
 [72.00,'accented/12',.019,.074],
 [76.43,'vibrato/2',.31,.105],
 [78.02,'accented/16',.052,.081],
];
async function prepareErhu([pitch,article,trim,steady]){
 const file=path.join(base,'erhu-'+pitch+'.wav');
 if(!fs.existsSync(file)){
  const url='https://remix.berklee.edu/bisa-chinese-erhu-oneshots-'+article+'/';
  const response=await fetch(url,{signal:AbortSignal.timeout(35000)});
  if(!response.ok)throw Error(url+' · '+response.status);
  const page=await response.text();
  const playlist=page.match(/init_jwplayer\('(https:\/\/s3\.amazonaws\.com\/bepress-streaming-outbox-production\/[^']+\.m3u8)'/)?.[1];
  if(!playlist)throw Error('Missing public audio preview: '+url);
  ffmpeg(['-y','-i',playlist,'-ac','1','-ar','44100',file]);
 }
 const pcm=ffmpeg(['-ss',String(trim),'-i',file,'-t','0.75','-af','highpass=f=45','-ar',String(rate),'-ac','1','-f','s16le','pipe:1']);
 const period=rate/(440*2**((pitch-69)/12)),anchor=Math.round(steady*rate);
 const cycles=6,transition=4*period,frames=Math.round(.42*rate);
 if(pcm.length/2<=anchor+(cycles+1)*period)throw Error('Missing stable bow segment: '+file);
 const read=at=>{
  const index=Math.floor(at),a=pcm.readInt16LE(2*index),b=pcm.readInt16LE(2*index+2);
  return a+(b-a)*(at-index);
 };
 // Average phase-aligned cycles to remove recorded pitch and level movement from the held tail.
 const cycle=Array.from({length:Math.ceil(period)},(_,i)=>{
  let level=0;
  for(let turn=0;turn<cycles;turn++)level+=read(anchor+turn*period+i*period/Math.ceil(period));
  return level/cycles;
 });
 const result=Buffer.alloc(frames*2);
 for(let i=0;i<frames;i++){
  const phase=((i-anchor)%period+period)%period/period*cycle.length,index=Math.floor(phase);
  const held=cycle[index]+(cycle[(index+1)%cycle.length]-cycle[index])*(phase-index);
  const blend=Math.max(0,Math.min(1,(i-anchor)/transition));
  const value=blend===1?held:read(i)*(1-blend)+held*blend;
  result.writeInt16LE(Math.round(value),i*2);
 }
 return pack(pitch,result);
}
const bank={};
for(const [id,notes] of Object.entries(sources)){
 bank[id]=await Promise.all(notes.map(([pitch,url])=>prepare(id,pitch,url)));
 console.log(id,bank[id].length+' samples');
}
bank.erhu=await Promise.all(erhuSources.map(prepareErhu));
console.log('erhu',bank.erhu.length+' samples');
const payload=JSON.stringify(bank);
const digest=createHash('sha256').update(JSON.stringify(oneShots)).update(payload).digest('hex');
const output=mark("'use strict';\n// Generated by node scripts/build-samples.mjs. Sources and licenses are beside this file.\nwindow.InstrumentSamples={digest:"+JSON.stringify(digest)+",rate:"+rate+",block:512,oneShots:"+JSON.stringify(oneShots)+",instruments:"+payload+"};",'.js');
if(Buffer.byteLength(output)>2.5*1024*1024)throw Error('Sample bank exceeds 2.5 MiB');
fs.writeFileSync(path.join(root,'web/vendor/samples/bank.js'),output);
console.log('Sample bank: '+Buffer.byteLength(output)+' bytes');
// Modified by AI on 2026-12-04 17:28:49
