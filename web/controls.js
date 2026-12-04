'use strict';
// One active toolbar popup across the workbench, viewer and editors.
(() => {
  let active;
  function close(restoreFocus = false) {
    if (!active) return;
    const {trigger, panel} = active;
    active = null;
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
      fit(panel);
      if (focusFirst) panel.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
    });
  }
  document.addEventListener('click', event => {
    if (active && !active.trigger.contains(event.target) && !active.panel.contains(event.target)) close();
  }, true);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && active && !event.defaultPrevented) {
      event.preventDefault();
      close(true);
    }
  });
  let width = window.innerWidth;
  window.addEventListener('resize', () => {
    if (width !== window.innerWidth) close();
    width = window.innerWidth;
  });
  window.AppControls = {bindMenu:bind, closeMenu:close};
})();
// Modified by AI on 2026-12-04 23:09:28
