'use strict';
(() => {
const groups=[["吕 · 低音区", "呂（りょ）", [["筒音", null, [["1111111", ""]]], ["一", 0, [["1111110", ""]]], ["二×", 1, [["11111s0", "微开"]]], ["二", 2, [["1111100", ""]]], ["三×", 3, [["1111s00", "微开"], ["1111h00", "メリ"]]], ["三", 4, [["1111000", ""]]], ["四", 5, [["1110001", ""]]], ["五×", 6, [["11s0001", "微开"], ["1101111", "メリ · 替代"]]], ["五", 7, [["1100001", ""]]], ["六×", 8, [["1s00001", "微开"], ["1011110", "メリ · 替代"]]], ["六", 9, [["1000001", ""]]], ["七×", 10, [["s000001", "微开"], ["h000001", "メリ"]]], ["0", 10, [["1011111", "カリ"], ["0111100", "替代"]]], ["七", 11, [["0000001", ""], ["0111111", "替代"]]]]], ["甲 · 高音区", "甲（かん）", [["1", 0, [["1111110", ""], ["0111110", "替代"]]], ["2×", 1, [["11111s0", "微开"]]], ["2", 2, [["1111100", ""]]], ["3×", 3, [["1111s00", "微开"], ["1111h00", "メリ"]]], ["3", 4, [["1111000", ""]]], ["4", 5, [["1110001", ""]]], ["5×", 6, [["11s0001", "微开"], ["1101111", "大メリ · 替代"]]], ["5", 7, [["1100001", ""]]], ["6×", 8, [["1s00001", "微开"], ["1011110", "大メリ · 替代"]]], ["6", 9, [["1000001", ""]]], ["7×", 10, [["s000001", "微开"], ["h000001", "メリ"]]], ["0̇", 10, [["1011111", "カリ"], ["0100001", "カリ · 替代"]]], ["7", 11, [["0000001", ""], ["0111111", "替代"]]]]], ["大甲 · 更高音区", "大甲（だいかん）", [["8", null, [["0110001", ""], ["0111000", ""]]], ["2̇", null, [["1101100", "メリ"], ["1111100", ""], ["1111110", ""]]], ["3̇", null, [["1101000", ""], ["1001100", ""]]], ["4̇", null, [["1011110", ""], ["1011010", ""]]], ["5̇", null, [["0100100", ""]]]]]];

const ns='http://www.w3.org/2000/svg';
function element(name,attrs={}){const e=document.createElementNS(ns,name);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e;}
// split=true leaves a gap between the left-hand (3) and right-hand (4) holes, as in the table design.
function diagram(pattern,split=false){
 const svg=element('svg',{viewBox:split?'0 0 268 36':'0 0 252 36',class:'chart-holes','aria-hidden':'true'});
 if(split)svg.append(element('line',{x1:116,y1:6,x2:116,y2:30,stroke:'#D9DCE2','stroke-width':1.5}));
 [...pattern].forEach((state,i)=>{const x=18+i*36+(split&&i>=3?16:0);svg.append(element('circle',{cx:x,cy:18,r:11,fill:state==='1'?'#294459':'white',stroke:'#294459','stroke-width':1.6}));
 if(state==='s')svg.append(element('path',{d:`M ${x+3} 7.4 A 11 11 0 1 0 ${x+3} 28.6 Z`,fill:'#294459'}));
 if(state==='h')svg.append(element('path',{d:`M ${x-11} 18 A 11 11 0 0 1 ${x+11} 18 Z`,fill:'#294459'}));
 });return svg;
}
const TIPS=[[/カリ/,'カリ · 外转升音','把笛子略向外转，使音高升高。声音会更响、更粗犷。'],[/メリ/,'メリ · 内转降音','把笛子略向内转，使音高降低。声音会更轻、更含蓄；大メリ幅度更大。'],[/微开/,'微开 · 只开一点','手指横向稍移，让孔只开一点；也可纵向移开约一半并配合メリ。']];
const host=document.getElementById('fingeringGroups');
const tabs=document.createElement('md-outlined-segmented-button-set');tabs.className='material-tabs finger-regs';tabs.setAttribute('aria-label','音区');
const detail=document.createElement('aside');detail.className='finger-detail fingering-detail-card';detail.id='fingerDetail';detail.setAttribute('aria-live','polite');
const split=document.createElement('div');split.className='finger-split';host.before(split);split.append(host,detail);
// Keep the register tabs in the table and the pitch selector beside the guide.
const bar=document.createElement('div');bar.className='finger-bar';host.prepend(tabs);
const listenHon=document.createElement('app-option-select');listenHon.id='shinoAuditionHon';listenHon.setAttribute('aria-label','试听用篠笛本数');
for(let n=1;n<=12;n++)listenHon.add(new Option(n+' 本',n));
listenHon.value=document.getElementById('existingHon').value||'8';
const listen=document.createElement('label');listen.className='chart-audition-hon';
listen.append(document.createTextNode('试听本数'),listenHon);
listen.title='八本「一」按 C5，筒音按低小三度估算。';bar.append(listen);
const tuningRows=[];
listenHon.onchange=()=>{
 for(const [row,offset] of tuningRows)row.dataset.auditionMidi=String(64+Number(listenHon.value)+offset);
 if(current)detail.dataset.auditionMidi=current.closest('.chart-row').dataset.auditionMidi;
};
document.querySelector('#shinoChartView .chart-controls').prepend(bar);
const chartPanel=document.getElementById('fingeringPanel');
const chartHeader=chartPanel.querySelector('.chart-page-head');
function inlineDetails(){return getComputedStyle(chartHeader).getPropertyValue('--inline-fingering').trim()==='1'}
const sheets=new Map();
function sheetFor(card){
 let dialog=sheets.get(card);
 if(dialog)return dialog;
 dialog=document.createElement('dialog');
 dialog.className='sheet fingering-sheet';
 dialog.setAttribute('aria-label',card.getAttribute('aria-label')||'指法详情');
 card.before(dialog);dialog.append(card);sheets.set(card,dialog);
 dialog.addEventListener('close',()=>{
  if(dialog.open||!dialog.isConnected)return;
  FingeringAudio.stopIn(card);
  card.classList.remove('open');
 });
 return dialog;
}
function closeDetail(card,focus=true){
 FingeringAudio.stopIn(card);
 const dialog=sheets.get(card);
 if(dialog?.open)dialog.close();
 card.classList.remove('open');
 if(focus&&!inlineDetails())card._trigger?.focus({preventScroll:true});
}
function syncDetailPanes(){
 if(chartPanel.hidden||!inlineDetails())return;
 for(const [card,dialog] of sheets){
  const focused=card.contains(document.activeElement)?document.activeElement:null;
  if(dialog.open)dialog.close();
  dialog.before(card);dialog.remove();
  focused?.focus({preventScroll:true});
 }
 sheets.clear();
}
new ResizeObserver(()=>requestAnimationFrame(syncDetailPanes)).observe(chartPanel);
window.FingeringDetails={
 show(card,button,open=true){
  card._trigger=button;
  if(!open){closeDetail(card,false);return}
  if(!inlineDetails()){
   const dialog=sheetFor(card);
   if(!dialog.open){button.focus({preventScroll:true});dialog.showModal()}
  }
  card.classList.add('open');
 },
 close:closeDetail,
 closeAll(){for(const card of document.querySelectorAll('.fingering-detail-card.open'))closeDetail(card,false)}
};
const sections=[];let current=null;
function select(button,info,open=true){
 if(current){current.classList.remove('selected');current.setAttribute('aria-pressed','false')}
 current=button;button.classList.add('selected');button.setAttribute('aria-pressed','true');
 const {pattern,pitch,heading,label,technique}=info;
 detail.dataset.auditionMidi=button.closest('.chart-row').dataset.auditionMidi;
 detail.replaceChildren();
 const close=AppSheets.closeButton();close.classList.add('finger-detail-close','fingering-detail-close');close.onclick=()=>closeDetail(detail);
 const head=document.createElement('div');head.className='finger-detail-head';const big=document.createElement('strong');big.textContent=label;const meta=document.createElement('span');const reg=document.createElement('b');reg.textContent=heading;const tech=document.createElement('small');tech.textContent=technique||'基本指法';meta.append(reg,tech);head.append(big,meta,FingeringAudio.button(detail,heading+' '+label),close);
 const pic=document.createElement('div');pic.className='finger-detail-pic';const ends=document.createElement('div');ends.className='finger-detail-ends';ends.innerHTML='<span>吹口侧</span><span>笛尾</span>';const fingers=document.createElement('div');fingers.className='finger-detail-fingers';fingers.innerHTML='<span>左食</span><span>左中</span><span>左无</span><span>右食</span><span>右中</span><span>右无</span><span>右小</span>';pic.append(ends,diagram(pattern),fingers);
 detail.append(head,pic);
 const tip=TIPS.find(([re])=>re.test(technique||''));if(tip){const t=document.createElement('div');t.className='finger-tip';const b=document.createElement('b');b.textContent=tip[1];const p=document.createElement('span');p.textContent=tip[2];t.append(b,p);detail.append(t)}
 const note=document.createElement('p');note.className='subtle';note.textContent=label==='筒音'?'筒音为全按孔位，带入换算后按实际音高校准。':pitch===null?'大甲音区只带入孔位，需按实际吹出的音校准。':'谱号是日本篠笛记号；0 不是休止符，× 也不是中国简谱的升号。';detail.append(note);
 const go=document.createElement('md-filled-button');go.type='button';go.className='primary finger-go';go.textContent=pitch===null?'带入换算并校准':`用「${label}」作 1 去换算`;go.onclick=()=>{closeDetail(detail,false);applyChartFingering(pattern,pitch,`${heading} ${label}${technique?' · '+technique:''}`)};detail.append(go);
 FingeringDetails.show(detail,button,open);
}
groups.forEach(([heading,japanese,rows],gi)=>{
 const section=document.createElement('section');section.className='card fingering-group';section.hidden=gi!==0;
 const h=document.createElement('h2');h.textContent=heading;const jp=document.createElement('span');jp.className='subtle';jp.textContent=japanese;h.append(jp);section.append(h);
 for(const [label,pitch,variants] of rows){
 const row=document.createElement('div');row.className='chart-row';
 const name=document.createElement('strong');name.className='chart-note';name.textContent=label;row.append(name);
 const offset=pitch===null?(gi===2?24+({'8':0,'2̇':2,'3̇':4,'4̇':5,'5̇':7}[label]??0):-3):pitch+gi*12;
 tuningRows.push([row,offset]);
 const list=document.createElement('div');list.className='chart-variants';
 variants.forEach(([pattern,technique],index)=>{
 const button=document.createElement('button');button.className='chart-fingering';button.type='button';button.setAttribute('aria-pressed','false');
 const description=[...pattern].map((v,i)=>`${i+1}孔${{'1':'按住','0':'打开',s:'微开',h:'半开'}[v]}`).join('，');
 button.setAttribute('aria-label',`${heading} ${label}，第 ${index+1} 种指法，${description}${technique?'，'+technique:''}。查看详情`);
 button.append(diagram(pattern,true));const text=document.createElement('span');text.className='chart-technique';text.textContent=technique||(index?'替代指法':'');button.append(text);
 const info={pattern,pitch,heading,label,technique};
 button.onclick=()=>select(button,info);list.append(button);
 if(!section._first)section._first=()=>select(button,info,false);
 if(gi===0&&!current)queueMicrotask(()=>{if(!current)select(button,info,false)});
 });row.append(list,FingeringAudio.button(row,heading+' '+label,{midi:64+Number(listenHon.value)+offset}));section.append(row);
 }
 host.append(section);sections.push(section);
 const t=document.createElement('md-outlined-segmented-button');t.noCheckmark=true;t.selected=gi===0;t.setAttribute('label',['吕 · 低音','甲 · 高音','大甲'][gi]);t.setAttribute('aria-pressed',String(gi===0));
 t.onclick=()=>{sections.forEach((s,i)=>s.hidden=i!==gi);section._first();for(const b of tabs.children)b.setAttribute('aria-pressed',String(b===t))};tabs.append(t);
});
})();
// Modified by AI on 2026-12-29 10:48:09
