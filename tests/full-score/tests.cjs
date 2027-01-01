const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const dir='web/',read=f=>fs.readFileSync(dir+f,'utf8');
const c=vm.createContext({window:{},localStorage:{getItem:()=>null,setItem(){}}});
for(const f of ['jianpu.js','score-ocr.js','player.js'])vm.runInContext(read(f),c);
const {Jianpu:J,ScoreOCR:O,ScorePlayer:P}=c.window;
const packedHeader='@title 测试 @key 1=F @octave 4 @time 4/4 @part 一 · 弦乐 @part 二 · 低声部';
const packedMusic='@page 1 一 (3’ 2’) 1 - | 二 0 - - - |';
for(const packed of [packedHeader+'\n'+packedMusic,packedHeader+'\\\n\\\n'+packedMusic,packedHeader+' '+packedMusic]){
 const fixed=J.repairPastedLayout(packed), parsed=J.parse(fixed);
 assert.equal(parsed.meta.title.value,'测试'); assert.equal(parsed.meta.key.value,'F');
 assert.deepEqual(Array.from(parsed.lines.filter(l=>l.kind==='music'),l=>l.part),['一','二']);
 assert.equal(parsed.notes.length,3); assert.equal(parsed.notes[0].octave,1);
 for(const t of parsed.notes)assert.equal(fixed.split('\n')[t.line-1][t.col],String(t.degree));
 assert.equal(J.repairPastedLayout(fixed),fixed);
}
assert.throws(()=>J.parse(packedHeader),/第 1 行.*换行/);
assert.throws(()=>J.parse('@page 1 1 2 |'),/第 1 行.*单独/);
assert.throws(()=>J.parse('@part 弦\n弦 1 2'),/第 2 行.*\[弦\]/);
assert.equal(J.repairPastedLayout(packedHeader+'\n@page 1 一 ? |'),packedHeader+'\n@page 1 一 ? |');
assert.equal(J.repairPastedLayout('@part 弦\n[弦] 0 - - - | % @tempo 中速'), '@part 弦\n[弦] 0 - - - | % @tempo 中速');
assert.equal(J.parse('@page\n0').lines[0].value,null);

