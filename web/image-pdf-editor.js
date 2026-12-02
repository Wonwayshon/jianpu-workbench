'use strict';
(() => {
const $ = id => document.getElementById(`imagePdf${id}`);
const paperEmpty = $('PaperEmpty');
const {PAPER_SIZES, TEXT_LINE_HEIGHT, TEXT_MAX_SIZE, pageSize, fullCrop, clamp, fit, keepOnPage, snapRect, resize, applyCrop,
 cropDrag, readPhoto, readPdf, rotatePhoto, turned, writePdf, renderPage, drawWatermark, textFont, layoutText} = ImagePdf;
const MAX_PAGES = 120, MAX_PHOTOS = 160;
let pages = [], current = null, selected = null, busy = false, editing = null;
let draftCrop, zoom = 1, drag = null, nextId = 0;
const button = (text, action) => {
 const node = document.createElement('button');
 node.type = 'button'; node.textContent = text; node.onclick = action;
 return node;
};
const element = (tag, className) => Object.assign(document.createElement(tag), {className});
const workspace = $('Work').querySelector('.image-pdf-workspace');
const paper = $('Paper');
const layerList = $('LayerList');
const layerOrder = [...$('Layers').querySelectorAll('[data-layer-move]')];
const pageActions = [$('Watermark'), $('DeletePage')];
const selectionFrame = element('div', 'image-pdf-selection-frame');
const moveHandle = button('', null), resizeHandle = button('', null);
moveHandle.className = 'image-pdf-move';
moveHandle.setAttribute('aria-label', '移动选中元素，可用方向键');
moveHandle.title = '移动选中元素';
moveHandle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3m12-6 3 3-3 3"/></svg>';
resizeHandle.className = 'image-pdf-resize';
resizeHandle.setAttribute('aria-label', '缩放选中元素，可用方向键');
resizeHandle.title = '缩放选中元素';
resizeHandle.dataset.resize = '';
selectionFrame.hidden = true;
selectionFrame.append(moveHandle, resizeHandle);
const guideX = element('i', 'image-pdf-guide x'), guideY = element('i', 'image-pdf-guide y');
guideX.hidden = guideY.hidden = true;
const snapKey = 'flute.imagePdfSnap';
try { $('Snap').checked = localStorage.getItem(snapKey) !== 'off'; } catch {}
const status = message => { $('Status').textContent = message; };
const photoCount = () => pages.reduce((sum, page) => sum + page.items.filter(item => item.photo).length, 0);
const textMetrics = document.createElement('canvas').getContext('2d');
const fontSelect = $('TextFont'), fontName = $('FontName');
const fontFamilies = document.createElement('optgroup');
fontFamilies.label = '本机字体';
const addedFonts = new Set([...fontSelect.options].map(option => option.value));
const customFont = '::custom', readFonts = '::local';
const commonFonts = [
 ['PingFang SC','苹方'], ['Songti SC','宋体（macOS）'], ['Kaiti SC','楷体（macOS）'], ['Heiti SC','黑体（macOS）'],
 ['Hiragino Sans GB','冬青黑体'], ['STSong','华文宋体'], ['STKaiti','华文楷体'],
 ['Microsoft YaHei','微软雅黑'], ['SimSun','宋体'], ['NSimSun','新宋体'], ['SimHei','黑体'], ['KaiTi','楷体'], ['DengXian','等线'],
 ['Noto Sans CJK SC','思源黑体'], ['Noto Serif CJK SC','思源宋体'], ['Roboto','Roboto'],
 ['Arial','Arial'], ['Georgia','Georgia'], ['Times New Roman','Times New Roman'],
 ['Helvetica Neue','Helvetica Neue'], ['Verdana','Verdana']
];

function addFontOption(family, label = family) {
 if (!family || family === customFont || family === readFonts || addedFonts.has(family)) return;
 fontFamilies.append(new Option(label, family));
 addedFonts.add(family);
 fontFamilies.hidden = false;
}

function hasFont(family) {
 const sample = 'WimM 123 中文乐谱吉奏';
 textMetrics.font = '400 32px monospace';
 const fallback = textMetrics.measureText(sample).width;
 textMetrics.font = `400 32px "${family}", monospace`;
 return Math.abs(textMetrics.measureText(sample).width - fallback) > .01;
}

fontFamilies.hidden = true;
fontSelect.append(fontFamilies);
for (const [family, label] of commonFonts) if (hasFont(family)) addFontOption(family, label);
fontSelect.add(new Option('输入字体名称…', customFont));
if (typeof window.queryLocalFonts === 'function') fontSelect.add(new Option('读取本机字体…', readFonts));

function syncTextFont(item) {
 if (item.font) addFontOption(item.font);
 fontSelect.value = item.font || '';
 fontName.hidden = true;
}
const percent = (value, total) => `${value / total * 100}%`;
const watermarkDefaults = () => ({text: '', mode: 'single', size: 36, angle: 0, opacity: 20, gap: 52, x: .5, y: .5});
const markSliders = {Size: ' pt', Angle: '°', Opacity: '%', Gap: ' pt'};
const markModes = $('MarkModes').querySelectorAll('button');
const sourceSizeOption = new Option('原始尺寸', 'source');
$('Size').append(sourceSizeOption);
for (const {name, mm} of PAPER_SIZES) {
 const group = document.createElement('optgroup');
 group.label = `${name} · ${mm.join(' × ')} mm`;
 group.append(new Option(`${name} 纵向`, `${name}:portrait`), new Option(`${name} 横向`, `${name}:landscape`));
 $('Size').append(group);
}
const markCanvas = element('canvas', 'image-pdf-watermark-canvas');
const markHandle = element('div', 'image-pdf-watermark-handle');
markCanvas.hidden = markHandle.hidden = true;
markCanvas.setAttribute('aria-hidden', 'true');
markHandle.tabIndex = 0;
markHandle.setAttribute('role', 'group');
markHandle.setAttribute('aria-label', '移动水印，可用方向键');
let watermark = watermarkDefaults(), markPosition = null;

// Document snapshots share the immutable photo files and preview URLs.
const undo = [], redo = [], ownedPhotos = new Set();
let editGroup = null;

function snapshot() {
 return {pages: pages.map(page => ({...page, items: page.items.map(item => ({...item}))})),
  pageId: current?.id, itemId: selected?.id, watermark: {...watermark}};
}

function prunePhotos() {
 const keep = new Set();
 for (const documentPages of [pages, ...undo.map(entry => entry.state.pages), ...redo.map(entry => entry.state.pages)]) {
  for (const page of documentPages) for (const item of page.items) if (item.photo) keep.add(item.photo);
 }
 for (const photo of ownedPhotos) if (!keep.has(photo)) {
  URL.revokeObjectURL(photo.url); ownedPhotos.delete(photo);
 }
}

function syncHistory() {
 for (const [id, stack, title, keys] of [
  ['Undo', undo, '撤回', 'Ctrl/⌘+Z'], ['Redo', redo, '重做', 'Ctrl+Y / ⌘+Shift+Z']
 ]) {
  const last = stack.at(-1), control = $(id);
  control.disabled = busy || !last;
  control.title = last ? `${title}${last.label}（${keys}）` : title;
 }
}

function rememberEdit(label, state = snapshot()) {
 editGroup = null;
 const discard = undo.length === 40 || redo.length > 0;
 undo.push({label, state});
 if (undo.length > 40) undo.shift();
 redo.length = 0;
 if (discard) prunePhotos();
 syncHistory();
}

function rememberInput(control, label) {
 if (editGroup === control) return;
 rememberEdit(label); editGroup = control;
}

function restoreEdit(from, to, action) {
 if (busy || drag || !from.length || document.querySelector('dialog[open]')) return;
 const {label, state} = from.pop();
 to.push({label, state: snapshot()});
 editGroup = null;
 const pageChanged = current?.id !== state.pageId;
 pages = state.pages; watermark = state.watermark;
 current = pages.find(page => page.id === state.pageId);
 selected = current?.items.find(item => item.id === state.itemId) || null;
 closeMenus();
 syncWatermarkControls(); paint(); syncHistory();
 if (pageChanged) {
  $('Scroll').scrollTo(0, 0);
  $('PageList').querySelector('[aria-current="page"]')?.scrollIntoView({block: 'nearest', inline: 'nearest'});
 }
 status(`已${action}${label}`);
}


function refreshSave() {
 $('Save').disabled = busy || !pages.length || (!watermark.text && !pages.some(page =>
  page.items.some(item => item.photo || item.text.trim())));
}

function paintWatermark() {
 const paper = $('Paper'), visible = Boolean(watermark.text);
 markCanvas.hidden = !visible;
 paperEmpty.hidden = visible || current.items.length > 0;
 if (!visible || !paper.clientWidth || !paper.clientHeight) {
  markPosition = null; markHandle.hidden = true; return;
 }
 const density = Math.min(window.devicePixelRatio || 1, 2, 2048 / Math.max(paper.clientWidth, paper.clientHeight));
 const width = Math.round(paper.clientWidth * density), height = Math.round(paper.clientHeight * density);
 if (markCanvas.width !== width) markCanvas.width = width;
 if (markCanvas.height !== height) markCanvas.height = height;
 const ctx = markCanvas.getContext('2d');
 ctx.setTransform(1, 0, 0, 1, 0, 0);
 ctx.clearRect(0, 0, width, height);
 ctx.setTransform(width / current.width, 0, 0, height / current.height, 0, 0);
 markPosition = drawWatermark(ctx, current, watermark);
 markHandle.hidden = !markPosition || $('WatermarkPanel').hidden || busy;
 if (markHandle.hidden) return;
 const {x, y, width: markWidth, height: markHeight} = markPosition;
 Object.assign(markHandle.style, {left: percent(x, current.width), top: percent(y, current.height),
  width: percent(markWidth, current.width), height: percent(markHeight, current.height)});
 markHandle.style.setProperty('--mark-angle', `${watermark.angle}deg`);
}

function syncWatermarkControls() {
 $('MarkText').value = watermark.text;
 for (const button of markModes) button.setAttribute('aria-pressed', String(button.dataset.markMode === watermark.mode));
 for (const [id, unit] of Object.entries(markSliders)) {
  const value = watermark[id.toLowerCase()];
  $(`Mark${id}`).value = value;
  $(`Mark${id}Value`).textContent = value + unit;
 }
 const tiled = watermark.mode === 'tile';
 $('MarkGapField').hidden = !tiled;
 $('MarkHint').textContent = tiled ? '平铺水印应用到全部页面' : '应用到全部页面 · 拖动画布上的水印可定位';
 $('MarkClear').disabled = !watermark.text;
}

function setWatermarkOpen(open) {
 $('WatermarkPanel').hidden = !open;
 $('Watermark').setAttribute('aria-expanded', String(open));
 if (open) choose(null);
 if (current) paintWatermark();
}

function setMenuOpen(id, open) {
 $(`${id}Menu`).hidden = !open;
 $(id).setAttribute('aria-expanded', String(open));
}

function closeMenus() {
 for (const id of ['InsertContent', 'More']) setMenuOpen(id, false);
}

function setLayersOpen(open) {
 $('Layers').hidden = !open;
 $('LayersToggle').setAttribute('aria-expanded', String(open));
}

function updateWorkspace(width) {
 const showDirect = width >= 620;
 const host = $(showDirect ? 'DirectActions' : 'MoreMenu');
 const active = document.activeElement;
 if (pageActions[0].parentElement !== host) {
  if (showDirect) host.append(...pageActions);
  else host.prepend(...pageActions);
  if (pageActions.includes(active)) (showDirect || !$('MoreMenu').hidden ? active : $('More')).focus({preventScroll: true});
 }
}

function moveWatermark(page, x, y) {
 watermark.x = clamp(x / page.width, 0, 1);
 watermark.y = clamp(y / page.height, 0, 1);
 paintWatermark();
}

function makePage({format = 'A4', landscape = false, sourceSize} = {}) {
 const size = format === 'source' ? sourceSize : pageSize(landscape, format);
 return {id: ++nextId, format, landscape, sourceSize, ...size, items: []};
}

function makePhotoItem(photo, rect) {
 ownedPhotos.add(photo);
 return {id: ++nextId, photo, crop: fullCrop(), brightness: 100, contrast: 100, ...rect};
}

function positionItem(node, item, page) {
 Object.assign(node.style, {left: percent(item.x, page.width), top: percent(item.y, page.height),
  width: percent(item.w, page.width), height: percent(item.h, page.height)});
}

function styleItem(node, item, page) {
 positionItem(node, item, page);
 if (node.dataset.item && item === selected) positionItem(selectionFrame, item, page);
 if (item.kind === 'text') {
  const content = node.firstElementChild;
  content.textContent = item.lines.join('\n');
  Object.assign(content.style, {font: textFont(item, item.size / page.width * 100, 'cqw'),
   lineHeight: TEXT_LINE_HEIGHT, color: item.color, textAlign: item.align});
  node.classList.toggle('empty', !item.text.trim());
  if (node.tabIndex === 0) node.setAttribute('aria-label', item.text.trim() || '空白文字框');
  return;
 }
 const frame = node.querySelector('.image-pdf-photo-frame');
 const sideways = turned(item.rotation);
 Object.assign(frame.style, {
  width: sideways ? percent(item.h, item.w) : '100%', height: sideways ? percent(item.w, item.h) : '100%',
  transform: `translate(-50%, -50%) rotate(${item.rotation || 0}deg)`
 });
 const image = frame.firstElementChild;
 Object.assign(image.style, {left: percent(-item.crop.x, item.crop.w), top: percent(-item.crop.y, item.crop.h),
  width: percent(1, item.crop.w), height: percent(1, item.crop.h),
  filter: `brightness(${item.brightness}%) contrast(${item.contrast}%)`});
}

function makeItemNode(item, page, interactive) {
 const text = item.kind === 'text';
 const node = element('div', `image-pdf-item image-pdf-${text ? 'text' : 'photo'}`);
 if (text) {
  if (!interactive && !item.text.trim()) node.hidden = true;
  node.append(element('span', 'image-pdf-text-content'));
 } else {
  const clip = element('div', 'image-pdf-photo-clip');
  const image = new Image(); image.src = item.photo.url; image.alt = ''; image.draggable = false;
  if (!interactive) image.loading = 'lazy';
  const frame = element('div', 'image-pdf-photo-frame');
  frame.append(image); clip.append(frame); node.append(clip);
 }
 if (interactive) {
  node.dataset.item = item.id; node.tabIndex = 0; node.setAttribute('role', 'button');
  if (!text) node.setAttribute('aria-label', item.photo.file.name);
  node.onpointerdown = event => startItemDrag(event, node, item);
  node.oncontextmenu = event => {
   event.preventDefault();
   if (!drag && !busy) editItem(item);
  };
  node.onkeydown = event => {
   if (busy || event.target !== node) return;
   if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); editItem(item); return; }
   moveWithKeys(event, node, item);
  };
 }
 styleItem(node, item, page);
 return node;
}

