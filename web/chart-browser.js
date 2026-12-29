'use strict';
(() => {
 const NS='http://www.w3.org/2000/svg';
 const make=(tag,cls,text)=>{
  const el=document.createElement(tag);
  if(cls)el.className=cls;
  if(text!==undefined&&text!==null&&text!=='')el.textContent=text;
  return el;
 };
 const svg=(tag,attrs={},text)=>{
  const e=document.createElementNS(NS,tag);
  for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);
  if(text)e.textContent=text;
  return e;
 };
 const sixHoleDiagram=(pattern,cls)=>{
  const pic=svg('svg',{viewBox:'0 0 232 40',class:cls,'aria-hidden':'true'});
  pic.append(svg('line',{x1:116,y1:4,x2:116,y2:36,stroke:'var(--line)','stroke-dasharray':'3 3'}));
  [...pattern].forEach((v,i)=>{
   const x=20+i*36+(i>=3?12:0);
   pic.append(svg('circle',{cx:x,cy:20,r:11,fill:v==='1'?'currentColor':'none',stroke:'currentColor','stroke-width':1.7}));
   if(v==='h')pic.append(svg('path',{d:`M ${x-11} 20 A 11 11 0 0 0 ${x+11} 20 Z`,fill:'currentColor'}));
  });
  return pic;
 };
 const panel=document.getElementById('fingeringPanel');
 const help=document.getElementById('chartGuide');
 const guides=new Map();
 for(const view of panel.querySelectorAll(':scope > [id$="ChartView"]')){
  const dialog=make('dialog','sheet chart-settings');
  const body=make('div','sheet-body'),head=make('div','sheet-head');
  const title=document.getElementById(view.id.replace('View','Tab')).label+'指法说明';
  dialog.setAttribute('aria-label',title);
  const close=AppSheets.closeButton();
  close.onclick=()=>dialog.close();
  head.append(make('h2','',title),close);
  const guide=view.querySelector('.chart-reading');
  guide.querySelector('summary').remove();
  body.append(head,view.querySelector('.intro'),...guide.childNodes);
  guide.remove();
  const extra=view.querySelector('.dizi-guide,.chart-translation');
  if(extra)body.append(extra);
  dialog.append(body);
  view.append(dialog);
  guides.set(view,dialog);
 }
 help.onclick=()=>{
  for(const [view,dialog] of guides)if(!view.hidden){
   dialog.showModal();
   break;
  }
 };

 // Each row keeps its original pitch and audio target. Reuse the same detail
 // element when crossing the sheet / side-pane breakpoint.
 function create(host,label,registers,index=0){
  const split=make('div','finger-split'),table=make('div','chart-table');
  const detail=make('aside','finger-detail fingering-detail-card chart-preview');
  detail.setAttribute('aria-label',label+'指法详情');
  detail.setAttribute('aria-live','polite');
  host.before(split);split.append(table,detail);
  let current=null;
  const choices=new WeakMap();
  function choose(button,open){
   if(!button)return;
   current?.setAttribute('aria-pressed','false');
   current=button;
   button.setAttribute('aria-pressed','true');
   const {name,caption,draw,audio}=choices.get(button);
   const top=make('div','chart-preview-title'),title=make('div');
   title.append(make('strong','',name),make('small','',caption));
   const close=AppSheets.closeButton();
   close.classList.add('fingering-detail-close');
   close.onclick=()=>FingeringDetails.close(detail);
   FingeringAudio.stopIn(detail);
   const play=FingeringAudio.button(detail,name,audio);
   top.append(title,play,close);
   detail.replaceChildren(top,...draw());
   detail.scrollTop=0;
   FingeringDetails.show(detail,button,open);
  }
  const tabs=make('md-outlined-segmented-button-set','chart-registers');
  tabs.setAttribute('aria-label',label+'音区');
  function sync(selected){
   if(registers){
    Array.from(host.children).forEach((s,i)=>s.hidden=i!==index);
    Array.from(tabs.children).forEach((b,i)=>b.selected=i===index);
   }
   const first=Array.from(host.children).find(s=>!s.hidden);
   choose(selected||first?.querySelector('.chart-pattern'),false);
  }
  if(registers){
   registers.forEach((name,i)=>{
    const tab=make('md-outlined-segmented-button');
    tab.noCheckmark=true;tab.label=name;
    tab.onclick=()=>{if(index!==i){index=i;sync()}};
    tabs.append(tab);
   });
   table.append(tabs);
  }
  table.append(host);
  function select(button){
   if(!choices.has(button))return;
   if(registers)index=Array.from(host.children).indexOf(button.closest('.fingering-group'));
   sync(button);
  }
  return {split,sync,select,get current(){return current},pattern({name,caption,description,diagram,draw,audio,hint}){
   const button=make('button','chart-pattern');
   button.type='button';
   button.setAttribute('aria-pressed','false');
   button.setAttribute('aria-label',[name,caption,description,'查看详情'].filter(Boolean).join('，'));
   button.append(diagram);
   if(hint)button.append(make('span','chart-hint',hint));
   choices.set(button,{name,caption,draw,audio});
   button.onclick=()=>choose(button,true);
   return button;
  }};
 }
 window.ChartBrowser={create,el:make,svg,sixHoleDiagram};
})();
// Modified by AI on 2026-12-29 11:10:00