const prompts=[];
for(const kind of ['jianpu','staff'])for(const scope of ['part','full']){
 const text=O.promptFor(kind,'保留第 2 页',scope);prompts.push(text);
 assert.match(text,scope==='full'?/提取范围：总谱 · 所有声部/:/提取范围：分谱 · 指定乐器/);
 assert.ok(text.endsWith('补充说明：保留第 2 页'));
 if(scope==='full'){assert.match(text,/各声部累计时值一致/);assert.match(text,/@part/);assert.match(text,/全局指令/)}
}
assert.equal(new Set(prompts).size,4);
assert.match(O.promptFor('staff','','full'),/实际发声音高/);
assert.match(O.promptFor('staff','','part'),/按谱面记谱音高转写/);
const p=J.parse('@key 1=C\n@time 2/4\n@part 笛 · 竹笛\n@part 琴 · 钢琴\n@part 打 · 打击\n[笛] 1 - |\n[琴] <1, 3, 5,> - |\n[打] 0/X/ X/X/ |\n\n[笛] 2 3 |\n[琴] 0 <2, 4, 6,> |\n[打] X 0 |');
for(const t of p.notes)t.midi=60+[0,2,4,5,7,9,11][t.degree-1]+12*t.octave+t.acc;
const schedule=P.schedule(p.lines);assert.equal(schedule.total,4);assert.equal(schedule.parts.length,3);
assert.equal(schedule.events.find(e=>e.part==='琴').start,0);assert.equal(schedule.events.find(e=>e.midi===62&&e.part==='笛').start,2);
let contexts=[],hits=[],raf,audioPump,timerActive=false;
class Audio{
 constructor(){contexts.push(this);this.currentTime=0;this.sampleRate=8000;this.destination={};this.closed=false}
 createGain(){return {gain:{value:0,setTargetAtTime(v){this.value=v}},connect(t){this.target=t}}}
 createDynamicsCompressor(){return Object.fromEntries(['threshold','knee','ratio','attack','release'].map(k=>[k,{value:0}]).concat([['connect',()=>{}]]))}
 createConvolver(){return {connect(){}}}
 createBuffer(n,len){return {getChannelData:()=>new Float32Array(len)}}
 createBufferSource(){return {connect(t){this.target=t},start(time,offset=0){hits.push({node:this,time,offset})},stop(){}}}
 close(){this.closed=true}
}
c.window.AudioContext=Audio;c.Synth={MODELS:{flute:{gain:1,reverb:0},piano:{gain:1,reverb:0}},impulse:()=>null,note:(t,m,dur,sr,prev,options)=>({t,m,dur,grace:!!options?.grace})};
c.setInterval=f=>(audioPump=f,timerActive=true,2);c.clearInterval=()=>{timerActive=false};
c.requestAnimationFrame=f=>(raf=f,1);c.cancelAnimationFrame=()=>{};c.document={dispatchEvent(){}};c.CustomEvent=class{};
assert.equal(P.play(p.lines,{tempo:120,partTimbres:{琴:'piano'},partMute:{琴:true}},()=>{}),true);
const flute=hits.find(h=>h.node.buffer?.m===60),chord=hits.filter(h=>h.node.buffer?.t==='piano');
assert.ok(flute);assert.equal(chord.length,3);assert.equal(chord[0].time,flute.time);
const bus=h=>h.node.target.target;assert.equal(bus(flute).gain.value,1);assert.ok(chord.every(h=>bus(h).gain.value===0));
contexts[0].currentTime=.3;P.setPartMute('笛',true);P.setPartMute('琴',false);
assert.equal(bus(flute).gain.value,0);assert.ok(chord.every(h=>bus(h).gain.value===1));assert.equal(contexts.length,1);assert.ok(!contexts[0].closed&&P.isPlaying());
const drum=hits.find(h=>!h.node.buffer?.t);assert.ok(drum);P.setPartMute('打',true);assert.equal(bus(drum).gain.value,0);
contexts[0].currentTime=1;audioPump();raf();assert.equal(contexts.length,1);assert.ok(hits.some(h=>h.node.buffer?.m===62&&h.time===1.12));
P.setPartMute('不存在',true);P.stop();assert.ok(contexts[0].closed);P.setPartMute('琴',false);

for(const [name,expected] of Object.entries({'小提琴组':'violins','小二胡':'erhu','长笛 II':'concertFlute','Pipa':'ruan','Vln1':'violin',DIZI:'flute',timpani:'timpani',TIMPANI:'timpani',FlII:'concertFlute','声部甲':''})){
 assert.equal(P.matchPartTimbre({name}),expected,name);
}
assert.equal(P.matchPartTimbre({id:'笛',name:'钢琴'}),'piano');
for(const [choice,count] of [[undefined,3],['default',0],['flute',0],[['','flute'],3]]){
 hits=[];P.play(p.lines,{tempo:120,timbre:'flute',partNames:p.parts,partTimbres:{琴:choice}});
 assert.equal(hits.filter(h=>h.node.buffer?.t==='piano').length,count);
 P.stop();
}

// A layered chord shares its onset and part bus; doubling must not duplicate percussion.
hits=[];P.play(p.lines,{tempo:120,partTimbres:{琴:['piano','flute','piano'],打:['','piano']}});
const doubles=hits.filter(h=>h.node.buffer?.m!=null&&h.node.buffer.m<60);
assert.equal(doubles.length,6);assert.equal(new Set(doubles.map(h=>h.time)).size,1);
for(const midi of new Set(doubles.map(h=>h.node.buffer.m))){
 assert.deepEqual(doubles.filter(h=>h.node.buffer.m===midi).map(h=>h.node.buffer.t),['piano','flute']);
}
assert.equal(hits.filter(h=>!h.node.buffer?.t).length,4);
P.setPartMute('琴',true);assert.ok(doubles.every(h=>bus(h).gain.value===0));
P.stop();