const layerName = item => item.photo ? item.photo.file.name : item.text.trim().replace(/\s+/g, ' ') || '空白文字框';

function paintLayers() {
 const scrollTop = layerList.scrollTop;
 layerList.replaceChildren(...[...current.items].reverse().map(item => {
  const row = button('', () => {
   if (busy || drag) return;
   choose(item);
   requestAnimationFrame(() => { if (selected === item) revealItem(item); });
  });
  row.className = 'image-pdf-layer-row';
  row.dataset.layer = item.id;
  const kind = element('span', 'image-pdf-layer-kind');
  kind.textContent = item.photo?.fromPdf ? 'PDF 页' : item.photo ? '图片' : '文字';
  const label = element('span', 'image-pdf-layer-label');
  label.textContent = row.title = layerName(item);
  row.append(kind, label);
  return row;
 }));
 if (!current.items.length) {
  const empty = element('p', 'subtle');
  empty.textContent = '本页还没有元素';
  layerList.append(empty);
 }
 layerList.scrollTop = scrollTop;
 $('LayerCount').textContent = current.items.length ? `${current.items.length} 个` : '';
}

function syncLayers() {
 const index = current.items.indexOf(selected);
 for (const row of layerList.querySelectorAll('[data-layer]')) {
  row.setAttribute('aria-pressed', String(Number(row.dataset.layer) === selected?.id));
  row.disabled = busy;
 }
 for (const control of layerOrder) {
  const towardFront = ['forward','front'].includes(control.dataset.layerMove);
  control.disabled = busy || index < 0 || index === (towardFront ? current.items.length - 1 : 0);
 }
}

