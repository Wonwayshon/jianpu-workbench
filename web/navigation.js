'use strict';
(() => {
const names=['instrument','score','practice','fingering','metronome','tuner','scoreSend','erhu','imagePdf','pdf','concert','settings'];
const primaryNames=['score','pdf','concert'];
const tools=['instrument','practice','fingering','metronome','tuner','scoreSend','erhu','imagePdf'];
const toggleable=[...primaryNames,...tools];
const labels={score:'转谱',pdf:'谱库',concert:'演出计划',instrument:'调性换算',practice:'识谱练习',fingering:'指法表',metronome:'节拍器',tuner:'调音器',scoreSend:'曲谱发送',erhu:'二胡定弦',imagePdf:'PDF 编辑'};
const HIDDEN_KEY='flute.hiddenNav',DAV_KEY='flute.webdav.v1',storageNames=['pdf','concert'];
function hasWebDav(){
 try{const c=JSON.parse(localStorage.getItem(DAV_KEY)||'{}');return !!(c.url&&c.user)}catch{return false}
}
const isBrowserToolbox=()=>window.Platform?.kind==='browser'&&!hasWebDav();
// A permanent drawer needs space beside the score and enough height for its destinations.
const drawerSpace=window.matchMedia('(min-width:1200px) and (min-height:600px)');
const $=id=>document.getElementById(id);
const mainTabs=()=>Array.from(document.querySelectorAll('nav[aria-label="工具"] [data-destination]'));
const toolTabs=()=>Array.from(document.querySelectorAll('.tool-subtabs [data-tool]'));
const navigationSelector='nav[aria-label="工具"],.tool-subtabs';
let lastTool='instrument',initialized=false,lastFocus=null;
function readHidden(){
 try{
  const raw=JSON.parse(localStorage.getItem(HIDDEN_KEY)||'[]');
  return new Set(Array.isArray(raw)?raw.filter(id=>toggleable.includes(id)):[]);
 }catch{return new Set()}
}
let hiddenSet=readHidden();
const visibleTools=()=>tools.filter(id=>!hiddenSet.has(id));
function saveHidden(){
 try{
  const list=toggleable.filter(id=>hiddenSet.has(id));
  if(list.length)localStorage.setItem(HIDDEN_KEY,JSON.stringify(list));
  else localStorage.removeItem(HIDDEN_KEY);
 }catch{}
}
function applyVisibility(){
 const toolbox=isBrowserToolbox();
 document.body.classList?.toggle?.('browser-toolbox',toolbox);
 const shownTools=visibleTools();
 if(shownTools.length&&hiddenSet.has(lastTool))lastTool=shownTools[0];
 for(const id of primaryNames){
  const hide=hiddenSet.has(id)||(toolbox&&storageNames.includes(id));
  const tab=$(id+'Tab');if(tab)tab.hidden=hide;
  const compact=$('compact'+id[0].toUpperCase()+id.slice(1)+'Tab');if(compact)compact.hidden=hide;
 }
 for(const id of tools){
  const hide=hiddenSet.has(id);
  const tab=$(id+'Tab');if(tab)tab.hidden=hide;
 }
 const group=$('navToolsGroup');if(group)group.hidden=!shownTools.length;
 const toolsBtn=$('toolsTab');if(toolsBtn)toolsBtn.hidden=!shownTools.length;
 for(const tab of toolTabs())tab.hidden=hiddenSet.has(tab.dataset.tool);
 const dir=$('toolDirectoryList');
 if(dir)for(const item of dir.children)item.hidden=hiddenSet.has(item.dataset.tool);
 const choose=$('chooseTool');if(choose)choose.hidden=shownTools.length<=1;
 const available=toolbox?toggleable.filter(id=>!storageNames.includes(id)):toggleable;
 const shownCount=available.filter(id=>!hiddenSet.has(id)).length;
 const reset=$('navPrefsReset');if(reset)reset.disabled=!available.some(id=>hiddenSet.has(id));
 const count=$('navPrefsCount');if(count)count.textContent=`已显示 ${shownCount} / ${available.length}`;
 for(const box of [$('navPrefsPrimary'),$('navPrefsTools')]){
  if(!box)continue;
  for(const tile of box.querySelectorAll('[data-nav-item]')){
   const locked=toolbox&&storageNames.includes(tile.dataset.navItem);
   tile.hidden=locked;
   tile.setAttribute('aria-checked',String(!hiddenSet.has(tile.dataset.navItem)&&!locked));
  }
 }
}
function setItemVisible(id,visible){
 if(!toggleable.includes(id))return;
 if(visible)hiddenSet.delete(id);else hiddenSet.add(id);
 saveHidden();sync();
}
function resetVisible(){
 if(!hiddenSet.size)return;
 hiddenSet.clear();saveHidden();sync();
}
function mountNavPrefs(){
 const primaryBox=$('navPrefsPrimary'),toolsBox=$('navPrefsTools');
 if(!primaryBox||!toolsBox)return;
 const fill=(host,ids)=>{
  host.replaceChildren(...ids.map(id=>{
   const tile=document.createElement('button');
   tile.type='button';tile.className='nav-pref-tile';tile.setAttribute('role','switch');
   tile.dataset.navItem=id;tile.setAttribute('aria-checked',String(!hiddenSet.has(id)));
   const ripple=document.createElement('md-ripple');
   const iconWrap=document.createElement('span');iconWrap.className='nav-pref-icon';iconWrap.setAttribute('aria-hidden','true');
   const srcSvg=$(id+'Tab')?.querySelector('svg');
   if(srcSvg){const svg=srcSvg.cloneNode(true);svg.removeAttribute('slot');iconWrap.append(svg)}
   const name=document.createElement('span');name.className='nav-pref-name';name.textContent=labels[id]||id;
   const check=document.createElement('span');check.className='nav-pref-state';check.setAttribute('aria-hidden','true');
   check.innerHTML='<svg viewBox="0 0 24 24"><path d="M5 13l4 4L19 7"/></svg>';
   tile.append(ripple,iconWrap,name,check);
   tile.onclick=()=>setItemVisible(id,hiddenSet.has(id));
   return tile;
  }));
 };
 fill(primaryBox,primaryNames);fill(toolsBox,tools);
 const reset=$('navPrefsReset');if(reset)reset.onclick=resetVisible;
}
function revealTool(strip) {
 if(strip.hidden || !(strip.scrollWidth > strip.clientWidth))return;
 const tab=strip.querySelector(':is([aria-selected="true"],[data-aria-selected="true"])');
 if(!tab)return;
 const item=tab.getBoundingClientRect(), bounds=strip.getBoundingClientRect();
 if(item.left<bounds.left)strip.scrollLeft+=item.left-bounds.left-8;
 else if(item.right>bounds.right)strip.scrollLeft+=item.right-bounds.right+8;
}
function sync(){
 applyVisibility();
 const name=document.body.dataset.tab||'instrument',tool=tools.includes(name);
 const compact=!drawerSpace.matches||document.body.classList.contains('nav-collapsed');
 const bar=$('compactNavigation'),drawer=$('mainDrawer');
 drawer.hidden=compact;
 $('settingsTab').hidden=compact;
 bar.hidden=!compact;
 const compactTabs=Array.from(bar.children);
 const compactIndex=compactTabs.findIndex(b=>b.dataset.destination===(tool?'tools':name));
 if(bar.activeIndex!==compactIndex)bar.activeIndex=compactIndex;
 const selected=compact?compactTabs[compactIndex]:$(name+'Tab');
 for(const b of mainTabs()){
  const on=b===selected;if(b.getAttribute('aria-selected')!==String(on))b.setAttribute('aria-selected',String(on));b.tabIndex=on&&!b.hidden?0:-1;
 }
 $('toolsTab').setAttribute('aria-controls',lastTool+'Panel');
 const sub=document.querySelector('.tool-subtabs');sub.hidden=!(compact&&tool&&visibleTools().length>0);
 for(const b of toolTabs()){
  const on=b.dataset.tool===name;
  // A deep link may be resolved before the ARIA observer is attached.
  if(on&&sub.activeTab!==b)sub.activeTab=b;
  if(b.getAttribute('aria-selected')!==String(on))b.setAttribute('aria-selected',String(on));b.tabIndex=on&&!sub.hidden&&!b.hidden?0:-1;
 }
 revealTool(sub);
 // Collapsing or resizing can hide the focused navigation item. Keep focus on a usable tab.
 const active=document.activeElement;
 const focus=active?.closest?.(navigationSelector)?active:active===document.body?lastFocus:null;
 if(focus&&!focus.getClientRects().length)(selected&&!selected.hidden?selected:$('settingsTab'))?.focus();
}
function tabFromLocation(){
 const hash=window.location.hash.slice(1);
 const name=hash.startsWith('settings/')?'settings':hash;
 if(names.includes(name)){
  if(isBrowserToolbox()&&storageNames.includes(name))return !hiddenSet.has('score')?'score':'settings';
  return name;
 }
 const available=isBrowserToolbox()?toggleable.filter(id=>!storageNames.includes(id)):toggleable;
 return !hiddenSet.has('instrument')?'instrument':(available.find(id=>!hiddenSet.has(id))||'settings');
}
function animateTab(prev,name){
 if(!prev||prev===name)return;
 const sameTools=tools.includes(prev)&&tools.includes(name);
 // #scorePanel owns a viewport-fixed phone playback bar; avoid transform on it so the bar stays anchored.
 const frames=sameTools
  ?[{translate:(tools.indexOf(name)>tools.indexOf(prev)?24:-24)+'px 0',opacity:.35},{translate:'0 0',opacity:1}]
  :name==='score'?[{opacity:0},{opacity:1}]:[{translate:'0 10px',opacity:0},{translate:'0 0',opacity:1}];
 window.AppControls?.animate($(name+'Panel'),frames);
}
function showTab(name,updateLocation=true){
 if(!names.includes(name))return;
 const prev=document.body.dataset.tab;
 if(prev!==name)window.AppControls?.closeMenu();
 for(const n of names){const panel=$(n+'Panel');if(panel.hidden!==(n!==name))panel.hidden=n!==name}
 const sameSettingsDetail = name === 'settings' && window.location.hash.startsWith('#settings/');
 if(updateLocation && !sameSettingsDetail && window.location.hash!=='#'+name){
  // Keep reloads on this view without adding a history entry for every tab click.
  window.history.replaceState(window.history.state,'','#'+name);
 }
 if(tools.includes(name))lastTool=name;
 document.body.dataset.tab=name;sync();window.scrollTo(0,0);
 animateTab(prev,name);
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
// Only capture a horizontal gesture that started on the page itself.
function bindToolSwipe(panel,index,strip){
 let start;
 const reserved='dialog,md-dialog,button,a,input,textarea,select,label,summary,[role=slider],[contenteditable=true],[draggable=true],canvas,video,.piano-keyboard,.image-pdf-editor,.image-pdf-page-list';
 panel.addEventListener('touchstart',event=>{
  start=null;
  const point=event.touches[0];
  if(strip.hidden || event.touches.length!==1 || point.clientX<20 || point.clientX>innerWidth-20)return;
  for(const node of event.composedPath()){
   if(node===panel)break;
   if(!(node instanceof Element))continue;
   if(node.matches(reserved) || node.localName.startsWith('md-'))return;
   const style=getComputedStyle(node);
   if(style.touchAction==='none' || (node.scrollWidth>node.clientWidth+1 && /auto|scroll/.test(style.overflowX)))return;
  }
  start={x:point.clientX,y:point.clientY,time:event.timeStamp,locked:false};
 },{passive:true});
 panel.addEventListener('touchmove',event=>{
  if(!start)return;
  const point=event.touches[0], dx=point.clientX-start.x,dy=point.clientY-start.y;
  if(event.touches.length!==1 || !event.cancelable){start=null;return}
  if(!start.locked){
   if(Math.max(Math.abs(dx),Math.abs(dy))<8)return;
   const list=visibleTools(),pos=list.indexOf(tools[index]);
   if(Math.abs(dx)<Math.abs(dy)*1.4 || pos<0 || !list[pos-Math.sign(dx)]){start=null;return}
   start.locked=true;
  }
  event.preventDefault();
 },{passive:false});
 panel.addEventListener('touchend',event=>{
  const drag=start;start=null;
  if(!drag?.locked || panel.hidden || strip.hidden)return;
  const dx=event.changedTouches[0].clientX-drag.x, distance=Math.abs(dx);
  const fast=distance/Math.max(1,event.timeStamp-drag.time)>.45;
  if(distance<Math.min(panel.clientWidth*.22,92) && !(distance>35 && fast))return;
  const list=visibleTools(),pos=list.indexOf(tools[index]),next=pos>=0?list[pos-Math.sign(dx)]:null;
  if(!next)return;
  toolTabs().find(tab=>tab.dataset.tool===next)?.click();
 });
 panel.addEventListener('touchcancel',()=>{start=null});
}
// Connect the Material bar together with its tabs so its first layout sees every item.
function mountNavigation(){
 const template=$('navigationTemplate');
 if(!template)return;
 template.replaceWith(template.content);
 const navBtn=$('navCollapse');
 let preferred = false, navAnimTimer = 0;
 try { preferred = localStorage.getItem('flute.navCollapsed') === '1'; } catch {}
 function syncRail() {
  const collapsed = !drawerSpace.matches || preferred;
  document.body.classList.toggle('nav-collapsed', collapsed);
  navBtn.hidden = !drawerSpace.matches;
  navBtn.title = collapsed ? '展开侧栏' : '收起侧栏';
  navBtn.setAttribute('aria-label', navBtn.title);
  navBtn.setAttribute('aria-expanded', String(!collapsed));
 }
 navBtn.onclick = () => {
  preferred = !preferred;
  try { localStorage.setItem('flute.navCollapsed', preferred ? '1' : '0'); } catch {}
  const sub = document.querySelector('.tool-subtabs');
  const wasSubHidden = sub?.hidden;
  clearTimeout(navAnimTimer);
  document.body.classList.add('nav-animating');
  navAnimTimer = setTimeout(() => document.body.classList.remove('nav-animating'), 280);
  syncRail();sync();
  const collapsed = document.body.classList.contains('nav-collapsed');
  const animate = window.AppControls?.animate;
  if (!animate) return;
  if (collapsed) {
   animate($('compactNavigation'), [{opacity:0, translate:'-6px 0'}, {opacity:1, translate:'0 0'}], 220);
   if (wasSubHidden && sub && !sub.hidden) animate(sub, [{opacity:0, translate:'0 -8px'}, {opacity:1, translate:'0 0'}], 220);
  } else {
   animate($('mainDrawer'), [{opacity:0, translate:'-12px 0'}, {opacity:1, translate:'0 0'}], 240);
   animate($('settingsTab'), [{opacity:0, translate:'-12px 0'}, {opacity:1, translate:'0 0'}], 240);
   const brand = document.querySelector('nav[aria-label="工具"] .nav-brand');
   if (brand) animate(brand, [{opacity:0, translate:'-8px 0'}, {opacity:1, translate:'0 0'}], 220);
  }
 };
 drawerSpace.addEventListener('change',syncRail);
 syncRail();
}
function init(){
 if(initialized)return;initialized=true;
 mountNavigation();
 for(const name of names)$(name+'Tab').onclick=()=>showTab(name);
 for(const b of $('compactNavigation').children){
  if(b.dataset.destination!=='tools')b.onclick=()=>$(b.dataset.destination+'Tab').click();
 }
 $('toolsTab').onclick=()=>{const shown=visibleTools();if(shown.length)showTab(shown.includes(lastTool)?lastTool:shown[0])};
 mountNavPrefs();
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
 if('ontouchstart' in window)tools.forEach((name,index)=>bindToolSwipe($(name+'Panel'),index,strip));
 if(window.ResizeObserver)new ResizeObserver(()=>revealTool(strip)).observe(strip);
 drawerSpace.addEventListener('change',sync);
 window.addEventListener('storage',e=>{if(!e.key||e.key===HIDDEN_KEY||e.key===DAV_KEY){hiddenSet=readHidden();sync()}});
 window.addEventListener('flute-dav-changed',()=>{sync();if(isBrowserToolbox()&&storageNames.includes(document.body.dataset.tab))showTab('score')});
 window.addEventListener('hashchange',()=>showTab(tabFromLocation(),false));
 showTab(tabFromLocation(),false);
}
window.AppNavigation={names,tools,toggleable,init,sync,isBrowserToolbox,hidden:()=>[...hiddenSet],setItemVisible,resetVisible};window.showTab=showTab;
init();
})();
// Modified by AI on 2026-12-29 09:52:27
