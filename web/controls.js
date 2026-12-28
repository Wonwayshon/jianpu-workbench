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
    trigger.classList.add('ui-menu-trigger');panel.classList.add('app-popup');
    trigger.setAttribute('aria-controls', panel.id);
    trigger.setAttribute('aria-expanded', 'false');
    if (focusFirst) trigger.addEventListener('keydown', event => {
      if (event.key !== 'ArrowDown') return;
      event.preventDefault();
      if (active?.trigger !== trigger) trigger.click();
      else panel.querySelector(':is(button,md-list-item,md-text-button,md-outlined-button,md-filled-button):not([disabled],[hidden])')?.focus({preventScroll:true});
    });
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
      }else if(innerWidth<600 && panel.matches('.key-menu,.disp-menu,.viewer-disp-menu,.dynamics-menu')){
        const sheet=document.createElement('dialog');
        sheet.className='sheet score-menu-sheet';
        sheet.setAttribute('aria-label',trigger.getAttribute('aria-label')||trigger.textContent.trim());
        const done=document.createElement('md-text-button');done.type='button';done.className='score-menu-done';done.textContent='完成';
        done.onclick=()=>close(true);
        panel.before(sheet);sheet.append(panel,done);active.sheet=sheet;
        sheet.onclose=()=>{if(active?.sheet===sheet)close(true)};
        sheet.showModal();
      }else fit(panel);
      if (focusFirst) panel.querySelector(':is(button,md-list-item,md-text-button,md-outlined-button,md-filled-button):not([disabled],[hidden])')?.focus({preventScroll:true});
    });
  }
  document.addEventListener('click', event => {
    if (active && !active.sheet?.contains(event.target) && !active.trigger.contains(event.target) && !active.panel.contains(event.target)) close();
  }, true);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && active && !event.defaultPrevented) {
      event.preventDefault();
      close(true);
    }
  });
  function reposition(event){
    if(active?.panel.classList.contains('anchored-menu')&&!active.panel.contains(event.target))window.AppSheets.placeBeside(active.panel,active.trigger);
  }
  document.addEventListener('scroll',reposition,true);
  let compact = window.innerWidth < 600;
  window.addEventListener('resize', () => {
    const nextCompact = window.innerWidth < 600;
    if (active) {
      if (compact !== nextCompact || !active.trigger.getClientRects().length) close(true);
      else if (active.panel.classList.contains('anchored-menu')) window.AppSheets.placeBeside(active.panel,active.trigger);
      else if (!active.sheet) {
        active.panel.style.removeProperty('--menu-offset');
        fit(active.panel);
      }
    }
    compact = nextCompact;
  });
  document.addEventListener('keydown',event=>{
    if(event.defaultPrevented || !['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    const current=event.target.closest('md-outlined-segmented-button');
    if(!current)return;
    const items=Array.from(current.parentElement.children).filter(item=>!item.disabled&&!item.hidden);
    if(!items.length)return;
    const index=items.indexOf(current),delta=event.key==='ArrowRight'?1:-1;
    const next=items[event.key==='Home'?0:event.key==='End'?items.length-1:(index+delta+items.length)%items.length];
    event.preventDefault();
    next.click();
    // The Labs segment has a native button but does not delegate focus to it.
    next.shadowRoot?.querySelector('button')?.focus({preventScroll:true});
  });
  // Views also change through shortcuts, opening an archive or switching screen size.
  // Keep Material's tab indicator in sync with the same selection as the panel.
  new MutationObserver(records=>{
    for(const {target,attributeName} of records){
      if(target.localName==='md-outlined-segmented-button'){
        target.selected=target.getAttribute(attributeName)==='true';
      }
      if(target.localName==='md-secondary-tab' && target.getAttribute(attributeName)==='true'){
        const group=target.parentElement;
        if(group?.localName==='md-tabs' && group.activeTab!==target)group.activeTab=target;
      }
    }
  }).observe(document.body,{subtree:true,attributes:true,attributeFilter:['aria-pressed','aria-selected']});
  function animate(el, frames, duration = 220) {
    if (typeof el?.animate !== 'function' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    el._uiAnim?.cancel();
    el._uiAnim = el.animate(frames, {duration, easing: 'cubic-bezier(.05,.7,.1,1)'});
  }
  // Suppress stuck programmatic :focus-visible rings after closing dialogs via mouse/touch; restore immediately on keyboard nav.
  const rootEl = document.documentElement;
  rootEl.dataset.inputModality = 'pointer';
  document.addEventListener('pointerdown', () => { rootEl.dataset.inputModality = 'pointer'; }, {capture: true, passive: true});
  document.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      rootEl.dataset.inputModality = 'keyboard';
    }
  }, true);
  window.AppControls = {bindMenu:bind, closeMenu:close, animate};
})();
// Modified by AI on 2026-12-28 17:52:00