function revealItem(item) {
 const scroll = $('Scroll');
 const viewport = scroll.getBoundingClientRect(), rect = itemNode(item).getBoundingClientRect();
 const distance = (a, b, first, last) => a < first + 10 || b - a > last - first - 20
  ? a - first - 10 : Math.max(0, b - last + 10);
 scroll.scrollBy(distance(rect.left, rect.right, viewport.left, viewport.left + scroll.clientWidth),
  distance(rect.top, rect.bottom, viewport.top, viewport.top + scroll.clientHeight));
}

function itemNode(item) {
 return paper.querySelector(`[data-item="${item.id}"]`);
}

function paintPages() {
 const host = $('PageList');
 const left = host.scrollLeft, top = host.scrollTop;
 host.replaceChildren(...pages.map((page, index) => {
  const tile = button('', () => { if (!busy) switchTo(page); });
  tile.className = 'image-pdf-page'; tile.dataset.page = page.id;
  tile.setAttribute('aria-current', page === current ? 'page' : 'false');
  const photos = page.items.filter(item => item.photo).length;
  const texts = page.items.filter(item => item.kind === 'text' && item.text.trim()).length;
  tile.setAttribute('aria-label', `第 ${index + 1} 页，${photos} 张图片${texts ? `，${texts} 处文字` : ''}`);
  const miniature = element('span', 'image-pdf-miniature');
  miniature.style.aspectRatio = `${page.width} / ${page.height}`;
  miniature.append(...page.items.map(item => makeItemNode(item, page, false)));
  const caption = element('span', 'image-pdf-page-caption');
  caption.textContent = `${index + 1} · ${photos} 图${texts ? ` ${texts} 文` : ''}`;
  const grip = element('span', 'image-pdf-page-grip'); grip.setAttribute('aria-hidden', 'true'); grip.title = '拖动调整页序';
  tile.append(miniature, caption, grip);
  tile.onpointerdown = event => startPageDrag(event, tile, page);
  tile.oncontextmenu = event => event.preventDefault();
  tile.ondragover = event => { if (!busy && event.dataTransfer.types.includes('Files')) event.preventDefault(); };
  tile.ondrop = event => {
   event.preventDefault();
   if (!busy) { switchTo(page); addFiles([...event.dataTransfer.files], 'page'); }
  };
  return tile;
 }));
 host.scrollLeft = left; host.scrollTop = top;
 $('PageCount').textContent = `${pages.length} 页`;
 $('Earlier').disabled = busy || pages[0] === current;
 $('Later').disabled = busy || pages.at(-1) === current;
 syncPageActions();
}

function paintPaperSize() {
 if (!current) return;
 const scroll = $('Scroll'), paper = $('Paper');
 if (!scroll.clientHeight || !scroll.clientWidth) return;
 const width = scroll.clientWidth - 36, height = scroll.clientHeight - 36;
 const baseline = Math.min(width, height * current.width / current.height);
 paper.style.width = `${Math.round(baseline * zoom)}px`;
 paper.style.aspectRatio = `${current.width} / ${current.height}`;
 $('ZoomValue').textContent = `${Math.round(zoom * 100)}%`;
 paintWatermark();
}

function choose(item, showControls = true) {
 selected = item;
 $('Paper').querySelectorAll('[data-item]').forEach(node => {
  const active = Number(node.dataset.item) === item?.id;
  node.classList.toggle('selected', active); node.setAttribute('aria-pressed', String(active));
 });
 selectionFrame.hidden = !item;
 if (item) positionItem(selectionFrame, item, current);
 syncLayers();
 if (!showControls) return;
 if (item && !$('WatermarkPanel').hidden) setWatermarkOpen(false);
 const text = item?.kind === 'text';
 $('Selection').hidden = !item || text;
 $('TextSelection').hidden = !text;
 if (!item) return;
 if (text) {
  $('TextValue').value = item.text;
  syncTextFont(item);
  $('TextSize').value = Math.round(item.size * 10) / 10;
  $('TextAlign').value = item.align;
  $('TextColor').value = item.color;
  $('TextBold').setAttribute('aria-pressed', String(item.bold));
  return;
 }
 $('PhotoName').textContent = item.photo.file.name;
 $('PhotoScale').value = Math.round(item.w / current.width * 100);
 $('Rotation').value = item.rotation || 0;
 $('MoveTo').replaceChildren(new Option('移到页面…', ''), ...pages.flatMap((page, i) =>
  page === current ? [] : [new Option(`第 ${i + 1} 页`, page.id)]));
 $('MoveTo').disabled = pages.length < 2;
}