// Starting from the main note must include its preceding grace notes.
const gracePiece=J.parse("2'/^6'//3'/ |");for(const t of gracePiece.notes)t.midi=60+[0,2,4,5,7,9,11][t.degree-1]+12*t.octave;
hits=[];P.play(gracePiece.lines,{tempo:120,startToken:gracePiece.notes[2]},()=>{});
assert.deepEqual(hits.filter(h=>h.node.buffer?.m).map(h=>h.node.buffer.m),[81,76]);
assert.equal(hits[0].time,.12);assert.ok(Math.abs(hits[1].time-.18)<1e-8);assert.equal(hits[0].node.buffer.grace,true);assert.ok(hits[0].node.buffer.dur<=.060001);P.stop();

// The actual audio pump takes ending one only once, and can start directly at ending two.
const voltaPiece=J.parse('|: 1 | [1 2 :| [2 3 | 4 |');
for(const n of voltaPiece.notes)n.midi=60+[0,2,4,5,7,9,11][n.degree-1];
hits=[];P.play(voltaPiece.lines,{tempo:60},()=>{});
for(let t=.5;t<=4.5;t+=.5){contexts.at(-1).currentTime=t;audioPump()}
assert.deepEqual(hits.filter(h=>h.node.buffer?.m).map(h=>h.node.buffer.m),[60,62,60,64,65]);P.stop();
hits=[];P.play(voltaPiece.lines,{tempo:60,startToken:voltaPiece.notes[2]},()=>{});
contexts.at(-1).currentTime=1;audioPump();assert.deepEqual(hits.filter(h=>h.node.buffer?.m).map(h=>h.node.buffer.m),[64,65]);P.stop();

// Automatic meter changes affect both audible clicks and light counts, including repeats and mid-piece starts.
const changing=J.parse('@time 3/4\n1 2 3 |\n@time 4/4\n4 5 6 7 | 1 - - - |');
for(const t of changing.notes)t.midi=60+[0,2,4,5,7,9,11][t.degree-1];
const changingSchedule=P.schedule(changing.lines),autoGrid=P.metronomeGrid(changingSchedule,{time:'auto',pattern:'quarter',accent:true});
assert.deepEqual(Array.from(autoGrid.slice(0,3),e=>[e.index,e.count]),[[0,3],[1,3],[2,3]]);
assert.deepEqual(Array.from(autoGrid.slice(3,7),e=>[e.index,e.count]),[[0,4],[1,4],[2,4],[3,4]]);
assert.deepEqual(Array.from(autoGrid.filter(e=>e.kind==='accent'),e=>e.beat),[0,3,7],'exactly one accent per written bar');
const manualGrid=P.metronomeGrid(changingSchedule,{time:'3/4',pattern:'quarter',accent:true});
assert.deepEqual(Array.from(manualGrid.slice(0,7),e=>e.index),[0,1,2,0,1,2,0],'manual meter runs continuously, without a boundary double-hit');
const repeatedMeters=J.parse('@time 3/4\n|: 1 2 3 |\n@time 4/4\n4 5 6 7 :|');
const rpt=P.schedule(repeatedMeters.lines);assert.deepEqual(Array.from(rpt.timeChanges,c=>[c.at,c.time]),[[0,'3/4'],[3,'4/4'],[7,'3/4'],[10,'4/4']]);
assert.deepEqual(Array.from(P.metronomeGrid(rpt,{time:'auto',pattern:'quarter',accent:true}).filter(e=>e.index===0),e=>e.beat),[0,3,7,10]);
const subdivided=P.metronomeGrid(changingSchedule,{time:'auto',pattern:'eighths',accent:true});assert.equal(new Set(subdivided.map(e=>e.beat)).size,subdivided.length);
let beatReports=[];hits=[];P.play(changing.lines,{tempo:60,metronome:true,onBeat:(i,n,time)=>beatReports.push([i,n,time])},()=>{});
for(let t=.12;t<7.2;t+=1){contexts.at(-1).currentTime=t+.001;audioPump();raf()}
assert.deepEqual(beatReports.slice(3,7),[[0,4,'4/4'],[1,4,'4/4'],[2,4,'4/4'],[3,4,'4/4']]);P.stop();
// Count-in from a later section uses that section's meter for the entire count-in.
beatReports=[];hits=[];P.play(changing.lines,{tempo:60,metronome:true,countIn:true,startToken:changing.notes[3],onBeat:(i,n,time)=>beatReports.push([i,n,time])},()=>{});
for(let t=.12;t<4.2;t+=1){contexts.at(-1).currentTime=t+.001;audioPump();raf()}
assert.ok(beatReports.every(r=>r[1]===4&&r[2]==='4/4'));assert.deepEqual(beatReports.map(r=>r[0]),[0,1,2,3,0]);P.stop();
console.log('PASS: 3/4 → 4/4 changes audible grid and light counts; no duplicate accent/click at boundaries; repeat meter restoration; continuous explicit meter; section-aware count-in.');

