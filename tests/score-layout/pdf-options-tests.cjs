const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const view=fs.readFileSync('web/score-view.js','utf8'),c=vm.createContext({window:{}});
vm.runInContext(fs.readFileSync('web/jianpu.js','utf8'),c);const J=c.window.Jianpu;
vm.runInContext(view.slice(view.indexOf('function reflowLines('),view.indexOf('function paginateStaffLines(')),c);
const original=J.parse("@title 连续导出\n@key 1=D\n@time 4/4\n@page 1\n(1 2) 3 4 |\n@page 2\n5 6 7 1' |\n@tempo 稍慢\n@page 3\n1 - - - |");
const controls={pdfMergeRests:{selected:true},pdfKey:{value:'orig'},pdfReflow:{selected:false},pdfMeasures:{selected:true},pdfInterval:{value:6},pdfBeats:{selected:true},pdfErhuKey:{selected:false},pdfErhu:{selected:true},erhuFinger:{selected:false},transKey:{value:'2'},transMode:{value:'keep'},conversionCaption:{textContent:'caption'}};
let optionsState;const annotations=new Map(original.notes.map(t=>[t,{finger:1}]));
c.$=id=>controls[id];c.pdfDlg={dataset:{n:'jp'},querySelector:s=>controls[s.slice(1)]};c.mergeRests=false;c.measureEvery=4;c.beatGuideOn=false;c.measureOn=false;c.lastConverted={source:original,lines:original.lines,keyLabel:'D'};c.F=l=>l.slice();c.KEY_NAMES={2:'D'};c.sheetTitle=()=> '连续导出';c.scoreParts=()=>original.parts;c.buildTransposed=()=>original.lines.slice();c.transAllLines=[];c.scoreDisplayOptions=()=>{optionsState=[c.measureOn,c.beatGuideOn,controls.erhuFinger.selected];return {measureEvery:c.measureEvery,mergeRests:c.mergeRests}};const editorMap=new Map();c.lastErhuMap=editorMap;c.erhuOpts=()=>{c.lastErhuMap=annotations;return {...c.scoreDisplayOptions(),annotations}};
vm.runInContext(view.slice(view.indexOf('function exportPdf(d){'),view.indexOf("$('printScore').onclick",view.indexOf('function exportPdf(d){'))),c);
const saved=J.serialize(original.lines),notes=Array.from(original.notes);
for(const n of ['jp','staff'])for(const key of ['orig','fixed','trans'])for(const reflow of [false,true]){
 c.pdfDlg.dataset.n=n;controls.pdfKey.value=key;controls.pdfReflow.selected=reflow;const printed=c.exportPdf(c.pdfDlg);
 assert.equal(printed.kind,n==='staff'?'staff':'jianpu');assert.equal(printed.lines.some(l=>l.kind==='page'),!reflow,`${n}/${key}: checkbox controls fixed pages`);
 assert.deepEqual(Array.from(printed.lines.filter(l=>l.kind==='music').flatMap(l=>l.tokens.filter(t=>t.t==='note'))),notes,'notes retain identity for fingering and measure maps');
 assert.ok(printed.lines.some(l=>l.kind==='meta'&&l.name==='tempo'),'section headings retained');assert.deepEqual(optionsState,[true,n==='jp',n==='jp'&&key!=='fixed']);assert.equal(printed.options.measureEvery,6);assert.equal(printed.options.mergeRests,true);assert.equal(c.mergeRests,false);assert.equal(c.measureEvery,4);assert.equal(c.beatGuideOn,false);assert.equal(c.lastErhuMap,editorMap);assert.equal(c.measureOn,false);assert.equal(controls.erhuFinger.selected,false);
 if(n==='jp'&&key==='orig')assert.equal(printed.options.annotations,annotations);
 assert.equal(J.serialize(original.lines),saved,'reflow only changes exported layout, never archive/source text');
}
// A page can also delimit two partial total-score systems with different visible parts.
const full=J.parse('@part A · 笛\n@part B · 胡\n@part C · 琴\n[A] 1 - |\n[B] 3 - |\n@page 2\n[C] 5 - |');
const flowing=c.reflowLines(full.lines);assert.ok(!flowing.some(l=>l.kind==='page'));
assert.equal(J.groupSystems(flowing).filter(b=>b.kind==='system').length,2,'page removal must not merge adjacent full-score systems');
console.log('PASS: PDF reflow toggle reaches all notation/key export routes; keeps notes, headings, fingering and source intact; full-score boundaries retained');
const preview=fs.readFileSync('web/score-print-preview.js','utf8');

