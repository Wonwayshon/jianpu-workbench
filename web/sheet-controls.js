'use strict';
(() => {
 const phone = matchMedia('(max-width:599px)');
 const reduced = matchMedia('(prefers-reduced-motion: reduce)');
 const isDrawer = () => phone.matches;
 const el = (tag, className, text) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
 };

 function dismiss(dialog) {
  if (!dialog.open) return;
  if (dialog.requestClose) dialog.requestClose();
  else if (dialog.dispatchEvent(new Event('cancel', {cancelable:true}))) dialog.close();
 }

 function prepareSheet(dialog) {
  if (!dialog.matches('dialog.sheet[open]:not(.erhu-edit-sheet)') || dialog.querySelector(':scope > .sheet-grip')) return;
  const grip = el('div', 'sheet-grip');
  grip.setAttribute('aria-hidden', 'true');
  dialog.prepend(grip);
  let drag;
  grip.onpointerdown = e => {
   if (!e.isPrimary || e.button || !isDrawer(dialog)) return;
   drag = {id:e.pointerId, y:e.clientY, time:e.timeStamp};
   grip.setPointerCapture(e.pointerId);
   dialog.classList.add('sheet-dragging');
  };
  grip.onpointermove = e => {
   if (drag?.id === e.pointerId) dialog.style.setProperty('--sheet-drag', Math.max(0, e.clientY-drag.y)+'px');
  };
  function finish(e) {
   if (drag?.id !== e.pointerId) return;
   const distance = e.clientY-drag.y;
   const fast = distance>30 && distance/Math.max(1,e.timeStamp-drag.time)>.55;
   drag = null;
   dialog.classList.remove('sheet-dragging');
   if (e.type==='pointerup' && (fast || distance>Math.min(84,dialog.offsetHeight*.28))) {
    if (reduced.matches || !dialog.animate) dismiss(dialog);
    else {
     const motion=dialog.animate([{translate:'0 '+Math.max(0,distance)+'px'},{translate:'0 100%'}],{duration:150,easing:'ease-in',fill:'forwards'});
     motion.onfinish=()=>{dismiss(dialog);motion.cancel()};
     dialog.addEventListener('close',()=>motion.cancel(),{once:true});
    }
   }
   dialog.style.removeProperty('--sheet-drag');
  }
  grip.onpointerup = grip.onpointercancel = grip.onlostpointercapture = finish;
 }
 new MutationObserver(records => {
  for (const {target} of records) if (target instanceof HTMLDialogElement) prepareSheet(target);
 }).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});

 // Measure after showing the panel so menus can flip above the trigger near the bottom.
 function placeBeside(panel,trigger){
  const box=trigger.getBoundingClientRect(),pad=8,gap=4;
  panel.style.maxHeight='';
  const below=innerHeight-box.bottom-pad,above=box.top-pad;
  const up=below<Math.min(360,panel.scrollHeight)&&above>below;
  panel.style.maxHeight=Math.max(48,(up?above:below)-gap)+'px';
  panel.style.left=Math.max(pad,Math.min(innerWidth-panel.offsetWidth-pad,box.left))+'px';
  panel.style.top=Math.max(pad,up?box.top-panel.offsetHeight-gap:box.bottom+gap)+'px';
 }
 window.AppSheets={placeBeside};
 const apple = /Mac|iPhone|iPad|iPod/.test(navigator.platform) || /iPhone|iPad|iPod/.test(navigator.userAgent);
 if (apple || typeof HTMLDialogElement==='undefined' || !HTMLDialogElement.prototype.showModal) return;
 const eligible = target => target instanceof HTMLSelectElement && !target.matches(':disabled,[multiple],[data-chips],.chip-source') && target.size<=1 && !matchMedia('(forced-colors: active)').matches;
 let active;
 function labelFor(select) {
  if (select.getAttribute('aria-label')) return select.getAttribute('aria-label');
  const label=select.labels?.[0]?.cloneNode(true);
  label?.querySelectorAll('select,input').forEach(node=>node.remove());
  return label?.textContent.trim() || select.title || '选择选项';
 }
 function open(select) {
  if (active || !select.options.length) return;
  const dialog=el('dialog','sheet app-select-dialog');
  const label=labelFor(select);
  dialog.setAttribute('aria-label',label);
  const heading=el('div','select-heading');
  const cancel=el('button','select-cancel','取消');
  cancel.type='button';
  cancel.onclick=()=>dismiss(dialog);
  heading.append(el('strong','',label),cancel);
  const list=el('div','select-list');
  list.setAttribute('role','listbox');
  list.setAttribute('aria-label',label);
  const options=new Map();
  let group;
  for(const option of select.options) {
   const parent=option.closest('optgroup');
   if (option.hidden || parent?.hidden) continue;
   if (parent && parent!==group) list.append(el('div','select-group',parent.label));
   group=parent;
   const button=el('button','select-option',option.label);
   button.type='button';
   button.setAttribute('role','option');
   button.setAttribute('aria-selected',String(option.selected));
   button.disabled=option.disabled || !!parent?.disabled;
   button.tabIndex=-1;
   options.set(button,option);
   list.append(button);
  }
  dialog.append(heading,list);
  document.body.append(dialog);
  active=dialog;
  select.focus({preventScroll:true});
  dialog.addEventListener('close',()=>{
   active=null;
   if(phone.matches && !reduced.matches) setTimeout(()=>dialog.remove(),200);
   else dialog.remove();
   if (select.isConnected && document.activeElement===document.body) select.focus({preventScroll:true});
  },{once:true});
  list.onclick=e=>{
   const option=options.get(e.target);
   if (!option || e.target.disabled || !select.contains(option)) return;
   dialog.close();
   if (select.selectedIndex!==option.index) {
    select.selectedIndex=option.index;
    for (const type of ['input','change']) select.dispatchEvent(new Event(type,{bubbles:true}));
   }
  };
  dialog.addEventListener('click',e=>{
   if(e.target!==dialog)return;
   const rect=dialog.getBoundingClientRect();
   if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)dismiss(dialog);
  });
  const enabled=[...options.keys()].filter(button=>!button.disabled);
  let prefix='',lastKey=0;
  dialog.onkeydown=e=>{
   if(e.metaKey||e.ctrlKey||e.altKey)return;
   if(e.key==='Escape'){e.preventDefault();e.stopPropagation();dismiss(dialog);return}
   if(['Enter',' ','Tab'].includes(e.key))return;
   let i=enabled.indexOf(document.activeElement),dest;
   if(e.key==='Home')dest=enabled[0];
   else if(e.key==='End')dest=enabled.at(-1);
   else if(e.key==='ArrowDown'||e.key==='ArrowUp')dest=enabled[Math.max(0,Math.min(enabled.length-1,i+(e.key==='ArrowDown'?1:-1)))];
   else if(e.key.length===1){
    prefix=(e.timeStamp-lastKey<700?prefix:'')+e.key.toLocaleLowerCase();lastKey=e.timeStamp;
    dest=enabled.find(b=>b.textContent.toLocaleLowerCase().startsWith(prefix));
   }else return;
   e.preventDefault();e.stopPropagation();
   if(dest){enabled.forEach(b=>b.tabIndex=b===dest?0:-1);dest.focus()}
  };
  const position=()=>{
   for(const prop of ['max-height','width','left','top'])dialog.style.removeProperty(prop);
   if(phone.matches)return;
   dialog.style.width=Math.min(innerWidth-16,Math.max(select.offsetWidth,220))+'px';
   placeBeside(dialog,select);
  };
  dialog.showModal();
  prepareSheet(dialog);
  position();
  const selected=enabled.find(b=>options.get(b).selected)||enabled[0];
  if(selected){selected.tabIndex=0;selected.focus({preventScroll:true});selected.scrollIntoView({block:'nearest'})}
  window.addEventListener('resize',position);
  dialog.addEventListener('close',()=>window.removeEventListener('resize',position),{once:true});
 }
 // A mouse opens a native select on mousedown. A touch must still be able to scroll before tapping.
 document.addEventListener('mousedown',e=>{
  if(e.button===0 && eligible(e.target)) e.preventDefault();
 },true);
 document.addEventListener('click',e=>{
  if(eligible(e.target)){e.preventDefault();open(e.target)}
 },true);
 document.addEventListener('keydown',e=>{
  if(!eligible(e.target)||![' ','Enter','ArrowDown','ArrowUp','F4'].includes(e.key)||e.ctrlKey||e.metaKey)return;
  e.preventDefault();open(e.target);
 },true);
})();
// Modified by AI on 2026-12-08 22:42:51