// Execute the actual UI functions and handlers with simple controls; no browser layout claims.
class El{
 constructor(){this.children=[];this.hidden=false;this.value='';this.attrs={};this.classList={toggle(){},remove(){},add(){}}}
 append(...x){this.children.push(...x)} replaceChildren(...x){this.children=x} add(x){this.append(x)} setAttribute(k,v){this.attrs[k]=v} getAttribute(k){return this.attrs[k]} addEventListener(){}
 focus(){focused=this}
}
const elements=new Map(),$=id=>{if(!elements.has(id))elements.set(id,new El());return elements.get(id)};
let stops=0,live=[],saved=0,played,focused;
const u=vm.createContext({console,$,document:{createElement:()=>new El()},Option:function(text,value){return {text,value,label:text,dataset:{}}},settings:{},scoreParts:()=>p.parts,ScorePlayer:{matchPartTimbre:P.matchPartTimbre,TIMBRE_LIST:[['flute','长笛']],setPartMute:(id,m)=>live.push([id,m]),isPlaying:()=>true,playReady:src=>(played=src,true)},save:()=>saved++,restartIfPlaying:()=>stops++,syncTimingWarning(){},syncTempoLabel(){},partSel:'all',perform:false,floatAvailable:false,floatDismissed:false,window:{},Platform:{setImmersive:()=>Promise.resolve()},setTimeout(){},rebuild(){},vIndex:0,clearStaffCursor(){},clearViewerHighlight(){},showBeat(){}});
const view=read('score-view.js');
vm.runInContext(view.slice(view.indexOf('function applyPartMutes('),view.indexOf("for(const [id,label] of ScorePlayer.TIMBRE_LIST)$('timbreSelect')")),u);
u.fillPartMixer();const box=$('partMixerInline');assert.equal(box.hidden,false);
const mixerRows=()=>box.children.filter(el=>el.className==='part-row');
const outputControls=index=>mixerRows()[index].children.find(el=>el.className==='part-output').children;
const toggle=outputControls(0).find(el=>el.className==='part-switch').children[0];
toggle.selected=false;toggle.onchange();
assert.equal(u.settings.partMute['笛'],true);assert.ok(live.some(([id,m])=>id==='笛'&&m));assert.equal(stops,0);
outputControls(1).find(el=>el.textContent==='只听').onclick();
assert.equal(u.settings.partMute['琴'],false);assert.equal(u.settings.partMute['笛'],true);assert.equal(stops,0);
const actions=box.children.find(el=>el.className==='part-mixer-heading').children.find(el=>el.className==='toolbar');
actions.children.find(el=>el.textContent==='全部发声').onclick();
assert.deepEqual(Object.keys(u.settings.partMute),[]);assert.ok(saved>=3);
vm.runInContext(view.slice(view.indexOf('function syncFloatPlayer()'),view.indexOf("$('floatClose').onclick")),u);
vm.runInContext(view.slice(view.indexOf('function setPlaying('),view.indexOf('async function startPlayback(')),u);
u.ScorePlayer.tempoName=()=>'';
vm.runInContext(view.slice(view.indexOf('function setPerform('),view.indexOf("$('viewerPerform').onclick")),u);
u.setPlaying(true);assert.equal($('floatPlayer').hidden,false);u.setPerform(true);assert.equal($('floatPlayer').hidden,true);assert.equal(focused,$('performExit'));
u.setPlaying(true);assert.equal($('floatPlayer').hidden,true);u.setPlaying(false);assert.equal($('floatPlayer').hidden,true);
u.setPerform(false);assert.equal($('floatPlayer').hidden,false);assert.equal(focused,$('viewerPerform'));u.floatDismissed=true;u.setPerform(true);u.setPerform(false);assert.equal($('floatPlayer').hidden,true);
$('scoreViewer').classList.contains=x=>x==='editing';u.floatDismissed=false;u.setPlaying(true);assert.equal($('floatPlayer').hidden,true,'editor toolbar replaces floating controls');$('scoreViewer').classList.contains=()=>false;u.setPlaying(true);assert.equal($('floatPlayer').hidden,false);
const all=[{part:'笛'},{part:'琴'}];u.lastConverted={hasMusic:true,notes:[60],lines:all};u.idleSeek=null;u.playAttempt=0;u.transAllLines=[{part:'笛',trans:true},{part:'琴',trans:true}];u.viewerOpen=false;u.view='source';u.F=lines=>lines.filter(l=>l.part==='笛');
vm.runInContext(view.slice(view.indexOf('async function startPlayback('),view.indexOf('const toggle=')),u);
u.followTimer=undefined;u.clearTimeout=clearTimeout;
u.startPlayback();assert.equal(played,all);u.settings.partScope='visible';u.startPlayback();assert.equal(played.length,1);
u.settings.partScope='all';u.viewerOpen=true;u.vView='trans';u.startPlayback();assert.equal(played,u.transAllLines);
console.log('PASS: four scoped prompts; three-part simultaneous scheduling across systems; chords/percussion/live mute without restart; mixer controls; full/visible playback; performance floating-player lifecycle.');

