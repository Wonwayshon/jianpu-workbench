'use strict';
(() => {
  const directory = document.getElementById('toolDirectory');
  const chooser = document.getElementById('chooseTool');
  const tools = document.getElementById('toolDirectoryList');
  const strip = document.querySelector('.tool-subtabs');
  for (const tab of strip.querySelectorAll('[data-tool]')) {
    const destination = document.getElementById(tab.dataset.tool + 'Tab');
    const item = document.createElement('md-list-item');
    item.type = 'button';
    item.dataset.tool = tab.dataset.tool;
    item.append(destination.querySelector('svg').cloneNode(true), destination.querySelector('[slot=headline]').cloneNode(true));
    item.onclick = () => {
      directory.close();
      tab.click();
      tab.focus({preventScroll:true});
    };
    tools.append(item);
  }
  chooser.onclick = () => {
    for (const item of tools.children) item.setAttribute('aria-current', String(item.dataset.tool === document.body.dataset.tab));
    directory.showModal();
    (tools.querySelector('[aria-current=true]:not([hidden])') || tools.querySelector('md-list-item:not([hidden])'))?.focus({preventScroll:true});
  };
  window.AppNavigation?.sync();
  document.getElementById('toolDirectoryClose').onclick = () => directory.close();
  directory.addEventListener('click', event => { if (event.target === directory) directory.close(); });
  new MutationObserver(() => {
    if (!strip.hidden || !directory.open) return;
    directory.close();
    document.getElementById(document.body.dataset.tab + 'Tab')?.focus({preventScroll:true});
  }).observe(strip,{attributes:true,attributeFilter:['hidden']});
})();

(() => {
  const panel = document.getElementById('settingsPanel');
  const workspace = panel.querySelector('.settings-workspace');
  const index = panel.querySelector('.settings-index');
  const back = document.getElementById('settingsBack');
  const categories = [
    ['setLook','显示模式与莫奈配色'], ['setNav','自定义侧栏与底栏入口'], ['setScore','默认排版与读谱标记'], ['setPlay','默认音色'], ['setOcr','识谱模型与服务'],
    ['setLib','WebDAV、备份与恢复'], ['setApp','版本、更新与开发者选项']
  ];
  const groups = new Map();
  for (const [id,description] of categories) {
    const heading = document.getElementById(id);
    heading.tabIndex = -1;
    const group = heading.closest('section');
    group.id = 'category-' + id;
    const item = document.createElement('md-list-item');
    item.type = 'link';
    item.href = '#settings/' + id;
    item.setAttribute('aria-controls',group.id);
    for (const [slot,text] of [['headline',heading.textContent],['supporting-text',description]]) {
      const label = document.createElement('span');
      label.slot = slot;
      label.textContent = text;
      item.append(label);
    }
    const arrow = document.createElement('span');
    arrow.slot = 'end';
    arrow.className = 'category-chevron';
    arrow.setAttribute('aria-hidden','true');
    item.append(arrow);
    index.append(item);
    groups.set(id,{heading,group,item});
  }
  let selected;
  function render(focus = false) {
    if (panel.hidden) return;
    const id = location.hash.split('/')[1];
    const detail = groups.has(id);
    const current = detail ? id : categories[0][0];
    const previous = selected;
    selected = detail ? id : null;
    workspace.toggleAttribute('data-detail',detail);
    for (const [key,{group,item}] of groups) {
      group.hidden = key !== current;
      item.setAttribute('aria-current',String(key === current));
    }
    if (focus && detail) groups.get(id).heading.focus({preventScroll:true});
    if (focus && !detail && previous) groups.get(previous).item.focus({preventScroll:true});
  }
  back.onclick = () => {
    if (history.state?.settingsFromList) history.back();
    else {
      history.replaceState(history.state,'','#settings');
      render(true);
    }
  };
  index.addEventListener('click',event => {
    const item = event.target.closest('md-list-item');
    if (!item || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const hash = new URL(item.href,location.href).hash;
    if (hash !== location.hash) {
      const method = selected ? 'replaceState' : 'pushState';
      history[method]({...history.state,settingsFromList:!selected||history.state?.settingsFromList},'',hash);
    }
    render(true);
  });
  window.addEventListener('hashchange',() => render(true));
  new MutationObserver(() => render()).observe(panel,{attributes:true,attributeFilter:['hidden']});
  render();
})();
// Modified by AI on 2026-12-28 16:02:00