function paintPaper() {
 paper.replaceChildren(...current.items.map(item => makeItemNode(item, current, true)));
 paper.append(markCanvas, paperEmpty, markHandle, selectionFrame, guideX, guideY);
 $('PageTitle').textContent = `第 ${pages.indexOf(current) + 1} 页`;
 sourceSizeOption.hidden = !current.sourceSize;
 $('Size').value = current.format === 'source' ? 'source' : `${current.format}:${current.landscape ? 'landscape' : 'portrait'}`;
 paintPaperSize(); choose(selected);
}

function paint() {
 const hasPages = pages.length > 0;
 $('Empty').hidden = hasPages; $('Work').hidden = !hasPages;
 refreshSave();
 $('Filename').hidden = $('Save').hidden = !hasPages;
 if (hasPages) { paintPages(); paintLayers(); paintPaper(); }
}

function switchTo(page, item = null) {
 if (page === current && item === null) return;
 closeMenus();
 current = page; selected = item;
 paint();
 $('Scroll').scrollTo(0, 0);
 $('PageList').querySelector('[aria-current="page"]')?.scrollIntoView({block: 'nearest', inline: 'nearest'});
}

function placePhotos(page, photos, quick) {
 const columns = quick || photos.length <= 2 ? 1 : Math.ceil(Math.sqrt(photos.length));
 const rows = Math.ceil(photos.length / columns);
 const margin = quick ? 24 : 21, gap = 10;
 const width = (page.width - margin * 2 - gap * (columns - 1)) / columns;
 const height = (page.height - margin * 2 - gap * (rows - 1)) / rows;
 return photos.map((photo, i) => {
  const rect = fit(photo.width / photo.height, width, height);
  rect.x += margin + i % columns * (width + gap);
  rect.y += margin + Math.floor(i / columns) * (height + gap);
  if (!quick && page.items.length && photos.length === 1) {
   rect.x += (page.items.length % 5) * 7; rect.y += (page.items.length % 5) * 7;
  }
  return makePhotoItem(photo, keepOnPage(rect, page));
 });
}

function setBusy(value) {
 busy = value;
 syncHistory();
 for (const id of ['Fast', 'New', 'Open', 'AddPhoto', 'AddText', 'DeletePage', 'Size', 'Rotation', 'InsertContent', 'More', 'Watermark', 'WatermarkPanel']) $(id).disabled = value;
 for (const control of $('TextSelection').querySelectorAll('textarea, input, select, button')) control.disabled = value;
 if (current) syncLayers();
 refreshSave();
 if (current) paintWatermark();
 $('Earlier').disabled = value || pages[0] === current;
 $('Later').disabled = value || pages.at(-1) === current;
 syncPageActions();
}

function syncPageActions() {
 const pageFull = pages.length >= MAX_PAGES;
 const photoFull = photoCount() >= MAX_PHOTOS;
 $('AddPage').disabled = busy || pageFull;
 $('Insert').disabled = busy || pageFull || photoFull;
 $('AddPdfContent').disabled = busy || photoFull;
}

function replaceProject(firstPages, name) {
 undo.length = redo.length = 0; editGroup = null;
 pages = firstPages;
 prunePhotos(); syncHistory();
 current = pages[0]; selected = null; zoom = 1;
 watermark = watermarkDefaults(); syncWatermarkControls(); setWatermarkOpen(false); closeMenus();
 $('Filename').value = name;
 $('Zoom').value = 100;
 paint(); $('Scroll').scrollTo(0, 0);
}

async function addPdf(file, mode) {
 if (!file || busy || drag) return;
 const target = current;
 setBusy(true);
 try {
  if (mode === 'open' && target && !await AppDialogs.confirm({
   title: '打开 PDF', message: '打开另一份 PDF 会替换当前排版。需要保留的话，请先导出 PDF。', accept: '打开'
  })) return;
  const availablePhotos = MAX_PHOTOS - photoCount();
  const capacity = mode === 'open' ? MAX_PAGES : mode === 'content'
   ? Math.min(9, availablePhotos) : Math.min(MAX_PAGES - pages.length, availablePhotos);
  if (capacity < 1) throw new Error('已达到页面或图片数量上限');
  status('正在打开 PDF…');
  const imported = await readPdf(file, capacity, (number, total) => status(`正在读取 PDF 第 ${number} / ${total} 页…`));
  if (mode === 'content' && target) {
   rememberEdit('插入 PDF 元素');
   const items = placePhotos(target, imported.map(({photo}) => photo), false);
   target.items.push(...items);
   selected = items.length === 1 ? items[0] : null;
   paint();
   if (selected) revealItem(selected);
   status(`已将 ${imported.length} 页添加为第 ${pages.indexOf(target) + 1} 页的元素`);
   return;
  }
  if (mode === 'insert' && target) rememberEdit('插入 PDF 页面');
  const added = imported.map(({width, height, photo}) => {
   const page = makePage({format: 'source', landscape: width > height, sourceSize: {width, height}});
   page.items.push(makePhotoItem(photo, {x: 0, y: 0, w: width, h: height}));
   return page;
  });
  if (mode === 'open' || !target) {
   replaceProject(added, file.name.replace(/\.pdf$/i, '').slice(0, 100) || '乐谱 PDF');
   status(`已打开 PDF，共 ${added.length} 页`);
  } else {
   const at = pages.indexOf(target) + 1;
   pages.splice(at, 0, ...added); switchTo(added[0]);
   status(`已在第 ${at} 页后插入 ${added.length} 页`);
  }
 } catch (error) {
  status(error.name === 'PasswordException' ? '此 PDF 受密码保护，请先解锁后再导入。' : `PDF 导入失败：${error.message || error}`);
 } finally { setBusy(false); }
}

async function addFiles(files, mode) {
 if (!files.length || busy || drag) return;
 const target = current;
 let capacity = MAX_PHOTOS - photoCount();
 if (mode === 'quick') capacity = Math.min(capacity, MAX_PAGES - pages.length);
 if (capacity < 1) { status('已达到 120 页或 160 张图片的上限'); return; }
 const loaded = [], failed = [];
 setBusy(true);
 try {
  for (const [i, file] of files.slice(0, capacity).entries()) {
   status(`正在读取 ${i + 1} / ${Math.min(files.length, capacity)} 张图片…`);
   try { loaded.push(await readPhoto(file)); }
   catch (error) { failed.push(`${file.name}（${error.message}）`); }
  }
  if (loaded.length) {
   if (target) rememberEdit(mode === 'quick' ? '插入图片页面' : '插入图片');
   if (!pages.length) $('Filename').value = loaded[0].file.name.replace(/\.[^.]+$/, '').slice(0, 100);
   if (mode === 'quick') {
    const added = loaded.map(photo => {
     const page = makePage(target || undefined); page.items = placePhotos(page, [photo], true); return page;
    });
    const first = target ? pages.indexOf(target) + 1 : pages.length;
    pages.splice(first, 0, ...added); current = added[0]; selected = null;
   } else {
    current = target || makePage();
    if (!target) pages.push(current);
    const items = placePhotos(current, loaded, false);
    current.items.push(...items); selected = items.length === 1 ? items[0] : null;
   }
   paint(); $('Scroll').scrollTo(0, 0);
  }
  const extra = files.length > capacity ? `，${files.length - capacity} 张超过容量` : '';
  status(`${loaded.length ? `已添加 ${loaded.length} 张` : '无法添加图片'}${failed.length ? `，有 ${failed.length} 张没读入：${failed.slice(0, 2).join('、')}` : ''}${extra}`);
 } finally { setBusy(false); }
}

