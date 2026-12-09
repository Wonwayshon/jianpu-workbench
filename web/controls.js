'use strict';
// One active toolbar popup across the workbench, viewer and editors.
(() => {
  let active;
  function close(restoreFocus = false) {
    if (!active) return;
    const {trigger, panel, sheet} = active;
    active = null;
    if(sheet){
      if(sheet.open)sheet.close();
      sheet.before(panel);sheet.remove();
    }
    if(panel.hasAttribute('popover')){
      panel.hidePopover();
      panel.removeAttribute('popover');
    }
    panel.classList.remove('anchored-menu');
    for(const prop of ['left','top','max-height'])panel.style.removeProperty(prop);
    panel.hidden = true;
    panel.style.removeProperty('--menu-offset');
    panel.style.removeProperty('--menu-available');
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus && trigger.getClientRects().length) trigger.focus({preventScroll:true});
  }
  function fit(panel) {
    let left = 8;
    let right = document.documentElement.clientWidth - 8;
    if (getComputedStyle(panel).position !== 'fixed') {
      for (let parent = panel.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        if (getComputedStyle(parent).overflowX === 'visible') continue;
        const start = parent.getBoundingClientRect().left + parent.clientLeft;
        left = Math.max(left, start + 2);
        right = Math.min(right, start + parent.clientWidth - 2);
      }
    }
    panel.style.setProperty('--menu-available', Math.max(0, right - left) + 'px');
    const rect = panel.getBoundingClientRect();
    const offset = Math.max(left - rect.left, Math.min(0, right - rect.right));
    if (offset) panel.style.setProperty('--menu-offset', offset + 'px');
  }
  function bind(trigger, panel, {focusFirst = false} = {}) {
    trigger.classList.add('ui-menu-trigger');
    trigger.setAttribute('aria-controls', panel.id);
    trigger.setAttribute('aria-expanded', 'false');
    trigger.addEventListener('click', () => {
      const wasOpen = active?.trigger === trigger;
      close();
      if (wasOpen) return;
      active = {trigger, panel};
      panel.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      if(trigger.closest('#scorePanel,#scoreViewer') && innerWidth>=600){
        panel.classList.add('anchored-menu');
        if(panel.showPopover){panel.setAttribute('popover','manual');panel.showPopover()}
        window.AppSheets.placeBeside(panel,trigger);
      }else if(innerWidth<600 && panel.matches('.key-menu,.disp-menu,.parts-menu,.viewer-disp-menu,.dynamics-menu')){
        const sheet=document.createElement('dialog');
        sheet.className='sheet score-menu-sheet';
        sheet.setAttribute('aria-label',trigger.getAttribute('aria-label')||trigger.textContent.trim());
        const done=document.createElement('button');done.type='button';done.className='score-menu-done';done.textContent='完成';
        done.onclick=()=>close(true);
        panel.before(sheet);sheet.append(panel,done);active.sheet=sheet;
        sheet.onclose=()=>{if(active?.sheet===sheet)close(true)};
        sheet.showModal();
      }else fit(panel);
      if (focusFirst) panel.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
    });
  }
  document.addEventListener('click', event => {
    if (active && !active.sheet?.contains(event.target) && !event.target.closest('.app-select-dialog') && !active.trigger.contains(event.target) && !active.panel.contains(event.target)) close();
  }, true);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && active && !event.target.closest('.app-select-dialog') && !event.defaultPrevented) {
      event.preventDefault();
      close(true);
    }
  });
  function reposition(event){
    if(active?.panel.classList.contains('anchored-menu')&&!active.panel.contains(event.target))window.AppSheets.placeBeside(active.panel,active.trigger);
  }
  document.addEventListener('scroll',reposition,true);
  let width = window.innerWidth;
  window.addEventListener('resize', () => {
    if (width !== window.innerWidth) close();
    else if(active?.panel.classList.contains('anchored-menu'))window.AppSheets.placeBeside(active.panel,active.trigger);
    width = window.innerWidth;
  });
  // A single moving background per segmented control. The real buttons keep their
  // focus, hit targets and pressed states, including dynamically created groups.
  const segments='.app-segments,.chips-seg,.tool-subtabs';
  const registered=new WeakSet(),dirty=new Set();
  let frame=0;
  function queue(group){
    if(!group)return;
    dirty.add(group);
    if(!frame)frame=requestAnimationFrame(()=>{
      frame=0;
      for(const box of dirty){
        const on=box.querySelector(':scope > button:is([aria-pressed=true],[aria-selected=true],[aria-checked=true])');
        if(!on?.offsetWidth){box.classList.remove('moving-segment');continue}
        box.classList.add('moving-segment');
        for(const [key,value] of Object.entries({x:on.offsetLeft,y:on.offsetTop,w:on.offsetWidth,h:on.offsetHeight})){
          box.style.setProperty('--segment-'+key,value+'px');
        }
      }
      dirty.clear();
    });
  }
  const sizes=new ResizeObserver(entries=>entries.forEach(e=>queue(e.target)));
  function watch(box){
    if(!registered.has(box)){registered.add(box);sizes.observe(box)}
    queue(box);
  }
  new MutationObserver(records=>{
    for(const {target} of records)if(target.parentElement?.matches(segments))watch(target.parentElement);
  }).observe(document.body,{subtree:true,attributes:true,attributeFilter:['aria-pressed','aria-selected','aria-checked']});
  document.addEventListener('DOMContentLoaded',()=>document.querySelectorAll(segments).forEach(watch));
  window.AppControls = {bindMenu:bind, closeMenu:close};
})();
// Modified by AI on 2026-12-09 11:20:18
