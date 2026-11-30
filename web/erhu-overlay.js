'use strict';

function renderTuning() {
  const [rows, dark] = window.erhuTuning || [[], false];
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const rendered = rows.map((values) => {
    const row = document.createElement('tr');
    values.forEach((value, index) => {
      const cell = document.createElement(index === 0 ? 'th' : 'td');
      if (index === 0) cell.scope = 'row';
      cell.textContent = value;
      row.append(cell);
    });
    return row;
  });
  document.querySelector('tbody').replaceChildren(...rendered);
}

window.addEventListener('erhu-tuning', renderTuning);
renderTuning();
// Modified by AI on 2026-11-30 09:52:04