function reorder(from, to) {
 if (busy || to < 0 || to >= pages.length || from === to) return;
 rememberEdit('调整页序');
 const [page] = pages.splice(from, 1);
 pages.splice(to, 0, page); paint();
 $('PageList').querySelector(`[data-page="${page.id}"]`)?.focus({preventScroll: true});
 status(`页面已移到第 ${to + 1} 页`);
}

function transfer(item, target) {
 if (busy || !target || target === current) return;
 rememberEdit('跨页移动元素');
 current.items.splice(current.items.indexOf(item), 1);
 setItemRect(item, keepOnPage({...item, x: (target.width - item.w) / 2, y: (target.height - item.h) / 2}, target));
 target.items.push(item); switchTo(target, item);
 status(`已移到第 ${pages.indexOf(target) + 1} 页`);
}

function track(event, node, hooks) {
 const pointer = event.pointerId;
 const gesture = {x: event.clientX, y: event.clientY, long: false, moved: false};
 drag = gesture;
 const timeout = setTimeout(() => { gesture.long = !gesture.moved; hooks.hold?.(gesture); }, 420);
 function trackMove(next) {
  if (next.pointerId !== pointer) return;
  const dx = next.clientX - gesture.x, dy = next.clientY - gesture.y;
  if (Math.hypot(dx, dy) > 6) gesture.moved = true;
  if (gesture.moved) hooks.move(next, gesture, dx, dy);
 }
 function finish(next) {
  if (next.pointerId !== pointer) return;
  clearTimeout(timeout); drag = null;
  node.removeEventListener('pointermove', trackMove);
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) node.removeEventListener(name, finish);
  if (next.type === 'pointerup') hooks.end(next, gesture);
  else hooks.cancel?.();
 }
 node.setPointerCapture(pointer);
 node.addEventListener('pointermove', trackMove);
 for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) node.addEventListener(name, finish);
}

markHandle.onpointerdown = event => {
 if (event.button !== 0 || busy || drag || !markPosition) return;
 event.preventDefault();
 markHandle.focus({preventScroll: true});
 const page = current, {x, y} = markPosition;
 const oldX = watermark.x, oldY = watermark.y;
 const bounds = $('Paper').getBoundingClientRect(), state = snapshot();
 track(event, markHandle, {
  move: (_, state, dx, dy) => moveWatermark(page, x + dx * page.width / bounds.width, y + dy * page.height / bounds.height),
  end: () => { if (watermark.x !== oldX || watermark.y !== oldY) rememberEdit('移动水印', state); },
  cancel: () => { watermark.x = oldX; watermark.y = oldY; paintWatermark(); }
 });
};
markHandle.onkeydown = event => {
 if (busy || !markPosition) return;
 const delta = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[event.key];
 if (!delta) return;
 event.preventDefault();
 const step = event.shiftKey ? 12 : 3;
 const state = snapshot();
 moveWatermark(current, markPosition.x + delta[0] * step, markPosition.y + delta[1] * step);
 if (watermark.x !== state.watermark.x || watermark.y !== state.watermark.y) rememberEdit('移动水印', state);
};

function targetAt(event) {
 const node = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-page]');
 return node && pages.find(page => page.id === Number(node.dataset.page));
}

function highlight(target) {
 for (const node of $('PageList').children) node.classList.toggle('drop-target', Number(node.dataset.page) === target?.id);
}

function dragLabel(text, event) {
 const ghost = $('DragLabel'); ghost.textContent = text; ghost.hidden = false;
 ghost.style.left = `${Math.min(event.clientX + 12, Math.max(0, innerWidth - 140))}px`;
 ghost.style.top = `${Math.min(event.clientY + 12, innerHeight - 34)}px`;
}

function clearTarget() { highlight(null); $('DragLabel').hidden = true; }

function startPageDrag(event, tile, page) {
 if (event.button !== 0 || busy || drag) return;
 if (event.pointerType === 'touch' && !event.target.closest('.image-pdf-page-grip')) return;
 function preview(next) {
  const target = targetAt(next);
  highlight(target !== page ? target : null);
  dragLabel(`移动第 ${pages.indexOf(page) + 1} 页`, next);
 }
 track(event, tile, {
  hold: state => { if (state.long) preview(event); },
  move: preview,
  end: (next, state) => {
   clearTarget();
   const target = targetAt(next);
   if (state.moved && target && target !== page) reorder(pages.indexOf(page), pages.indexOf(target));
  }, cancel: clearTarget
 });
}

function setItemRect(item, {x, y, w, h}, original = item) {
 if (item.kind === 'text') item.size = original.size * w / original.w;
 Object.assign(item, {x, y, w, h});
}

function resizeItem(item, original, width, page) {
 if (item.kind === 'text') {
  const point = original.w / original.size;
  width = clamp(width, point, TEXT_MAX_SIZE * point);
  return resize(original, width, page, point);
 }
 return resize(original, width, page);
}

function itemRectChanged(a, b) {
 return ['x', 'y', 'w', 'h'].some(key => Math.abs(a[key] - b[key]) > 1e-7);
}

function moveWithKeys(event, node, item) {
 const delta = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[event.key];
 if (!delta || busy || drag) return;
 event.preventDefault(); choose(item);
 const step = event.shiftKey ? 12 : 3;
 const rect = keepOnPage({...item, x: item.x + delta[0] * step, y: item.y + delta[1] * step}, current);
 if (!itemRectChanged(item, rect)) return;
 rememberEdit('移动元素'); setItemRect(item, rect);
 styleItem(node, item, current); paintPages();
}

function paintGuides(x = null, y = null) {
 guideX.hidden = x === null; guideY.hidden = y === null;
 if (x !== null) guideX.style.left = percent(x, current.width);
 if (y !== null) guideY.style.top = percent(y, current.height);
}