// Actual audio scheduling and metronome both resume on the shared fermata clock.
const fermata=J.parse('@part A · 笛\n@part B · 琴\n[A] 1!fermata | 2 |\n[B] 5 | 2 |');for(const t of fermata.notes)t.midi=60+t.degree;
hits=[];P.play(fermata.lines,{tempo:60,metronome:true},()=>{});contexts.at(-1).currentTime=1;audioPump();raf();
const afterHold=hits.filter(h=>h.node.buffer?.m===62);assert.equal(afterHold.length,2);assert.ok(afterHold.every(h=>Math.abs(h.time-1.72)<1e-8));assert.ok(hits.some(h=>!h.node.buffer?.m&&Math.abs(h.time-1.72)<1e-8));P.stop();
// Starting after a hold preserves count-in spacing and does not repeat the hold.
hits=[];P.play(fermata.lines,{tempo:60,metronome:true,countIn:true,startToken:fermata.notes[1]},()=>{});contexts.at(-1).currentTime=3.1;audioPump();raf();const resumed=hits.filter(h=>h.node.buffer?.m===62);assert.ok(resumed.every(h=>Math.abs(h.time-4.12)<1e-8));assert.equal(resumed.length,2);P.stop();
u.Jianpu=J;
vm.runInContext(view.slice(view.indexOf('function syncTimingWarning('),view.indexOf('window.onScoreConverted=')),u);
u.ScorePlayer.timingWarnings=()=>[{message:'笛一第 52 行 10 拍；笛二第 53 行 14 拍',line:52}];
let jumped;u.window.focusScoreLine=(line,highlight)=>{jumped=[line,highlight]};
u.syncTimingWarning([]);
const warningRows=$('playbackWarningList');
assert.equal($('playbackWarning').hidden,false);
assert.match(warningRows.children[0].textContent,/14 拍/);
warningRows.children[0].onclick();assert.deepEqual(jumped,[52,true]);
assert.equal($('viewerPlaybackWarning').hidden,false);
u.ScorePlayer.timingWarnings=()=>[];u.syncTimingWarning([]);assert.equal($('playbackWarning').hidden,true);
const sourceWarnings=J.parse('@octave 4\n@tempo rit.\n1 2 |\n@tempo a tempo\n3 4 |');
u.lastConverted.source=sourceWarnings;
u.syncTimingWarning(sourceWarnings.lines.slice(1));
assert.equal(warningRows.children.length,2);
assert.match(warningRows.children[0].textContent,/第 2 行.*手动调整速度/);
warningRows.children[1].onclick();assert.deepEqual(jumped,[4,true]);
const fold=$('playbackWarningFold');
fold.onclick();assert.equal(warningRows.children[1].hidden,true);
fold.onclick();assert.equal(warningRows.children[1].hidden,false);
assert.equal($('viewerPlaybackWarning').title,'速度需手动设置');
assert.equal($('playbackWarningShow').hidden,true);
$('playbackWarningClose').onclick();
assert.equal($('playbackWarning').hidden,true);
assert.equal($('playbackWarningShow').hidden,false);
// Same warnings stay dismissed across re-renders; recall restores the banner.
u.syncTimingWarning(sourceWarnings.lines.slice(1));
assert.equal($('playbackWarning').hidden,true);
$('playbackWarningShow').onclick();
assert.equal($('playbackWarning').hidden,false);
assert.equal($('playbackWarningShow').hidden,true);
delete u.lastConverted.source;u.syncTimingWarning([]);assert.equal($('playbackWarning').hidden,true);assert.equal($('playbackWarningShow').hidden,true);
console.log('PASS: real scheduling synchronizes post-fermata notes/metronome, count-in from a selected note, and timing-warning UI clear/update.');