assert.deepEqual(Array.from(J.measureBreaks([25,25,25,25,25,25,25],100)),[0,3,7]);
assert.deepEqual(Array.from(J.measureBreaks([20,150,20],100)),[0,1,2,3]);
const solo=J.parse('@part A · 胡\n[A] 1 2 |\n\n[A] 3 4 |\n@tempo rit.\n[A] 5 6 :|\n[A] |: 1 2 |');
const sourceText=J.serialize(solo.lines),flows=J.flowSolo(solo.lines).filter(l=>l.kind==='music');
assert.equal(flows.length,3,'regular bars can share a system across source rows, while tempo and repeat boundaries stay separate');
assert.equal(flows[0].tokens.filter(t=>t.t==='bar').length,2);
assert.equal(J.serialize(solo.lines),sourceText);
assert.equal(J.flowSolo(full.lines),full.lines,'never pool measures across ensemble voices');
// A short first ending changes meter for one bar and returns to 4/4 at the second ending.
const endingScore=J.parse([
 '@part A · 胡','@time 4/4','@page 1','@measure 34','[A] 0 - - - |','% rehearsal note','',
 '[A] 0 - - - | 0 - - - | [1. 1 2 3 4 | 4 3 2 1 |','@time 2/4',
 '[A] 1//2//3//4// 5//4//3//2// :|','@time 4/4','[A] [2. 1 2 3 4 |',
 '@page 2','[A] 0 - - - |','@measure 50','[A] 0 - - - |'
].join('\n'));
const endingText=J.serialize(endingScore.lines),numbers=J.numberMeasures(endingScore.lines);
const display=J.flowSolo(J.mergeRestMeasures(endingScore.lines,numbers));
const music=display.filter(l=>l.kind==='music');
assert.equal(music.length,3,'page and explicit measure number start new groups');
const sequence=music[0].tokens,rest=sequence.find(t=>t.multiRest);
assert.equal(rest.multiRest,3,'comments and blank source lines allow a continuous multirest');
assert.deepEqual(Array.from(J.measureTimeline(sequence),m=>J.measureLabel(m.events[0].token,numbers,1)),[34,37,38,39,40]);
assert.deepEqual(Array.from(sequence.filter(t=>['volta','meter'].includes(t.t)),t=>t.text),['1.','2/4','4/4','2.']);
assert.ok(sequence.some(t=>t.t==='bar'&&t.text===':|'));
assert.equal(J.measureTimeline(sequence)[3].events.length,8);
assert.equal(J.measureTimeline(sequence)[3].duration,2);
assert.equal(J.serialize(endingScore.lines),endingText);
const repeat=J.parse('[A] 1 | 2 | 3 |\n[A] |: 4 | 5 :|').lines;
const continuous=J.flowPreviewLines(repeat,true).find(l=>l.kind==='music');
assert.deepEqual(Array.from(J.measureTimeline(continuous.tokens),m=>m.events[0].token.degree),[1,2,3,4,5]);
assert.equal(continuous.tokens.filter(t=>t.text==='|:').length,1);
assert.deepEqual(Array.from(continuous.tokens.filter(t=>t.t==='bar'),t=>t.text),['|','|','|:','|',':|'],'opening repeat replaces the preceding plain barline when joined');
const introDouble=J.parse('[A] 0 0 0 0 | 0 0 0 0 |\n[A] 0 0 0 1 ||\n[A] 2 3 4 5 |');
const introFlow=J.flowSolo(J.mergeRestMeasures(introDouble.lines,J.numberMeasures(introDouble.lines))).filter(l=>l.kind==='music');
assert.equal(introFlow.length,1,'mid-piece double barline stays inline during continuous reflow');
assert.ok(introFlow[0].tokens.some(t=>t.t==='bar'&&t.text==='||'));
const ensemble=J.parse('[A] 1 | 2 |\n[B] 3 | 4 |\n\n[A] 5 |\n[B] 6 |\n@page 2\n[A] 7 |\n[B] 1 |').lines;
assert.deepEqual(Array.from(J.flowPreviewLines(ensemble).filter(l=>l.kind==='music'),l=>J.measureTimeline(l.tokens).length),[4,4]);
const modulated=J.parse('@key 1=F\n[A] 1 |\n[B] 3 |\n@page 2\n@key 1=F\n[A] 2 |\n[B] 4 |\n@key 1=G\n[A] 1 |\n[B] 3 |').lines;
const wrapped=J.flowPreviewLines(modulated);
assert.deepEqual(Array.from(wrapped.filter(l=>l.kind==='music'),l=>J.measureTimeline(l.tokens).length),[2,2,1,1]);
assert.deepEqual(Array.from(wrapped.filter(l=>l.name==='key'),l=>l.value),['F','G']);
assert.ok(modulated.some(l=>l.kind==='page'),'continuous preview keeps the original page structure intact');
vm.runInContext(preview.slice(preview.indexOf('function clearNumberTop('),preview.indexOf('function placePrintNumbers(')),c);
const slur={left:22,right:36,top:8,bottom:11},finger={left:18,right:28,top:20,bottom:24};
assert.equal(c.clearNumberTop(20,8,18,7,2,[slur,finger]),-1,'keep clearance when avoiding the finger also brings the number close to a slur');
assert.equal(c.clearNumberTop(40,8,18,7,2,[slur,finger]),18,'a marking elsewhere on the row does not raise the number');
assert.equal(c.clearNumberTop(20,8,12,6,2,[finger]),12,'exactly enough clearance does not move the number');
// Printing may independently request either erhu marking, including with no selected fingering voice.
vm.runInContext(fs.readFileSync('web/erhu-fingering.js','utf8'),c);
c.Jianpu=J;c.appearance={edition:"compact",names:false,rules:false};c.ErhuFingering=c.window.ErhuFingering;c.selectedErhuTuning=()=>[62,69];
controls.pdfMergeRests.selected=false;controls.pdfBeats.selected=false;controls.pdfMeasures.selected=false;controls.songKey={value:'2'};controls.scoreErhuKey={selected:false};
c.erhuFor=()=>controls.erhuFinger.selected?{map:annotations}:null;c.isStaff=v=>v==='staff';
vm.runInContext(view.slice(view.indexOf('function scoreDisplayOptions('),view.indexOf('window.scoreDisplayOptions=')),c);
vm.runInContext(view.slice(view.indexOf('function erhuOpts('),view.indexOf('function fillErhuParts(')),c);
c.pdfDlg.dataset.n='jp';controls.pdfKey.value='orig';
for(const tuning of [false,true])for(const fingering of [false,true]){
 controls.pdfErhuKey.selected=tuning;controls.pdfErhu.selected=fingering;
 const {options}=c.exportPdf(c.pdfDlg);
 assert.equal(options.engraving.systemSep,J.editions.compact.systemSep);
 assert.equal(options.engraving.names,false);assert.equal(options.engraving.rules,false);
 assert.equal(options.erhuKey?.(2),tuning?'（1，5）':undefined);
 assert.equal(options.annotations,fingering?annotations:undefined);
 assert.equal(controls.scoreErhuKey.selected,false);
}
// Modified by AI on 2026-12-25 10:00:00
