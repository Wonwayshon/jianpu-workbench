'use strict';
// Six-hole tin whistle chart. Data: The Woodwind Fingering Guide, tin whistle in D (D4–C7), tin-whistle entries only.
// Patterns list holes from the mouthpiece down: 1 closed, 0 open, h half-covered.
(() => {
const D_CHART=[
 [62,[['111111','']]],
 [63,[['11111h','半孔']]],
 [64,[['111110','']]],
 [65,[['1111h0','半孔']]],
 [66,[['111100','']]],
 [67,[['111000','']]],
 [68,[['11h000','半孔']]],
 [69,[['110000','']]],
 [70,[['1h0000','半孔']]],
 [71,[['100000','']]],
 [72,[['h00000','半孔'],['011000','叉指；锥形管哨笛更准']]],
 [73,[['000000',''],['000001','按住第 6 孔，持笛更稳']]],
 [74,[['011111','稍加气息吹高八度']]],
 [75,[['11111h','半孔，加气息']]],
 [76,[['111110','']]],
 [77,[['1111h0','半孔']]],
 [78,[['111100','']]],
 [79,[['111000','']]],
 [80,[['11h000','半孔']]],
 [81,[['110000','']]],
 [82,[['1h0000','半孔']]],
 [83,[['100000','']]],
 [84,[['h00000','半孔']]],
 [85,[['000000',''],['000001','按住第 6 孔，持笛更稳']]],
 [86,[['011111','第三八度']]],
 [88,[['111110','较难，不要用力过猛']]],
 [89,[['1111h1','较难']]],
 [90,[['111101','比 F 容易发音']]],
 [91,[['111001','多数哨笛可用']]],
 [92,[['11h001','偶尔作经过音']]],
 [93,[['110001','部分哨笛音准、响应较好'],['110011','部分哨笛音准、响应较好']]],
 [94,[['010100','通常偏低，声音可能发闷']]],
 [95,[['101010','通常偏高，可能超过四分之一音']]],
 [96,[['101011','需要很大气息']]],
];
const KEYS=[['D','D 调（最常见）',0],['C','C 调',-2],['Bb','B♭ 调',-4],['Eb','E♭ 调',1],['F','F 调',3],['G','G 调',5],['A','A 调',-5],['lowD','低音 D 调',-12]];
const NAMES=['C','C♯','D','E♭','E','F','F♯','G','G♯','A','B♭','B'];
const DEGREES=['1','♭2','2','♭3','3','4','♯4','5','♭6','6','♭7','7'];
const $=id=>document.getElementById(id);
const {el,sixHoleDiagram}=window.ChartBrowser;
// Show the bore from mouthpiece to foot, just like the dizi rows.
const diagram=pattern=>sixHoleDiagram(pattern,'whistle-holes');
function detail(pattern,breath){
 const pic=el('div','dizi-detail-pic'),ends=el('div','dizi-ends'),fingers=el('div','dizi-fingers');
 ends.append(el('span','','吹口侧'),el('span','','笛尾'));
 for(const name of ['左食','左中','左无','右食','右中','右无'])fingers.append(el('span','',name));
 pic.append(ends,diagram(pattern),fingers);
 return [pic,el('p','subtle',describe(pattern)),el('p','dizi-breath',breath)];
}
function describe(p){return [...p].map((v,i)=>`${i+1}孔${v==='1'?'按住':v==='h'?'半按':'打开'}`).join('，')}
// Numbered notation relative to the whistle's key, with octave dots from its lowest octave.
function jianpu(rel){
 const box=el('span','jp-group'),deg=DEGREES[((rel%12)+12)%12],oct=Math.floor(rel/12);
 const part=el('span','jp');if(deg.length>1)part.append(el('span','jp-acc',deg[0]));
 const d=el('span','jp-digit',deg.slice(-1));if(oct>0){const dots=el('span','jp-dots up');for(let i=0;i<oct;i++)dots.append(el('i',null,'•'));d.append(dots)}
 part.append(d);box.append(part);return box;
}
const browser=ChartBrowser.create($('whistleGroups'),'哨笛',['第一八度','第二八度','第三八度']);
function render(){
 const key=KEYS.find(k=>k[0]===$('whistleKey').value)||KEYS[0],shift=key[2],host=$('whistleGroups');host.replaceChildren();
 const tonicName=NAMES[((62+shift)%12+12)%12];
 $('whistleNote').textContent=`筒音 ${tonicName}${Math.floor((62+shift)/12)-1} · 1 = ${tonicName}`;
 for(const [title,lo,hi,breath] of [['第一八度',62,73,'轻吹，保持气流平稳。'],['第二八度',74,85,'加快气流，吹高八度。'],['第三八度',86,96,'高音区的响应因笛而异，请用调音器确认。']]){
  const card=el('section','card fingering-group');card.append(el('h2',null,title));
  for(const [midi,list] of D_CHART){
   if(midi<lo||midi>hi)continue;
   const real=midi+shift,row=el('div','flute-row'),head=el('div','flute-note');
   const name=NAMES[real%12]+(Math.floor(real/12)-1);
   head.append(jianpu(midi-62),el('small',null,name));
   const figs=el('div','chart-variants');
   list.forEach(([pattern,note],i)=>figs.append(browser.pattern({
    name,caption:title+' · '+(note||(i?'替代指法':'基本指法')),description:describe(pattern),
    diagram:diagram(pattern),draw:()=>detail(pattern,breath),hint:note,
    audio:{midi:real,timbre:'whistle'}
   })));
   row.append(head,figs,FingeringAudio.button(row,name,{midi:real,timbre:'whistle'}));card.append(row);
  }
  host.append(card);
 }
 browser.sync();
}
for(const [value,label] of KEYS){
 const option=new Option(label,value);
 option.dataset.display=label.split('（')[0];
 $('whistleKey').add(option);
}
try{$('whistleKey').value=localStorage.getItem('flute.whistleKey')||'D'}catch{}
$('whistleKey').onchange=()=>{try{localStorage.setItem('flute.whistleKey',$('whistleKey').value)}catch{}render()};
render();
})();
// Modified by AI on 2026-12-29 10:48:09