// No animation callbacks run while another application covers the WebView. Audio must continue anyway.
const backgroundPiece=J.parse('1 2 3 4 | 5 6 7 1 |');for(const n of backgroundPiece.notes)n.midi=60+n.degree;
hits=[];let ended=0;P.play(backgroundPiece.lines,{tempo:60,metronome:true},()=>ended++);const backgroundContext=contexts.at(-1);
for(let time=0.5;time<=7.5;time+=0.5){backgroundContext.currentTime=time;audioPump()}
assert.equal(hits.filter(h=>h.node.buffer?.m).length,8,'audio continues without animation frames');
assert.equal(hits.filter(h=>!h.node.buffer?.m).length,8,'metronome continues on the same clock');
backgroundContext.currentTime=8.3;audioPump();assert.equal(ended,1);assert.equal(timerActive,false);
// A severely delayed scheduler must discard elapsed melody/percussion/clicks, not collapse them into a chord.
const delayed=J.parse('1 2 X 3 | 4 - - - |');for(const n of delayed.notes)n.midi=60+n.degree;
hits=[];P.play(delayed.lines,{tempo:60,metronome:true},()=>{});const delayedContext=contexts.at(-1);hits=[];
delayedContext.currentTime=3.6;audioPump();
assert.equal(hits.filter(h=>h.node.buffer?.m).length,2);assert.ok(hits.every(h=>h.time>=3.6));
assert.ok(Math.abs(hits.find(h=>h.node.buffer?.m===63).offset-.48)<1e-8,'resume the sounding tail without replaying its attack');
assert.equal(hits.filter(h=>!h.node.buffer?.m).length,1,'no old percussion or click backlog');
const count=hits.length;raf();raf();assert.equal(hits.length,count,'visual frames never schedule sound');
P.stop();assert.equal(timerActive,false);audioPump();assert.equal(hits.length,count,'stopped timer callback cannot revive audio');
console.log('PASS: audio and metronome run with animation suspended; missed notes/clicks are not replayed in a burst; stop releases the audio timer.');
// Seek to a silent span on a second repeat, and into a held note during a shared fermata.
const silent=J.parse('|: X 0 - - | 0 0 0 0 :|');
const rest=silent.lines[0].tokens.find(t=>t.t==='rest'),on=new Set();
rest._cell={isConnected:true,getClientRects:()=>[1],classList:{add:k=>on.add(k),remove:k=>on.delete(k)}};
hits=[];assert.equal(P.play(silent.lines,{tempo:60,startSeconds:10}),true);
assert.equal(P.position().total,16);assert.equal(P.position().elapsed,10);
raf();assert.equal(on.size,0,'seeking does not highlight before audio starts');
contexts.at(-1).currentTime=.13;raf();assert.ok(on.has('jp-playing'));
contexts.at(-1).currentTime=1.8;raf();assert.ok(on.has('jp-playing'),'one zero remains active through extension dashes');
assert.equal(hits.length,0,'no replayed percussion before the sought time');
contexts.at(-1).currentTime=2.2;raf();assert.equal(on.size,0);P.stop();

