'use strict';
(() => {
 const phone = matchMedia('(max-width:599px)');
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

 const dragProps = ['--sheet-drag', '--sheet-backdrop', '--sheet-close-ms'];
 function clearDragVars(dialog) {
  dialog.classList.remove('sheet-dragging');
  for (const prop of dragProps) dialog.style.removeProperty(prop);
 }

 function prepareSheet(dialog) {
  if (!dialog.matches('dialog.sheet[open]:not(.erhu-edit-sheet)')) return;
  clearDragVars(dialog);
  if (dialog.querySelector(':scope > .sheet-grip')) return;
  const grip = el('div', 'sheet-grip');
  grip.setAttribute('aria-hidden', 'true');
  dialog.prepend(grip);
  let drag;
  function reset(){
   drag=null;
   clearDragVars(dialog);
  }
  function rubberBand(dy){
   if(dy>=0)return dy;
   return -Math.round(18*(1-Math.exp(dy/70)));
  }
  function pull(y,time){
   if(!drag)return;
   const dt=Math.max(1,time-drag.lastTime);
   const inst=(y-drag.lastY)/dt;
   drag.vy=drag.moved?drag.vy*.45+inst*.55:inst;
   drag.lastY=y;drag.lastTime=time;drag.moved=true;
   const dy=y-drag.y,offset=rubberBand(dy);
   const height=Math.max(200,dialog.offsetHeight||360);
   const progress=Math.max(0,Math.min(1,dy/height));
   dialog.classList.add('sheet-dragging');
   dialog.style.setProperty('--sheet-drag',offset+'px');
   dialog.style.setProperty('--sheet-backdrop',(1-progress*.85).toFixed(3));
  }
  function release(y,time){
   const d=drag;drag=null;
   if(!d)return;
   const dy=y-d.y,height=Math.max(200,dialog.offsetHeight||360);
   const stale=time-d.lastTime>100;
   const vy=stale?0:d.vy;
   const projected=dy+Math.max(0,vy)*180;
   const shouldDismiss=dy>0&&(vy>.55||(vy>-.25&&projected>Math.min(130,height*.34)));
   dialog.classList.remove('sheet-dragging');
   if(shouldDismiss){
    const rem=Math.max(40,height-Math.max(0,dy));
    const ms=Math.round(Math.max(150,Math.min(260,rem/Math.max(1.1,vy))));
    dialog.style.setProperty('--sheet-close-ms',ms+'ms');
    dismiss(dialog);
   }else{
    clearDragVars(dialog);
   }
  }
  grip.onpointerdown=e=>{
   if(!e.isPrimary || e.button || !isDrawer())return;
   drag={id:e.pointerId,y:e.clientY,lastY:e.clientY,lastTime:e.timeStamp,vy:0,moved:false};
   grip.setPointerCapture(e.pointerId);
  };
  grip.onpointermove=e=>{if(drag?.id===e.pointerId)pull(e.clientY,e.timeStamp)};
  grip.onpointerup=e=>{if(drag?.id===e.pointerId)release(e.clientY,e.timeStamp)};
  grip.onpointercancel=grip.onlostpointercapture=e=>{if(drag?.id===e.pointerId)reset()};

  dialog.addEventListener('touchstart',e=>{
   if(e.touches.length!==1){reset();return}
   if(!isDrawer() || e.target===grip)return;
   const path=e.composedPath();
   const inside=path.slice(0,path.indexOf(dialog)+1);
   // Leave editing, native controls, draggable surfaces and scrolled lists to their owners.
   if(inside.some(el=>el instanceof Element && (el.matches('input,textarea,select,[contenteditable=true],[draggable=true],canvas,video,md-slider,md-outlined-select,md-filled-text-field,[role=slider]') || getComputedStyle(el).touchAction==='none' || el.scrollTop>1)))return;
   const point=e.touches[0];
   drag={touch:point.identifier,x:point.clientX,y:point.clientY,lastY:point.clientY,lastTime:e.timeStamp,vy:0,moved:false,active:false};
  },{passive:true});
  dialog.addEventListener('touchmove',e=>{
   if(drag?.touch===undefined)return;
   const point=e.touches[0];
   if(e.touches.length!==1 || !e.cancelable){reset();return}
   const dy=point.clientY-drag.y, dx=Math.abs(point.clientX-drag.x);
   if(!drag.active){
    if(Math.max(Math.abs(dy),dx)<6)return;
    if(dy<=dx){reset();return}
    drag.active=true;
    // Rebase origin at lock so the sheet glides smoothly from 0px without a threshold jump.
    drag.y=point.clientY;drag.lastY=point.clientY;drag.lastTime=e.timeStamp;
   }
   e.preventDefault();
   pull(point.clientY,e.timeStamp);
  },{passive:false});
  dialog.addEventListener('touchend',e=>{
   if(drag?.touch===undefined)return;
   const point=Array.from(e.changedTouches).find(p=>p.identifier===drag.touch);
   if(point && drag.active)release(point.clientY,e.timeStamp);
   else reset();
  });
  dialog.addEventListener('touchcancel',reset);
  dialog.addEventListener('transitionend',e=>{if(e.target===dialog && !dialog.open)clearDragVars(dialog)});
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
 function closeButton(){
  const button=el('md-icon-button','sheet-close');
  button.type='button';
  button.title='关闭';
  button.setAttribute('aria-label','关闭');
  const glyph=document.createElement('span');
  glyph.setAttribute('aria-hidden','true');
  glyph.textContent='×';
  button.append(glyph);
  return button;
 }
 window.AppSheets={placeBeside,closeButton};
})();
// Modified by AI on 2026-12-24 09:53:30