function startItemDrag(event, node, item) {
 if (event.button !== 0 || busy || drag) return;
 event.preventDefault();
 const resizing = node === resizeHandle;
 const text = item.kind === 'text';
 const page = current, before = {x: item.x, y: item.y, w: item.w, h: item.h, size: item.size};
 const bounds = paper.getBoundingClientRect(), visual = itemNode(item);
 const longTransfer = !text && node === visual;
 const others = page.items.filter(other => other !== item && (other.photo || other.text.trim()));
 const sx = page.width / bounds.width, sy = page.height / bounds.height;
 choose(item, false); node.focus({preventScroll: true});
 const stateBefore = snapshot();
 function finish() { clearTarget(); paintGuides(); paintPages(); choose(selected); }
 track(event, node, {
  hold: state => { if (state.long && longTransfer) dragLabel('拖到页面，或松手编辑', event); },
  move: (next, state, dx, dy) => {
   const target = resizing ? null : targetAt(next);
   if (!resizing && ((longTransfer && state.long) || target)) {
    paintGuides();
    setItemRect(item, before, before); styleItem(visual, item, page);
    highlight(target && target !== page ? target : null); dragLabel(text ? '移动文字' : '移动图片', next); return;
   }
   clearTarget();
   const x = dx * sx, y = dy * sy;
   const ratio = before.h / before.w;
   let rect = resizing ? resizeItem(item, before, before.w + (x + y * ratio) / (1 + ratio * ratio), page)
    : keepOnPage({...before, x: before.x + x, y: before.y + y}, page);
   if (!resizing && $('Snap').checked && !next.altKey) rect = snapRect(rect, page, others, 6 * sx, 6 * sy);
   paintGuides(rect.guideX, rect.guideY);
   setItemRect(item, rect, before); styleItem(visual, item, page);
  },
  end: (next, state) => {
   const target = !resizing && state.moved && targetAt(next);
   if (target && target !== page) { clearTarget(); paintGuides(); transfer(item, target); return; }
   if (itemRectChanged(item, before)) rememberEdit(resizing ? '缩放元素' : '移动元素', stateBefore);
   finish();
   if (!state.moved && state.long && node === visual) editItem(item);
  },
  cancel: () => { setItemRect(item, before, before); styleItem(visual, item, page); finish(); }
 });
}

for (const handle of [moveHandle, resizeHandle]) handle.onpointerdown = event => {
 if (selected) startItemDrag(event, handle, selected);
};
moveHandle.onkeydown = event => { if (selected) moveWithKeys(event, itemNode(selected), selected); };
resizeHandle.onkeydown = event => {
 if (!selected || busy || drag) return;
 const direction = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}[event.key];
 if (!direction) return;
 event.preventDefault();
 const rect = resizeItem(selected, selected, selected.w + direction * (event.shiftKey ? 12 : 3), current);
 if (!itemRectChanged(selected, rect)) return;
 rememberEdit('缩放元素'); setItemRect(selected, rect); styleItem(itemNode(selected), selected, current);
 choose(selected); paintPages();
};

function editItem(item) {
 if (item.kind !== 'text') { openEdit(item); return; }
 choose(item); $('TextValue').focus();
}

