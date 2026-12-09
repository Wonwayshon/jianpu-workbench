'use strict';
(() => {
const names=['instrument','score','practice','fingering','metronome','tuner','scoreSend','erhu','imagePdf','pdf','settings'];
const tools=['instrument','practice','fingering','metronome','tuner','scoreSend','erhu','imagePdf'];
const desktop=window.matchMedia('(min-width:900px)');
const $=id=>document.getElementById(id);
const mainTabs=()=>Array.from(document.querySelectorAll('nav[aria-label="工具"] [data-destination]'));
const toolTabs=()=>Array.from(document.querySelectorAll('.tool-subtabs [data-tool]'));
const navigationSelector='nav[aria-label="工具"],.tool-subtabs';
let lastTool='instrument',initialized=false,lastFocus=null;
function revealTool(strip) {
 if(strip.hidden || !(strip.scrollWidth > strip.clientWidth))return;
 const tab=strip.querySelector(':is([aria-selected="true"],[data-aria-selected="true"])');
 if(!tab)return;
 const item=tab.getBoundingClientRect(), bounds=strip.getBoundingClientRect();
 if(item.left<bounds.left)strip.scrollLeft+=item.left-bounds.left-8;
 else if(item.right>bounds.right)strip.scrollLeft+=item.right-bounds.right+8;
}
function sync(){
 const name=document.body.dataset.tab||'instrument',tool=tools.includes(name);
 const compact=!desktop.matches||document.body.classList.contains('nav-collapsed');
 const bar=$('compactNavigation'),drawer=$('mainDrawer');
 drawer.hidden=compact;
 $('settingsTab').hidden=compact;
 bar.hidden=!compact;
 const compactTabs=Array.from(bar.children);
 const compactIndex=compactTabs.findIndex(b=>b.dataset.destination===(tool?'tools':name));
 if(bar.activeIndex!==compactIndex)bar.activeIndex=compactIndex;
 const selected=compact?compactTabs[compactIndex]:$(name+'Tab');
 for(const b of mainTabs()){
  const on=b===selected;if(b.getAttribute('aria-selected')!==String(on))b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1;
 }
 $('toolsTab').setAttribute('aria-controls',lastTool+'Panel');
 const sub=document.querySelector('.tool-subtabs');sub.hidden=!(compact&&tool);
 for(const b of toolTabs()){
  const on=b.dataset.tool===name;if(b.getAttribute('aria-selected')!==String(on))b.setAttribute('aria-selected',String(on));b.tabIndex=on&&!sub.hidden?0:-1;
 }
 revealTool(sub);
 // Collapsing or resizing can hide the focused navigation item. Keep focus on a usable tab.
 const active=document.activeElement;
 const focus=active?.closest?.(navigationSelector)?active:active===document.body?lastFocus:null;
 if(focus&&!focus.getClientRects().length)selected?.focus();
}
function showTab(name){
 if(!names.includes(name))return;
 if(document.body.dataset.tab!==name)window.AppControls?.closeMenu();
 for(const n of names){const panel=$(n+'Panel');if(panel.hidden!==(n!==name))panel.hidden=n!==name}
 if(tools.includes(name))lastTool=name;
 document.body.dataset.tab=name;sync();window.scrollTo(0,0);
}
function move(event,buttons){
 if(event.ctrlKey||event.metaKey||event.altKey)return;
 if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
 const visible=buttons.filter(b=>b.getClientRects().length),index=visible.indexOf(event.currentTarget);
 if(index<0||!visible.length)return;
 event.preventDefault();event.stopPropagation?.();
 const offset=['ArrowLeft','ArrowUp'].includes(event.key)?-1:1;
 const next=event.key==='Home'?visible[0]:event.key==='End'?visible.at(-1):visible[(index+offset+visible.length)%visible.length];
 next.click();next.focus();
}
function init(){
 if(initialized)return;initialized=true;
 for(const name of names)$(name+'Tab').onclick=()=>showTab(name);
 for(const b of $('compactNavigation').children){
  if(b.dataset.destination!=='tools')b.onclick=()=>$(b.dataset.destination+'Tab').click();
 }
 $('toolsTab').onclick=()=>showTab(lastTool);
 for(const b of mainTabs())b.onkeydown=e=>move(e,mainTabs());
 for(const b of toolTabs()){
  b.onclick=()=>showTab(b.dataset.tool);b.onkeydown=e=>move(e,toolTabs());
 }
 // CSS can blur a disappearing button before the media-query change event runs.
 document.addEventListener('focusin',event=>{
  if(event.target===document.body||event.target===document.documentElement)return;
  lastFocus=event.target.closest?.(navigationSelector)?event.target:null;
 });
 document.addEventListener('pointerdown',event=>{if(!event.target.closest?.(navigationSelector))lastFocus=null});
 const strip=document.querySelector('.tool-subtabs');
 if(window.ResizeObserver)new ResizeObserver(()=>revealTool(strip)).observe(strip);
 desktop.addEventListener('change',sync);sync();
}
window.AppNavigation={names,init,sync};window.showTab=showTab;
})();
// Modified by AI on 2026-12-09 23:38:59
