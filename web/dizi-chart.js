'use strict';
// Six-hole Chinese dizi: holes run from the blowing end to the foot, not traditional hole numbers.
// Factual fingerings checked against https://xdz.ilaozhu.com/37.html, /38.html and /133.html.
// 1 = closed, 0 = open, h = half-covered. Registers are relative jianpu octaves.
(() => {
const $=id=>document.getElementById(id);
const SCALE=[0,2,4,5,7,9,11];
const KEYS=['C','D♭','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
// High fa: Eight Tones and Learn Dizi teach the first fingering. Mun-Thye Mak's D qudi
// chart documents the other full-hole fork. Partial tail closure is a player adjustment.
const HIGH_FA=['011110','010111','01111h','h00000'];
const CHARTS={
 '5':[
  [[5,['111111']],[6,['111110']],[7,['111100']]],
  [[1,['111000']],[2,['110000']],[3,['100000']],[4,['011000','h00000']],[5,['011111','111111']],[6,['111110']],[7,['111100']]],
  [[1,['111000']],[2,['110000']],[3,['100000']],[4,HIGH_FA],[5,['011111','011000']],[6,['110110']]]
 ],
 '2':[
  [[2,['111111']],[3,['111110']],[4,['1111h0','111101']],[5,['111000']],[6,['110000']],[7,['100000']]],
  [[1,['011000','h00000']],[2,['011111','111111']],[3,['111110']],[4,['1111h0','111101']],[5,['111000']],[6,['110000']],[7,['100000']]],
  [[1,HIGH_FA],[2,['011111','011000']],[3,['110110']]]
 ],
 '1':[
  [[1,['111111']],[2,['111110']],[3,['111100']],[4,['111000']],[5,['110000']],[6,['100000']],[7,['000000']]],
  [[1,['111111','011111']],[2,['111110']],[3,['111100']],[4,['111000']],[5,['110000']],[6,['100000']],[7,['000000']]],
  [[1,['011111','011000']],[2,['110110']]]
 ]
};
const REGISTERS=['低音','中音','高音'];
const HANDS=['左食','左中','左无','右食','右中','右无'];
let register=1,selected=null;
function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
function svg(tag,attrs){const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e}
function diagram(pattern){
 const pic=svg('svg',{viewBox:'0 0 232 40',class:'dizi-holes','aria-hidden':'true'});
 pic.append(svg('line',{x1:116,y1:4,x2:116,y2:36,stroke:'var(--line)','stroke-dasharray':'3 3'}));
 [...pattern].forEach((v,i)=>{
  const x=20+i*36+(i>=3?12:0);
  pic.append(svg('circle',{cx:x,cy:20,r:11,fill:v==='1'?'currentColor':'none',stroke:'currentColor','stroke-width':1.7}));
  if(v==='h')pic.append(svg('path',{d:`M ${x-11} 20 A 11 11 0 0 0 ${x+11} 20 Z`,fill:'currentColor'}));
 });return pic;
}
function note(degree,oct){
 const box=el('span','dizi-note'),digit=el('span','dizi-digit',String(degree));box.append(digit);
 if(oct!==0){const dot=el('i','dizi-dot '+(oct>0?'up':'down'),'•');digit.append(dot)}
 return box;
}
function mode(){return $('diziMode').value}
function tonic(){return (Number($('diziChartKey').value)+7-SCALE[Number(mode())-1]+12)%12}
function pitch(degree){
 const letters='CDEFGAB',naturals=[0,2,4,5,7,9,11];
 const letter=(letters.indexOf(KEYS[tonic()][0])+degree-1)%7;
 const alteration=((tonic()+SCALE[degree-1]-naturals[letter]+18)%12)-6;
 return letters[letter]+(alteration>0?'♯'.repeat(alteration):'♭'.repeat(-alteration));
}
function describe(pattern){return [...pattern].map((v,i)=>`${HANDS[i]}${v==='1'?'按住':v==='h'?'半孔':'打开'}`).join('，')}
function technique(pattern){
 if(pattern==='01111h')return '偏高时微盖尾孔';
 if(pattern==='h00000')return '吹口侧首孔半开';
 return pattern.includes('h')?'半孔':pattern.startsWith('0')&&pattern.includes('1')?'叉指':'基本指法';
}
function select(button,degree,pattern,index,open=true){
 if(selected){selected.classList.remove('selected');selected.setAttribute('aria-pressed','false')}
 selected=button;button.classList.add('selected');button.setAttribute('aria-pressed','true');
 const detail=$('diziDetail');detail.replaceChildren();
 const close=AppSheets.closeButton();close.classList.add('dizi-detail-close','fingering-detail-close');close.onclick=()=>FingeringDetails.close(detail);
 const head=el('div','dizi-detail-head');head.append(note(degree,register-1),el('strong',null,`${REGISTERS[register]} ${degree} · ${pitch(degree)}`),FingeringAudio.button(button.closest('.dizi-row'),REGISTERS[register]+' '+pitch(degree)),close);detail.append(head);
 detail.append(el('p','subtle',`筒音作 ${mode()} · ${index?'替代指法 · ':''}${technique(pattern)}`));
 const pic=el('div','dizi-detail-pic');const ends=el('div','dizi-ends');ends.append(el('span',null,'吹口侧'),el('span',null,'笛尾'));
 const fingers=el('div','dizi-fingers');for(const hand of HANDS)fingers.append(el('span',null,hand));pic.append(ends,diagram(pattern),fingers);detail.append(pic);
 detail.append(el('p','subtle',describe(pattern)+'。'));
 const tong=Number(mode()),isOverblown=register===2||(register===1&&degree>=tong);
 detail.append(el('p','dizi-breath',isOverblown?'超吹音：收束口风、提高气流速度，配合所示高音指法。':'平吹音：口风放松，保持气流稳定。'));
 const highFa=register===2&&((mode()==='5'&&degree===4)||(mode()==='2'&&degree===1));
 if(highFa)detail.append(el('p','subtle','各支笛子的叉指音准不同。原指法偏高时，可试另一种叉指，或用右手无名指微盖尾孔，边吹边调开度。'));
 else detail.append(el('p','subtle','同一孔位可因气息不同发出不同八度；半孔开度、叉指音准请用调音器确认。'));
 FingeringDetails.show(detail,button,open);
}
function render(){
 selected=null;
 const key=KEYS[Number($('diziChartKey').value)];
 $('diziSummary').textContent=`${key} 调竹笛 · 筒音作 ${mode()} → 乐曲 1=${KEYS[tonic()]}。笛身调名按上三孔按住时的音名标注，切换筒音会改变简谱的调名。`;
 const host=$('diziRows');host.replaceChildren();
 const heading=el('div','dizi-table-head');heading.append(el('span',null,'简谱 / 音名'),el('span',null,'左手 食 中 无 ｜ 右手 食 中 无'));host.append(heading);
 for(const [degree,patterns] of CHARTS[mode()][register]){
  const row=el('div','dizi-row'),label=el('div','dizi-row-note');label.append(note(degree,register-1),el('small',null,pitch(degree)));row.append(label);
  const midi=67+Number($('diziChartKey').value)-SCALE[Number(mode())-1]+SCALE[degree-1]+12*register;
  FingeringAudio.label(row,midi,label,'flute');
  const variants=el('div','dizi-variants');patterns.forEach((pattern,index)=>{
   const button=el('button','dizi-fingering');button.type='button';button.setAttribute('aria-pressed','false');
   button.setAttribute('aria-label',`${REGISTERS[register]} ${degree}，${pitch(degree)}，${index?'替代指法':'常用指法'}：${describe(pattern)}。查看详情`);
   button.dataset.pattern=pattern;button.dataset.degree=String(degree);
   button.append(diagram(pattern),el('span','dizi-technique',(index?'替代 · ':'')+technique(pattern)));
   button.onclick=event=>FingeringAudio.detail(event,()=>select(button,degree,pattern,index));variants.append(button);
  });row.append(variants);host.append(row);
 }
 const first=host.querySelector('button');if(first)select(first,Number(first.dataset.degree),first.dataset.pattern,0,false);
}
for(const [value,label] of KEYS.entries())$('diziChartKey').add(new Option(label+' 调',String(value)));
try{
 const saved=JSON.parse(localStorage.getItem('flute.diziChart')||'null');
 $('diziChartKey').value=String(Number.isInteger(saved?.key)&&saved.key>=0&&saved.key<12?saved.key:2);
 $('diziMode').value=Object.hasOwn(CHARTS,saved?.mode)?saved.mode:'5';
}catch{$('diziChartKey').value='2';$('diziMode').value='5'}
for(const id of ['diziChartKey','diziMode'])$(id).onchange=()=>{try{localStorage.setItem('flute.diziChart',JSON.stringify({key:Number($('diziChartKey').value),mode:mode()}))}catch{}render()};
for(const [i,label] of REGISTERS.entries()){
 const button=el('md-outlined-segmented-button');button.noCheckmark=true;button.setAttribute('label',label+'区');button.selected=i===register;button.setAttribute('aria-pressed',String(i===register));
 button.onclick=()=>{register=i;for(const b of $('diziRegisters').children)b.setAttribute('aria-pressed',String(b===button));render()};$('diziRegisters').append(button);
}
render();
})();
// Modified by AI on 2026-12-10 00:07:18
