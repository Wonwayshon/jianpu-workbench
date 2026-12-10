'use strict';

function renderTuning() {
  const [rows, dark, compact] = window.erhuTuning || [[], false, false];
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.toggleAttribute('data-compact', compact);
  const rendered = rows.map((values) => {
    const row = document.createElement('tr');
    values.forEach((value, index) => {
      const cell = document.createElement(index === 0 ? 'th' : 'td');
      if (index === 0) {
        cell.scope = 'row';
        const key = document.createElement('span');
        key.className = 'tuning-key';
        key.textContent = value;
        cell.append(key);
      } else cell.textContent = value;
      row.append(cell);
    });
    return row;
  });
  document.querySelector('tbody').replaceChildren(...rendered);
}

function overlayAction(action) {
  window.__TAURI_INTERNALS__.invoke('erhu_overlay_action', { action }).catch(console.error);
}

const closeButton = document.querySelector('#closeOverlay');
closeButton.addEventListener('click', () => overlayAction('close'));
document.querySelector('thead').addEventListener('mousedown', (event) => {
  if (document.documentElement.hasAttribute('data-compact') && event.button === 0 && !event.target.closest('button')) {
    overlayAction('drag');
  }
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') overlayAction('close');
});

window.addEventListener('erhu-tuning', renderTuning);
renderTuning();
// Modified by AI on 2026-12-10 12:26:56
