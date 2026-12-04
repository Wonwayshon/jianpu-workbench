'use strict';
(() => {
const ns = 'http://www.w3.org/2000/svg';
// Imperial City 12-hole Alto C. In order: L ring/middle/index/pinky, R index/middle/ring/pinky,
// L/R thumb, L/R sub-hole. There is one pattern per semitone, A4 through F6.
const patterns = [
 '111111111111', '111111111110', '111111111101',
 '111111111100', '111111101101', '111111101100', '111111011100', '111111001100',
 '111110001100', '111100101100', '111100001100', '011100101100', '011100001100',
 '001100101100', '001100001100',
 '000100001100', '000100100100', '000100000100', '000100100000', '000100000000', '000000000000'
];
const main = [
 ['左无名指',63], ['左中指',88], ['左食指',113], ['左小指',38],
 ['右食指',183], ['右中指',208], ['右无名指',233], ['右小指',258]
].map(([label,x]) => ({label,x,y:26,r:7}));
const holes = [...main, {label:'左拇指',x:63,y:53,r:7}, {label:'右拇指',x:233,y:53,r:7},
 {label:'左副孔',x:88,y:43,r:4}, {label:'右副孔',x:208,y:43,r:4}];
const names = ['C','D♭','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
const degrees = ['1','♭2','2','♭3','3','4','♯4','5','♭6','6','♭7','7'];
const node = (tag, cls, value) => {
 const result = document.createElement(tag);
 if (cls) result.className = cls;
 if (value !== undefined) result.textContent = value;
 return result;
};
function svg(tag, attrs, value) {
 const result = document.createElementNS(ns, tag);
 for (const [key,val] of Object.entries(attrs)) result.setAttribute(key,val);
 if (value) result.textContent = value;
 return result;
}
function picture(pattern, legend = false) {
 const result = svg('svg',{viewBox:legend?'0 -11 296 94':'0 14 296 51',class:'ocarina-holes'});
 result.setAttribute('role','img');
 const down = holes.filter((_,i)=>pattern[i]==='1').map(hole=>hole.label);
 result.setAttribute('aria-label',legend?'陶笛孔位，左手在左，右手在右':down.length?'按住 '+down.join('、'):'全部打开');
 result.append(svg('path',{d:'M148 15v47',class:'ocarina-divider'}));
 for (const [index,{label,x,y,r}] of holes.entries()) {
  result.append(svg('circle',{cx:x,cy:y,r,class:pattern[index]==='1'?'closed':'open'}));
  if (legend) {
   const short = index < 8 ? label.slice(1,2) : index < 10 ? '拇指' : '副孔';
   const top = index < 8;
   result.append(svg('text',{x: index>=10?x+(index===10?16:-16):x,y:top?13:index<10?74:46},short));
  }
 }
 if (legend) {
  result.append(svg('text',{x:75,y:-2,class:'ocarina-hand'},'左手'),svg('text',{x:221,y:-2,class:'ocarina-hand'},'右手'));
 }
 return result;
}
function scoreLabel(midi) {
 const degree = degrees[midi%12], octave = Math.floor(midi/12)-6;
 const wrapper = node('span','jp'), digit = node('span','jp-digit',degree.slice(-1));
 if (degree.length > 1) wrapper.append(node('span','jp-acc',degree[0]));
 if (octave) {
  const dot = node('span',`jp-dots ${octave<0?'down':'up'}`);
  dot.append(node('i',null,'•'));digit.append(dot);
 }
 wrapper.append(digit);return wrapper;
}
document.getElementById('ocarinaLegend').append(picture('000000000000',true));
const host = document.getElementById('ocarinaGroups');
for (const [title, range, start, end] of [['低音区','A4–B4',69,71],['中音区','C5–B5',72,83],['高音区','C6–F6',84,89]]) {
 const card = node('section','card fingering-group');
 const heading = node('h2',null,title);
 heading.append(node('span','subtle',range));
 const rows = node('div','ocarina-rows');
 card.append(heading,rows);
 for (let midi=start; midi<=end; midi++) {
  const row = node('div','flute-row ocarina-row');
  const label = node('div','flute-note');
  const pitch=names[midi%12]+(Math.floor(midi/12)-1);
  label.append(scoreLabel(midi),node('small',null,pitch));
  FingeringAudio.label(row,midi,label,'ocarina');
  row.append(label,picture(patterns[midi-69]),FingeringAudio.button(row,pitch));
  rows.append(row);
 }
 host.append(card);
}
})();
// Modified by AI on 2026-12-04 17:27:52
