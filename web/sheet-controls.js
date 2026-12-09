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
  const width=panel.offsetWidth;
  const left=box.left+width<=innerWidth-pad?box.left:box.right-width;
  panel.style.left=Math.max(pad,Math.min(innerWidth-width-pad,left))+'px';
  panel.style.top=Math.max(pad,up?box.top-panel.offsetHeight-gap:box.bottom+gap)+'px';
 }
 window.AppSheets={placeBeside};
})();
// Modified by AI on 2026-12-09 22:19:45