function updateCrop() {
 const {x, y, w, h} = draftCrop;
 Object.assign($('CropRect').style, {left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%`});
 for (const name of ['Brightness', 'Contrast']) $(`${name}Value`).textContent = `${$(name).value}%`;
 $('CropImage').style.filter = `brightness(${$('Brightness').value}%) contrast(${$('Contrast').value}%)`;
 const edges = [x, y, 1 - x - w, 1 - y - h];
 $('CropValues').textContent = edges.some(value => value > .001) ? `裁切范围 ${Math.round(w * 100)}% × ${Math.round(h * 100)}%` : '保留完整图片';
}

function openEdit(item) {
 if (busy || $('EditDialog').open) return;
 choose(item); editing = item; draftCrop = {...item.crop};
 $('EditName').textContent = item.photo.file.name;
 $('CropImage').src = item.photo.url;
 $('CropStage').style.aspectRatio = `${item.photo.width} / ${item.photo.height}`;
 $('CropStage').style.width = `min(100%, ${Math.min(500, 340 * item.photo.width / item.photo.height)}px)`;
 $('Brightness').value = item.brightness; $('Contrast').value = item.contrast;
 updateCrop(); $('EditDialog').showModal();
}

function startCropDrag(event) {
 if (event.button !== 0 || drag) return;
 event.preventDefault();
 const box = $('CropStage').getBoundingClientRect(), before = {...draftCrop};
 const handle = event.target.dataset.cropHandle || 'move';
 track(event, $('CropRect'), {
  move: (_, state, dx, dy) => { draftCrop = cropDrag(before, handle, dx / box.width, dy / box.height); updateCrop(); },
  end: () => {}, cancel: () => { draftCrop = before; updateCrop(); }
 });
}

function cropKey(event) {
 const delta = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[event.key];
 if (!delta) return;
 const step = event.shiftKey ? .05 : .01;
 event.preventDefault();
 draftCrop = cropDrag(draftCrop, event.target.dataset.cropHandle || 'move', delta[0] * step, delta[1] * step); updateCrop();
}

$('QuickFile').onchange = event => { const files = [...event.target.files]; event.target.value = ''; addFiles(files, 'quick'); };
$('PageFile').onchange = event => { const files = [...event.target.files]; event.target.value = ''; addFiles(files, 'page'); };
for (const [fileId, buttonId, mode] of [
 ['OpenFile', 'Open', 'open'], ['InsertFile', 'Insert', 'insert'], ['ContentFile', 'AddPdfContent', 'content']
]) {
 const input = $(fileId);
 $(buttonId).onclick = () => {
  if (mode === 'content') { closeMenus(); $('InsertContent').focus({preventScroll: true}); }
  input.click();
 };
 input.onchange = () => {
  const file = input.files[0]; input.value = '';
  addPdf(file, mode);
 };
}
$('Fast').onclick = () => $('QuickFile').click();
$('Empty').ondragover = event => {
 if (!busy && event.dataTransfer.types.includes('Files')) { event.preventDefault(); $('Empty').classList.add('drop-target'); }
};
$('Empty').ondragleave = event => { if (!$('Empty').contains(event.relatedTarget)) $('Empty').classList.remove('drop-target'); };
$('Empty').ondrop = event => {
 event.preventDefault(); $('Empty').classList.remove('drop-target');
 if (!busy) addFiles([...event.dataTransfer.files], 'quick');
};
$('New').onclick = async () => {
 if (busy || drag) return;
 if (pages.length && !await AppDialogs.confirm({title: '新建 PDF', message: '当前排版会清空。需要保留的话，请先导出 PDF。', accept: '新建'})) return;
 replaceProject([makePage()], '乐谱图片'); status('');
};
$('AddPage').onclick = () => {
 if (busy || drag || pages.length >= MAX_PAGES) return;
 rememberEdit('插入空白页');
 const page = makePage(current);
 pages.splice(pages.indexOf(current) + 1, 0, page); switchTo(page);
};
$('AddPhoto').onclick = () => { closeMenus(); $('InsertContent').focus({preventScroll: true}); $('PageFile').click(); };
$('AddText').onclick = () => {
 if (busy || drag) return;
 closeMenus(); rememberEdit('插入文字');
 const item = {id: ++nextId, kind: 'text', text: '', size: 36, bold: true, align: 'center', color: '#181b25',
  x: 0, y: current.height * .24};
 Object.assign(item, layoutText(textMetrics, item, current));
 item.x = (current.width - item.w) / 2;
 current.items.push(item); selected = item; paint();
 $('TextValue').focus();
};
for (const id of ['InsertContent', 'More']) {
 const trigger = $(id), menu = $(`${id}Menu`);
 trigger.onclick = () => {
  const open = menu.hidden;
  closeMenus(); setMenuOpen(id, open);
  if (open) menu.querySelector('button:not(:disabled)')?.focus({preventScroll: true});
 };
 trigger.parentElement.onkeydown = event => {
  if (event.key !== 'Escape' || menu.hidden) return;
  event.preventDefault(); setMenuOpen(id, false); trigger.focus();
 };
 document.addEventListener('click', event => {
  if (!menu.hidden && !trigger.parentElement.contains(event.target)) setMenuOpen(id, false);
 });
}
$('Undo').onclick = () => restoreEdit(undo, redo, '撤回');
$('Redo').onclick = () => restoreEdit(redo, undo, '重做');
document.addEventListener('keydown', event => {
 if ($('Panel').hidden || busy || drag || document.querySelector('dialog[open]') || event.defaultPrevented ||
  event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey) ||
  event.target.closest?.('textarea,input:not([type=range]),select,[contenteditable=true]')) return;
 const key = event.key.toLowerCase();
 if (key !== 'z' && key !== 'y') return;
 event.preventDefault();
 $(key === 'y' || event.shiftKey ? 'Redo' : 'Undo').click();
});

$('Snap').onchange = () => {
 try { localStorage.setItem(snapKey, $('Snap').checked ? 'on' : 'off'); } catch {}
 paintGuides();
};
$('LayersToggle').onclick = () => {
 if (!$('Layers').hidden) { $('LayersClose').click(); return; }
 closeMenus(); setLayersOpen(true);
 $('LayersClose').focus({preventScroll: true});
};
$('LayersClose').onclick = () => {
 setLayersOpen(false); $('LayersToggle').focus({preventScroll: true});
};
$('Layers').onkeydown = event => {
 if (event.key === 'Escape') { event.preventDefault(); $('LayersClose').click(); }
};
for (const control of layerOrder) control.onclick = () => {
 if (busy || drag || !selected || control.disabled) return;
 const items = current.items, from = items.indexOf(selected), last = items.length - 1;
 const to = {forward: from + 1, backward: from - 1, front: last, back: 0}[control.dataset.layerMove];
 rememberEdit('调整图层');
 items.splice(from, 1); items.splice(to, 0, selected);
 paint();
 if (control.disabled) layerList.querySelector('[aria-pressed=true]')?.focus({preventScroll: true});
};
$('Watermark').onclick = () => {
 closeMenus();
 const open = $('WatermarkPanel').hidden;
 setWatermarkOpen(open);
 $(open ? 'MarkText' : $('Watermark').parentElement === $('MoreMenu') ? 'More' : 'Watermark').focus({preventScroll: true});
};
$('MarkText').oninput = () => {
 const text = $('MarkText').value.trim();
 if (busy || watermark.text === text) return;
 rememberInput($('MarkText'), '编辑水印'); watermark.text = text;
 $('MarkClear').disabled = !watermark.text;
 refreshSave(); paintWatermark();
};
$('MarkClear').onclick = () => {
 if (busy || !watermark.text) return;
 rememberEdit('清除水印');
 watermark.text = ''; syncWatermarkControls(); refreshSave(); paintWatermark(); $('MarkText').focus();
};
for (const button of markModes) button.onclick = () => {
 if (busy || watermark.mode === button.dataset.markMode) return;
 rememberEdit('调整水印'); watermark.mode = button.dataset.markMode;
 syncWatermarkControls(); paintWatermark();
};
for (const [id, unit] of Object.entries(markSliders)) {
 const slider = $(`Mark${id}`);
 slider.oninput = () => {
  const field = id.toLowerCase(), value = Number(slider.value);
  if (busy || watermark[field] === value) return;
  rememberInput(slider, '调整水印'); watermark[field] = value;
  $(`Mark${id}Value`).textContent = slider.value + unit;
  paintWatermark();
 };
}
paperEmpty.onclick = () => { if (!busy) $('PageFile').click(); };
$('Earlier').onclick = () => reorder(pages.indexOf(current), pages.indexOf(current) - 1);
$('Later').onclick = () => reorder(pages.indexOf(current), pages.indexOf(current) + 1);
$('DeletePage').onclick = async () => {
 if (busy || drag) return;
 closeMenus();
 ($('DeletePage').parentElement === $('MoreMenu') ? $('More') : $('DeletePage')).focus({preventScroll: true});
 if (current.items.length && !await AppDialogs.confirm({title: '删除页面', message: '该页上的图片和文字会从排版中移除。', accept: '删除'})) return;
 rememberEdit('删除页面');
 const index = pages.indexOf(current);
 pages.splice(index, 1); if (!pages.length) pages.push(makePage(current));
 current = pages[Math.min(index, pages.length - 1)]; selected = null; paint();
};
$('Size').onchange = () => {
 if (busy || drag) return;
 rememberEdit('调整纸张尺寸');
 const previous = {...current};
 const [format, direction] = $('Size').value.split(':');
 const size = format === 'source' ? current.sourceSize : pageSize(direction === 'landscape', format);
 Object.assign(current, {format, landscape: size.width > size.height}, size);
 for (const item of current.items) {
  const scale = Math.min(current.width / previous.width, current.height / previous.height);
  const w = item.w * scale, h = item.h * scale;
  const x = (item.x + item.w / 2) / previous.width * current.width - w / 2;
  const y = (item.y + item.h / 2) / previous.height * current.height - h / 2;
  setItemRect(item, keepOnPage({x, y, w, h}, current));
  if (item.kind === 'text' && item.size > TEXT_MAX_SIZE) {
   setItemRect(item, resizeItem(item, item, item.w, current));
  }
 }
 paint();
};
$('Zoom').oninput = () => { zoom = Number($('Zoom').value) / 100; paintPaperSize(); };
$('Fit').onclick = () => { $('Zoom').value = 100; $('Zoom').dispatchEvent(new Event('input')); $('Scroll').scrollTo(0, 0); };
$('Paper').onclick = event => { if (!busy && !event.target.closest('[data-item],.image-pdf-selection-frame')) choose(null); };
$('Scroll').ondragover = event => { if (!busy && event.dataTransfer.types.includes('Files')) event.preventDefault(); };
$('Scroll').ondrop = event => { event.preventDefault(); if (!busy) addFiles([...event.dataTransfer.files], 'page'); };
$('PhotoScale').oninput = () => {
 if (busy || !selected?.photo) return;
 const rect = resize(selected, Number($('PhotoScale').value) / 100 * current.width, current);
 if (!itemRectChanged(selected, rect)) return;
 rememberInput($('PhotoScale'), '缩放图片'); Object.assign(selected, rect);
 styleItem($('Paper').querySelector('.image-pdf-photo.selected'), selected, current);
};
$('PhotoScale').onchange = () => { paintPages(); choose(selected); };
$('Rotation').onchange = () => {
 if (busy || drag || !selected?.photo) return;
 const rotation = Number($('Rotation').value);
 if (rotation === (selected.rotation || 0)) return;
 rememberEdit('旋转图片'); rotatePhoto(selected, rotation, current);
 paint();
};
$('MoveTo').onchange = () => { if (!busy && selected) transfer(selected, pages.find(page => page.id === Number($('MoveTo').value))); };
$('Edit').onclick = () => { if (selected) openEdit(selected); };
function removeSelected() {
 if (busy || !selected) return;
 const photo = selected.photo;
 rememberEdit(photo ? '移除图片' : '移除文字');
 current.items.splice(current.items.indexOf(selected), 1); selected = null; paint();
 $('InsertContent').focus({preventScroll: true});
}
$('RemovePhoto').onclick = $('RemoveText').onclick = removeSelected;

function updateText(changes, reflow = false, control = null) {
 const item = selected;
 if (busy || item?.kind !== 'text' || Object.keys(changes).every(key => changes[key] === item[key])) return;
 if (control) rememberInput(control, '编辑文字');
 else rememberEdit('编辑文字');
 Object.assign(item, changes);
 if (reflow) {
  const rect = layoutText(textMetrics, item, current);
  const anchor = item.align === 'center' ? .5 : item.align === 'right' ? 1 : 0;
  rect.x = clamp(item.x + (item.w - rect.w) * anchor, 0, current.width - rect.w);
  Object.assign(item, rect);
  $('TextSize').value = Math.round(item.size * 10) / 10;
 }
 styleItem($('Paper').querySelector('.image-pdf-text.selected'), item, current);
 const row = layerList.querySelector(`[data-layer="${item.id}"]`);
 if (row && Object.hasOwn(changes, 'text')) row.querySelector('.image-pdf-layer-label').textContent = row.title = layerName(item);
 refreshSave();
}
$('TextValue').oninput = () => updateText({text: $('TextValue').value.replace(/\t/g, ' ')}, true, $('TextValue'));
$('TextValue').onchange = paintPages;
fontSelect.onchange = async () => {
 const item = selected;
 if (busy || item?.kind !== 'text') return;
 const family = fontSelect.value;
 if (family === customFont) {
  fontName.hidden = false; fontName.value = item.font || ''; fontName.focus(); fontName.select();
  return;
 }
 if (family === readFonts) {
  syncTextFont(item);
  try {
   const fonts = await window.queryLocalFonts();
   const names = [...new Set(fonts.map(font => font.family))].sort((a,b) => a.localeCompare(b, 'zh-CN'));
   for (const name of names) addFontOption(name);
   status(`已读取 ${names.length} 个本机字体系列，可在字体选项中选择。`);
  } catch {
   status('无法读取本机字体列表，可选择常见字体或输入已安装的字体名称。');
  }
  return;
 }
 fontName.hidden = true;
 updateText({font: family}, true); paintPages();
};
fontName.onchange = () => {
 if (busy || selected?.kind !== 'text') return;
 const family = fontName.value.replace(/[\x00-\x1f\x7f]/g, '').trim();
 if (family === customFont || family === readFonts) return;
 updateText({font: family}, true); paintPages();
 addFontOption(family); fontSelect.value = family;
};
fontName.onkeydown = event => {
 if (event.key === 'Enter') { event.preventDefault(); fontSelect.focus(); }
};
fontName.onblur = () => { if (selected?.kind === 'text') syncTextFont(selected); };
$('TextSize').onchange = () => {
 const size = $('TextSize').valueAsNumber;
 if (selected?.kind === 'text' && Number.isFinite(size)) {
  updateText({size: clamp(size, 1, TEXT_MAX_SIZE)}, true);
  paintPages();
 } else if (selected?.kind === 'text') $('TextSize').value = Math.round(selected.size * 10) / 10;
};
$('TextAlign').onchange = () => { updateText({align: $('TextAlign').value}); paintPages(); };
$('TextColor').oninput = () => updateText({color: $('TextColor').value}, false, $('TextColor'));
$('TextColor').onchange = paintPages;
for (const id of ['TextValue', 'TextColor', 'PhotoScale', 'MarkText', ...Object.keys(markSliders).map(name => `Mark${name}`)]) {
 const control = $(id);
 for (const event of ['change', 'blur']) control.addEventListener(event, () => { if (editGroup === control) editGroup = null; });
}
$('TextBold').onclick = () => {
 if (selected?.kind !== 'text') return;
 updateText({bold: !selected.bold}, true);
 $('TextBold').setAttribute('aria-pressed', String(selected.bold)); paintPages();
};
$('CropRect').onpointerdown = startCropDrag;
$('CropRect').onkeydown = cropKey;
for (const name of ['Brightness', 'Contrast']) $(name).oninput = updateCrop;
$('ResetEdit').onclick = () => { draftCrop = fullCrop(); $('Brightness').value = $('Contrast').value = 100; updateCrop(); };
$('ApplyEdit').onclick = () => {
 if (!editing) return;
 const brightness = Number($('Brightness').value), contrast = Number($('Contrast').value);
 if (brightness !== editing.brightness || contrast !== editing.contrast ||
  Object.keys(draftCrop).some(key => draftCrop[key] !== editing.crop[key])) {
  rememberEdit('编辑图片');
  applyCrop(editing, draftCrop, current);
  Object.assign(editing, {brightness, contrast});
 }
 $('EditDialog').close(); paint(); $('Edit').focus({preventScroll: true});
};
$('CancelEdit').onclick = () => $('EditDialog').close();
$('EditDialog').onclose = () => { editing = null; $('CropImage').removeAttribute('src'); };

$('Save').onclick = async () => {
 if ($('Save').disabled) return;
 const mark = {...watermark};
 const snapshot = pages.map(page => ({...page, watermark: mark, items: page.items.map(item => ({...item}))}));
 const name = ($('Filename').value.trim().replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').trim().replace(/\.pdf$/i, '') || '乐谱图片') + '.pdf';
 setBusy(true);
 try {
  const blob = await writePdf(snapshot, (page, index) => {
   status(`正在生成第 ${index + 1} / ${snapshot.length} 页…`);
   return renderPage(page, 240);
  });
  status('PDF 已生成，请选择保存位置');
  const saved = await Platform.saveBlob(blob, name, 'application/pdf');
  status(saved === false ? '已取消保存' : Platform.kind === 'android' ? '请在系统文件窗口确认保存' : `PDF 已导出，共 ${snapshot.length} 页`);
 } catch (error) { status(`导出失败：${error.message || error}`); }
 finally { setBusy(false); }
};
new ResizeObserver(paintPaperSize).observe($('Scroll'));
new ResizeObserver(([entry]) => updateWorkspace(entry.contentRect.width)).observe(workspace);
syncWatermarkControls();
syncHistory();
paint();
})();
// Modified by AI on 2026-12-02 09:24:33