hits=[];P.play(fermata.lines,{tempo:60,startSeconds:1.25,metronome:true});
const continued=hits.filter(h=>h.node.buffer?.m===61||h.node.buffer?.m===65);
assert.equal(continued.length,2);assert.ok(continued.every(h=>Math.abs(h.time-.12)<1e-8&&Math.abs(h.offset-1.25)<1e-8));
assert.ok(hits.some(h=>!h.node.buffer?.m&&Math.abs(h.time-.47)<1e-8),'metronome resumes beyond the fermata');
P.stop();
console.log('PASS: seek follows the second repeat, sustained rests, audio tails and the shared fermata clock.');

hits=[];const sustained=J.parse('@time 4/4\n|: 1 - - - | 2 - - - :|');
for(const note of sustained.notes)note.midi=59+note.degree;
P.play(sustained.lines,{tempo:60});
const beforeChange=contexts.at(-1);
beforeChange.currentTime=10.37;audioPump();
const beat=P.position().beat;
assert.ok(Math.abs(beat-10.25)<1e-8);
const melody=hits.find(hit=>hit.node.buffer?.m===60);
assert.ok(P.setPlaybackSound({muteMelody:true,metronome:true,balance:.5}));
assert.equal(melody.node.target.target.target.gain.value,0);
assert.ok(hits.some(hit=>!hit.node.buffer?.m&&hit.time>10));
assert.ok(P.setPlaybackSound({muteMelody:false,metronome:false,balance:.5}));
assert.ok(melody.node.target.target.target.gain.value>0);
assert.equal(contexts.at(-1),beforeChange);
assert.equal(P.position().beat,beat);
P.stop();hits=[];
assert.equal(P.play(sustained.lines,{tempo:120,startSeconds:beat*60/120,metronome:true,resume:true}),true);
assert.ok(Math.abs(P.position().beat-beat)<1e-8);
const heldAfterTempo=hits.find(hit=>hit.node.buffer?.m===60);
assert.ok(Math.abs(heldAfterTempo.time-.035)<1e-8);
assert.ok(Math.abs(heldAfterTempo.offset-1.125)<1e-8,'held note keeps its beat position on the second pass');
P.stop();
assert.equal(P.setPlaybackSound({metronome:true}),false);
console.log('PASS: live mixer switches and beat-preserving tempo changes on the second repeat.');
// A text selection may begin inside a chord and span another voice and a bar line.
const excerpt="[胡] <1 3>/ 2 |\n[笛] 5 6 |\n[胡] 3 4[外二] |";
const marked=J.markSelection(excerpt,excerpt.indexOf('3>'),excerpt.lastIndexOf('外'), 'dim');
assert.equal(marked,'[胡] <1 3>/!dim 2 |\n[笛] 5 6 |\n[胡] 3 4!enddim[外二] |');
const wedgeScore=J.parse(marked);
assert.equal(J.serialize(wedgeScore.lines),marked);
assert.ok(wedgeScore.lines[0].tokens[0].volume>wedgeScore.lines[2].tokens[0].volume);
assert.equal(wedgeScore.lines[1].tokens[0].wedge,undefined);
assert.equal(J.markSelection('1!p 2 |',0,3,'mf'),'1!mf 2 |');
assert.throws(()=>J.parse('1!cresc 2'),/缺少结束/);
assert.throws(()=>J.parse('1!dim 2!cresc 3!enddim'),/范围重叠/);
assert.throws(()=>J.markSelection('@time 4/4\n1 2',0,7,'p'),/选中/);
console.log('PASS: cross-bar and cross-system dynamics, independent voices, fingering and round trip.');
// A flat belongs to the next note even without a space after the marking.
for(const head of ['1/','<1 3 5>/','X/','0/']){
 for(const marks of ['!accent','!stacc','!breath','!~','!tr!ppp','!mf!accent!fff']){
  const first=head+marks,source=first+'b7/';
  const parsed=J.parse(source),[event,flat]=parsed.lines[0].tokens;
  assert.equal(event.orns.join('!'),marks.slice(1));
  assert.equal(event.len,first.length);
  assert.equal(flat.col,first.length);
  assert.deepEqual([flat.degree,flat.acc,flat.under],[7,-1,1]);
  assert.equal(J.serialize(J.parse(first+'♭7/').lines),source);
  assert.equal(J.serialize(parsed.lines),source);
 }
 assert.throws(()=>J.parse(head+'!accentbad7/'),/不认识的装饰记号 !accentbad/);
 assert.throws(()=>J.parse(head+'!stacb7/'),/不认识的装饰记号 !stacb/);
}
assert.equal(J.markSelection('1/b7/',0,2,'accent'),'1/!accentb7/');
assert.equal(J.markSelection('1/!accentb7/',9,10,'stacc'),'1/!accentb7/!stacc');
assert.equal(J.serialize(J.parse('1/!crescb3/!endcrescb6/').lines),'1/!crescb3/!endcrescb6/');
console.log('PASS: adjacent flats after ornaments, dynamics and chords, editor offsets and round trip.');
// Practice timing is derived from all scheduled voices after repeats, including held pitches.
const rests=J.parse('@time 2/4\n1 - | 0 - | 0 0 | 0 - | 2 - | 0 - |');
const normal=P.schedule(rests.lines),quick=P.schedule(rests.lines,{shortRests:true});
assert.equal(normal.total,12);assert.equal(quick.total,8);
assert.equal(quick.events.find(e=>e.token===rests.notes[1]).start,4);
assert.deepEqual(Array.from(quick.writtenBars),[2,4,6,8]);
assert.equal(P.duration(rests.lines,{tempo:120,shortRests:true}),4);
assert.equal(quick.practiceClock.shorten(9),5);assert.equal(quick.practiceClock.expand(4),8);
assert.equal(quick.skipped.get(rests.lines[1].tokens.filter(t=>t.t==='rest')[1]).offset,4);
const grid=P.metronomeGrid(quick,{time:'auto',pattern:'quarter',accent:true});
assert.deepEqual(Array.from(grid,b=>b.index),[0,1,0,1,0,1,0,1]);
const ensemble=J.parse('@time 2/4\n[A] 0 - | 0 - | 0 - | 0 - |\n[B] 1 - | - - | 0 - | 0 - |');
assert.equal(P.schedule(ensemble.lines,{shortRests:true}).total,6);
assert.equal(P.schedule(J.parse('0 | X | 0 | <1 3> | 0 |').lines,{shortRests:true}).total,5);
assert.equal(P.schedule(J.parse('|: 0 - | 0 - | 5 - :|').lines,{shortRests:true}).total,8);
const held=P.schedule(J.parse('@time 2/4\n0!fermata - | 0!fermata - |\n@time 3/4\n1 - -').lines,{shortRests:true});
assert.ok(Math.abs(held.total-6.2)<1e-8);assert.equal(held.holds.length,1);
assert.equal(held.timeChanges.at(-1).at,2);
console.log('PASS: practice rest compression, ensemble sustain, repeats, metronome, fermata and seek mapping.');
// Three-slash tremolo subdivides sound only, including ties and resumed notes.
assert.equal(J.parse('1/!tremolob7/').notes[1].acc,-1);
const bow=J.parse("6'!tremolo - |");
bow.notes[0].midi=81;
assert.equal(J.serialize(bow.lines),"6'!tremolo - |");
assert.equal(J.markSelection('1 0 <1 3> |',0,11,'tremolo'),'1!tremolo 0 <1 3>!tremolo |');
assert.throws(()=>J.parse('0!tremolo'),/颤弓/);
assert.equal(P.schedule(bow.lines).events.length,1);
assert.equal(P.duration(bow.lines,{tempo:120}),1);
for(const startSeconds of [0,.5]){
 hits=[];P.play(bow.lines,{tempo:120,startSeconds},()=>{});
 assert.equal(hits.length,startSeconds?8:16);
 assert.ok(hits.every((h,i)=>h.node.buffer?.m===81&&Math.abs(h.time-hits[0].time-i/16)<1e-6));
 P.stop();
}
console.log('PASS: same-pitch tremolo strokes with sustained timing and mid-note seek.');
// Modified by AI on 2027-01-01 11:56:39
