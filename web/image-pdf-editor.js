'use strict';
(() => {
const $ = id => document.getElementById(`imagePdf${id}`);
const paperEmpty = $('PaperEmpty');
const {PAPER_SIZES, TEXT_LINE_HEIGHT, TEXT_MAX_SIZE, pageSize, fullCrop, clamp, fit, keepOnPage, snapRect, resize, applyCrop,
 cropDrag, readPhoto, readPdf, rotatePhoto, turned, writePdf, renderPage, drawWatermark, textFont, layoutText} = ImagePdf;
const {isMark, markGeometry, shapes} = ImagePdf;
const svgNS = 'http://www.w3.org/2000/svg';
const svgNode = name => document.createElementNS(svgNS,name);
const markName = item => item.kind === 'ink' ? '手写笔迹' : shapes[item.shape][0];
const MAX_PAGES = 120, MAX_PHOTOS = 160;
let pages = [], current = null, selected = null, busy = false, editing = null;
let drawTool = null, shapeType = 'rect';
let draftCrop, zoom = 1, drag = null, nextId = 0;
const button = (text, action) => {
 const node = document.createElement('button');
 node.type = 'button'; node.textContent = text; node.onclick = action;
 return node;
};
const element = (tag, className) => Object.assign(document.createElement(tag), {className});
const actionBar = $('Create').closest('.image-pdf-actions');
const editorHeader = actionBar.parentElement;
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
try { $('Snap').selected = localStorage.getItem(snapKey) !== 'off'; } catch {}
const status = message => { $('Status').textContent = message; };
const photoCount = () => pages.reduce((sum, page) => sum + page.items.filter(item => item.photo).length, 0);
const textMetrics = document.createElement('canvas').getContext('2d');
const fontSelect = $('TextFont'), fontName = $('FontName');
const {customFont, readFonts, addFontOption, loadFonts} = SystemFonts.populate(fontSelect);
function syncTextFont(item) {
 if (item.font) addFontOption(item.font);
 fontSelect.value = item.font || '';
 fontName.hidden = true;
}
const percent = (value, total) => `${value / total * 100}%`;
const watermarkDefaults = () => ({text: '', mode: 'single', size: 36, angle: 0, opacity: 20, gap: 52, x: .5, y: .5});
const markSliders = {Size: ' pt', Angle: '°', Opacity: '%', Gap: ' pt'};
const markModes = $('MarkModes').querySelectorAll('[data-mark-mode]');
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
let undo = [], redo = [], ownedPhotos = new Set();
let concertSession = null;
function editorBlocked(){
 return concertSession ? !concertSession.matches(':modal') || !!document.querySelector('md-dialog[open],#imagePdfEditDialog[open]') :
  !!document.querySelector('dialog[open],md-dialog[open]');
}
let editGroup = null;

function snapshot() {
 return {pages: pages.map(page => ({...page, items: page.items.map(item => ({...item}))})),
  pageId: current?.id, itemId: selected?.id, watermark: {...watermark}};
}

function prunePhotos() {
 const keep = new Set();
 for (const documentPages of [pages, ...undo.map(entry => entry.state.pages), ...redo.map(entry => entry.state.pages)]) {
  for (const page of documentPages) for (const item of page.items) if (item.photo) {
   keep.add(item.photo);
   if (item.photo.source) keep.add(item.photo.source);
  }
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
 if (busy || drag || !from.length || editorBlocked()) return;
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
  page.items.some(item => item.kind !== 'text' || item.text.trim())));
}

function paintWatermark() {
 const paper = $('Paper'), visible = Boolean(watermark.text);
 markCanvas.hidden = !visible;
 paperEmpty.hidden = visible || !!drawTool || current.items.length > 0;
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
 $('MarkModes').title = $('MarkHint').textContent;
 $('MarkClear').disabled = !watermark.text;
}

function setWatermarkOpen(open) {
 $('WatermarkPanel').hidden = !open;
 $('Watermark').setAttribute('aria-expanded', String(open));
 if (open) choose(null);
 if (current) paintWatermark();
}

const closeMenus = () => window.AppControls.closeMenu();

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
 if (isMark(item)) {
  const svg = node.firstElementChild, geometry = markGeometry(item);
  svg.setAttribute('viewBox',geometry.box.join(' '));
  svg.firstChild.setAttribute('d',geometry.path); svg.firstChild.setAttribute('fill',item.color);
  return;
 }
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
  filter: item.brightness === 100 && item.contrast === 100 ? 'none' : `brightness(${item.brightness}%) contrast(${item.contrast}%)`});
}

function makeItemNode(item, page, interactive) {
 const text = item.kind === 'text';
 const node = element('div', `image-pdf-item image-pdf-${item.kind || 'photo'}`);
 if (isMark(item)) {
  const svg = svgNode('svg'); svg.setAttribute('preserveAspectRatio','none');
  svg.setAttribute('aria-hidden','true'); svg.append(svgNode('path')); node.append(svg);
 } else if (text) {
  if (!interactive && !item.text.trim()) node.hidden = true;
  node.append(element('span', 'image-pdf-text-content'));
 } else {
  const clip = element('div', 'image-pdf-photo-clip');
  const image = new Image(); image.alt = ''; image.draggable = false;
  if (!interactive) image.loading = 'lazy';
  image.decoding = 'async';
  image.src = (!interactive && item.photo.thumbnail) || item.photo.url;
  const frame = element('div', 'image-pdf-photo-frame');
  frame.append(image); clip.append(frame); node.append(clip);
 }
 if (interactive) {
  node.dataset.item = item.id; node.tabIndex = 0; node.setAttribute('role', 'button');
  if (!text) node.setAttribute('aria-label', layerName(item));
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

const layerName = item => isMark(item) ? markName(item) : item.photo ? item.photo.file.name : item.text.trim().replace(/\s+/g, ' ') || '空白文字框';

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
  kind.textContent = isMark(item) ? (item.kind === 'shape' ? '形状' : '笔迹') : item.photo?.fromPdf ? 'PDF 页' : item.photo ? '图片' : '文字';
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
  const marks = page.items.filter(isMark).length;
  const texts = page.items.filter(item => item.kind === 'text' && item.text.trim()).length;
  tile.setAttribute('aria-label', `第 ${index + 1} 页，${photos} 张图片${texts ? `，${texts} 处文字` : ''}${marks ? `，${marks} 处标注` : ''}`);
  const miniature = element('span', 'image-pdf-miniature');
  miniature.style.aspectRatio = `${page.width} / ${page.height}`;
  miniature.append(...page.items.map(item => makeItemNode(item, page, false)));
  const caption = element('span', 'image-pdf-page-caption');
  caption.textContent = `${index + 1} · ${photos} 图${texts ? ` ${texts} 文` : ''}${marks ? ` ${marks} 标注` : ''}`;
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
 stopMarkTool();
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
 $('Selection').hidden = !item?.photo;
 syncMarkTools();
 $('TextSelection').hidden = !text;
 if (!item || isMark(item)) return;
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
 $('Rotation').value = String(item.rotation || 0);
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
 stopMarkTool();
 const hasPages = pages.length > 0;
 const actionsParent = hasPages ? editorHeader : $('Start');
 if (actionBar.parentElement !== actionsParent) actionsParent.append(actionBar);
 $('Empty').hidden = hasPages; $('Work').hidden = !hasPages;
 refreshSave();
 $('Rename').hidden = $('Save').hidden = !hasPages;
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

function showImportProgress(message, number = 0, total = 0) {
 const bar = $('ImportBar');
 if (total > 1) { bar.max = total; bar.value = number - 1; }
 else bar.removeAttribute('value');
 $('ImportLabel').textContent = message;
 $('ImportProgress').hidden = false;
}

function setBusy(value) {
 if (!value) $('ImportProgress').hidden = true;
 if (value) stopMarkTool();
 busy = value;
 syncHistory();
 for (const id of ['Create', 'Rename', 'AddPhoto', 'AddText', 'DeletePage', 'Size', 'Rotation', 'Magnify', 'InsertContent', 'More', 'Watermark', 'WatermarkPanel']) $(id).disabled = value;
 for (const control of $('TextSelection').querySelectorAll('textarea, input, app-option-select, md-filled-text-field, button, md-outlined-select, md-outlined-button, md-text-button')) control.disabled = value;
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
 $('Filename').textContent = name;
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
  showImportProgress('正在打开 PDF…');
  const imported = await readPdf(file, capacity, (number, total) => showImportProgress(`正在读取 PDF 第 ${number} / ${total} 页…`, number, total));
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
 const capacity = mode === 'quick' ? Math.min(MAX_PHOTOS, MAX_PAGES) : MAX_PHOTOS - photoCount();
 if (capacity < 1) { status('已达到 120 页或 160 张图片的上限'); return; }
 const loaded = [], failed = [];
 setBusy(true);
 try {
  if (mode === 'quick' && target && !await AppDialogs.confirm({title:'从图片新建 PDF', message:'新建会替换当前排版。需要保留的话，请先导出 PDF。', accept:'新建'})) return;
  const batch = files.slice(0, capacity);
  for (const [i, file] of batch.entries()) {
   showImportProgress(`正在导入图片 · ${i + 1} / ${batch.length}`, i + 1, batch.length);
   try { loaded.push(await readPhoto(file)); }
   catch (error) { failed.push(`${file.name}（${error.message}）`); }
  }
  if (loaded.length) {
   const name = loaded[0].file.name.replace(/\.[^.]+$/, '').slice(0, 100) || '乐谱图片';
   if (mode === 'quick') {
    const added = loaded.map(photo => {
     const page = makePage(); page.items = placePhotos(page, [photo], true); return page;
    });
    replaceProject(added, name);
   } else {
    if (target) rememberEdit('插入图片');
    else $('Filename').textContent = name;
    current = target || makePage();
    if (!target) pages.push(current);
    const items = placePhotos(current, loaded, false);
    current.items.push(...items); selected = items.length === 1 ? items[0] : null;
    paint(); $('Scroll').scrollTo(0, 0);
   }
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
 const page = current, before = {x: item.x, y: item.y, w: item.w, h: item.h, size: item.size};
 const bounds = paper.getBoundingClientRect(), visual = itemNode(item);
 const longTransfer = !!item.photo && node === visual;
 const others = page.items.filter(other => other !== item && (other.kind !== 'text' || other.text.trim()));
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
    highlight(target && target !== page ? target : null); dragLabel('移动'+layerName(item), next); return;
   }
   clearTarget();
   const x = dx * sx, y = dy * sy;
   let rect;
   if (!resizing) rect = keepOnPage({...before, x: before.x + x, y: before.y + y}, page);
   else if (item.kind === 'shape') rect = {...before, w:clamp(before.w+x,1,page.width-before.x), h:clamp(before.h+y,1,page.height-before.y)};
   else {
    const ratio = before.h / before.w;
    rect = resizeItem(item, before, before.w + (x + y * ratio) / (1 + ratio * ratio), page);
   }
   if (!resizing && $('Snap').selected && !next.altKey) rect = snapRect(rect, page, others, 6 * sx, 6 * sy);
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
 if (isMark(item)) { choose(item); $('Fill').focus(); return; }
 if (item.kind !== 'text') { openEdit(item); return; }
 choose(item); $('TextValue').focus();
}

function updateCrop() {
 const {x, y, w, h} = draftCrop;
 Object.assign($('CropRect').style, {left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%`});
 for (const name of ['Brightness', 'Contrast']) $(`${name}Value`).textContent = `${$(name).value}%`;
 $('CropStack').style.filter = `brightness(${$('Brightness').value}%) contrast(${$('Contrast').value}%)`;
 $('After').style.filter = $('CropStack').style.filter;
 const edges = [x, y, 1 - x - w, 1 - y - h];
 $('CropValues').textContent = edges.some(value => value > .001) ? `裁切范围 ${Math.round(w * 100)}% × ${Math.round(h * 100)}%` : '保留完整图片';
}

let enhanceJob, draftPhoto, detailPoint;
function discardEnhancement() {
 enhanceJob?.abort();
 enhanceJob = null;
 if (draftPhoto?.mode && !ownedPhotos.has(draftPhoto)) URL.revokeObjectURL(draftPhoto.url);
 draftPhoto = null;
}
function paintDetail() {
 if (!editing || !draftPhoto?.mode) { $('Compare').hidden = true; return; }
 const source = draftPhoto.source;
 $('Compare').hidden = false;
 for (const [node, url] of [[$('Before'),source.url],[$('After'),source.url],[$('After').firstElementChild,draftPhoto.url]]) {
  const w = 2*source.width, h = 2*source.height;
  const offset = (box, size, point) => size < box ? (box-size)/2 : clamp(box/2 - size*point, box-size, 0);
  node.style.backgroundImage = 'url("' + url + '")';
  node.style.backgroundSize = w + 'px ' + h + 'px';
  node.style.backgroundPosition = offset(node.clientWidth, w, detailPoint.x) + 'px ' + offset(node.clientHeight, h, detailPoint.y) + 'px';
 }
 $('After').style.filter = $('CropStack').style.filter;
}
function adjustStrength() {
 const value = Number($('Strength').value);
 $('StrengthValue').textContent = value + '%';
 $('CropEffect').style.opacity = $('After').firstElementChild.style.opacity = value / 100;
}
$('Strength').oninput = adjustStrength;

async function selectEnhancement() {
 discardEnhancement();
 const source = editing.photo.source || editing.photo, mode = $('Enhance').value;
 const job = enhanceJob = new AbortController();
 $('ApplyEdit').disabled = true;
 $('CropImage').src = source.url;
 $('CropEffect').hidden = true;
 $('StrengthRow').hidden = !mode;
 adjustStrength();
 $('Compare').hidden = true;
 $('EnhanceStatus').textContent = mode ? '正在处理…' : '';
 try {
  const result = !mode ? source : mode === editing.photo.mode && (editing.strength ?? 100) === 100 ? editing.photo :
   await ImagePdf.enhanceScore(source, mode, job.signal, percent => {
    if (!job.signal.aborted) $('EnhanceStatus').textContent = '正在处理 ' + percent + '%';
   });
  if (job.signal.aborted) {
   if (result.mode && !ownedPhotos.has(result)) URL.revokeObjectURL(result.url);
   return;
  }
  draftPhoto = result;
  if (mode) $('CropEffect').src = result.url;
  $('CropEffect').hidden = !mode;
  $('EnhanceStatus').textContent = mode ? result.width + ' × ' + result.height + ' 像素' : '';
  paintDetail();
  $('ApplyEdit').disabled = false;
 } catch (error) {
  if (job.signal.aborted) return;
  $('EnhanceStatus').textContent = '处理失败：' + (error.message || error);
 }
}
$('Enhance').onchange = selectEnhancement;
$('CropStage').addEventListener('click', event => {
 if (!draftPhoto?.mode || event.target.closest('button,md-text-button,md-outlined-button,md-filled-button')) return;
 const box = $('CropStage').getBoundingClientRect();
 detailPoint = {x:clamp((event.clientX-box.left)/box.width,0,1), y:clamp((event.clientY-box.top)/box.height,0,1)};
 paintDetail();
});
new ResizeObserver(paintDetail).observe($('Before'));

function openEdit(item) {
 if (busy || $('EditDialog').open) return;
 if (editing) clearEditPreview();
 choose(item); editing = item; draftCrop = {...item.crop};
 $('EditName').textContent = item.photo.file.name;
 detailPoint = {x:item.crop.x + item.crop.w/2, y:item.crop.y + item.crop.h/2};
 $('Enhance').value = item.enhanceMode || item.photo.mode || '';
 $('Strength').value = item.strength ?? 100;
 $('CropStage').style.aspectRatio = `${item.photo.width} / ${item.photo.height}`;
 $('CropStage').style.width = `min(100%, ${Math.min(500, 340 * item.photo.width / item.photo.height)}px)`;
 $('Brightness').value = item.brightness; $('Contrast').value = item.contrast;
 updateCrop(); $('EditDialog').showModal(); selectEnhancement();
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
window.AppControls.bindMenu($('Create'), $('CreateMenu'), {focusFirst:true});
$('CreateMenu').addEventListener('click', event => {
 if (event.target.closest('md-list-item')) window.AppControls.closeMenu(true);
}, true);
$('Rename').onclick = async () => {
 const name = await AppDialogs.askName($('Filename').textContent, {title:'修改 PDF 文件名', label:'文件名', accept:'确定', maxLength:100});
 if (name) $('Filename').textContent = name;
};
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
 window.AppControls.bindMenu($(id), $(id + 'Menu'), {focusFirst:true});
}
$('Undo').onclick = () => restoreEdit(undo, redo, '撤回');
$('Redo').onclick = () => restoreEdit(redo, undo, '重做');
document.addEventListener('keydown', event => {
 if ($('Panel').hidden || busy || drag || editorBlocked() || event.defaultPrevented ||
  event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey) ||
  event.target.closest?.('textarea,input:not([type=range]),app-option-select,md-filled-text-field,md-outlined-select,[contenteditable=true]')) return;
 const key = event.key.toLowerCase();
 if (key !== 'z' && key !== 'y') return;
 event.preventDefault();
 $(key === 'y' || event.shiftKey ? 'Redo' : 'Undo').click();
});

$('Snap').onchange = () => {
 try { localStorage.setItem(snapKey, $('Snap').selected ? 'on' : 'off'); } catch {}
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
 const slider = $(`Mark${id}`), trigger = $(`Mark${id}Button`), menu = $(`Mark${id}Menu`);
 window.AppControls.bindMenu(trigger, menu);
 trigger.addEventListener('click', () => { if (!menu.hidden) slider.focus(); });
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
 if (current.items.length && !await AppDialogs.confirm({title: '删除页面', message: '该页上的元素会从排版中移除。', accept: '删除'})) return;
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
paper.addEventListener('pointerdown',event => { if (!busy && event.target === paper) choose(null); });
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
 rememberEdit(isMark(selected) ? '移除标注' : photo ? '移除图片' : '移除文字');
 current.items.splice(current.items.indexOf(selected), 1); selected = null; paint();
 $('InsertContent').focus({preventScroll: true});
}
$('RemoveMark').onclick = $('RemovePhoto').onclick = $('RemoveText').onclick = removeSelected;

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
   const count = await loadFonts();
   status(`已读取 ${count} 个本机字体系列，可在字体选项中选择。`);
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
$('ResetEdit').onclick = () => { draftCrop = fullCrop(); $('Brightness').value = $('Contrast').value = 100; $('Enhance').value = ''; $('Strength').value = 100; updateCrop(); selectEnhancement(); };
$('ApplyEdit').onclick = async () => {
 if (!editing || !draftPhoto || $('ApplyEdit').disabled) return;
 const brightness = Number($('Brightness').value), contrast = Number($('Contrast').value);
 const mode = $('Enhance').value, strength = mode ? Number($('Strength').value) : 100;
 const effectChanged = mode !== (editing.enhanceMode || editing.photo.mode || '') || strength !== (editing.strength ?? 100);
 const job = enhanceJob;
 try {
  $('ApplyEdit').disabled = true;
  if (effectChanged || brightness !== editing.brightness || contrast !== editing.contrast ||
   Object.keys(draftCrop).some(key => draftCrop[key] !== editing.crop[key])) {
   let photo = editing.photo;
   if (effectChanged) {
    photo = mode ? await ImagePdf.mixScore(draftPhoto.source, draftPhoto, strength, job.signal) : draftPhoto;
    if (job.signal.aborted || strength !== (mode ? Number($('Strength').value) : 100)) {
     if (photo !== draftPhoto && photo.mode && !ownedPhotos.has(photo)) URL.revokeObjectURL(photo.url);
     return;
    }
   }
   rememberEdit('编辑图片');
   applyCrop(editing, draftCrop, current);
   ownedPhotos.add(photo);
   Object.assign(editing, {photo, enhanceMode:mode, strength, brightness, contrast});
  }
  $('EditDialog').close(); paint(); $('Edit').focus({preventScroll:true});
 } catch (error) {
  if (!job.signal.aborted) $('EnhanceStatus').textContent = '应用失败：' + (error.message || error);
 } finally { if (!job.signal.aborted) $('ApplyEdit').disabled = false; }
};
$('CancelEdit').onclick = () => $('EditDialog').close();
function clearEditPreview() {
 discardEnhancement(); editing = null;
 $('Before').style.backgroundImage = $('After').style.backgroundImage = '';
 $('After').firstElementChild.style.backgroundImage = '';
 $('CropEffect').removeAttribute('src');
 $('CropImage').removeAttribute('src');
}
$('EditDialog').onclose = () => { if (!$('EditDialog').open && editing) clearEditPreview(); };

function projectPdf(){
 const mark={...watermark};
 const copy=pages.map(page=>({...page,watermark:mark,items:page.items.map(item=>({...item}))}));
 return writePdf(copy,(page,index)=>{
  status('正在生成第 '+(index+1)+' / '+copy.length+' 页…');
  return renderPage(page,240);
 });
}

// Borrow the editor surface, never its pages, history or photo URLs.
window.editConcertFile=async function(file,pdf){
 if(busy||drag||editing||concertSession)throw Error('请先完成 PDF 编辑器中的操作。');
 const panel=$('Panel'),anchor=document.createComment('PDF editor'),dialog=document.createElement('dialog');
 const home={pages,current,selected,watermark,zoom,editGroup,undo,redo,ownedPhotos,name:$('Filename').textContent,
  message:$('Status').textContent,x:$('Scroll').scrollLeft,y:$('Scroll').scrollTop};
 const cancel=element('md-text-button',''),apply=element('md-filled-button','');
 const progress=element('md-circular-progress','cp-loading');progress.indeterminate=true;
 progress.setAttribute('aria-label','正在打开原谱');
 cancel.textContent='取消';apply.textContent='存回演出';
 dialog.className='cp-ink';dialog.setAttribute('aria-label','排练批注');
 dialog.oncancel=e=>{e.preventDefault();cancel.click()};
 stopMarkTool();concertSession=dialog;
 pages=[];current=selected=editGroup=null;undo=[];redo=[];ownedPhotos=new Set();
 panel.before(anchor);document.body.append(dialog);dialog.append(progress,panel);
 panel.hidden=false;actionBar.append(cancel,apply);dialog.showModal();
 try{
  if(pdf)await addPdf(file,'open');
  else{
   // Keep the photo's aspect ratio. Reopening a marked image must not add a new A4 margin.
   const photo=await readPhoto(file);
   const scale=842/Math.max(photo.width,photo.height);
   const width=photo.width*scale,height=photo.height*scale;
   const page=makePage({format:'source',landscape:width>height,sourceSize:{width,height}});
   page.items.push(makePhotoItem(photo,{x:0,y:0,w:width,h:height}));
   replaceProject([page],file.name);
  }
  if(!current)throw Error($('Status').textContent||'无法打开原谱');
  progress.remove();
  startDrawing('ink');
  return await new Promise(resolve=>{
   cancel.onclick=async()=>{
    if(busy||drag)return;
    if(!undo.length||await AppDialogs.confirm({title:'放弃批注？',message:'本次修改不会存回演出。',accept:'放弃'}))resolve(null);
   };
   apply.onclick=async()=>{
    if(busy||drag||$('Save').disabled)return;
    if(!undo.length){resolve(null);return}
    setBusy(true);
    try{
     const asPdf=pdf||pages.length>1;
     const blob=asPdf?await projectPdf():(await renderPage({...pages[0],watermark},240)).blob;
     resolve(new File([blob],file.name.replace(/\.[^.]+$/,'')+(asPdf?'.pdf':'.jpg'),{type:asPdf?'application/pdf':'image/jpeg'}));
    }catch(error){status('批注保存失败：'+error.message)}
    finally{setBusy(false)}
   };
  });
 }finally{
  stopMarkTool();closeMenus();cancel.remove();apply.remove();
  for(const photo of ownedPhotos)URL.revokeObjectURL(photo.url);
  ({pages,current,selected,watermark,zoom,editGroup,undo,redo,ownedPhotos}=home);
  panel.hidden=true;anchor.replaceWith(panel);dialog.close();dialog.remove();concertSession=null;
  $('Filename').textContent=home.name;$('Zoom').value=zoom*100;
  syncWatermarkControls();paint();syncHistory();status(home.message);$('Scroll').scrollTo(home.x,home.y);
 }
};

$('Save').onclick = async () => {
 if ($('Save').disabled) return;
 const name = ($('Filename').textContent.trim().replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').trim().replace(/\.pdf$/i, '') || '乐谱图片') + '.pdf';
 setBusy(true);
 try {
  const blob = await projectPdf();
  status('PDF 已生成，请选择保存位置');
  const saved = await Platform.saveBlob(blob, name, 'application/pdf');
  status(saved === false ? '已取消保存' : Platform.kind === 'android' ? '请在系统文件窗口确认保存' : `PDF 已导出，共 ${pages.length} 页`);
 } catch (error) { status(`导出失败：${error.message || error}`); }
 finally { setBusy(false); }
};
const drawColors = {shape:'#ffffff', ink:'#20242b'};
for (const [key,[label]] of Object.entries(shapes)) $('ShapeType').add(new Option(label,key));

function syncMarkTools() {
 $('Magnify').setAttribute('aria-pressed',String(drawTool?.mode === 'magnify'));
 const kind = drawTool?.kind || selected?.kind;
 const picking = drawTool?.mode === 'pick';
 $('MarkTools').hidden = !['shape','ink'].includes(kind);
 $('ShapeType').hidden = kind !== 'shape' || picking;
 $('NibRow').hidden = $('FingerRow').hidden = kind !== 'ink' || !drawTool || picking;
 $('Fill').hidden = $('Sample').hidden = picking;
 $('RemoveMark').hidden = !!drawTool || !isMark(selected);
 $('EndMark').hidden = !drawTool;
 $('EndMark').textContent = picking ? '取消取色' : '完成';
 $('DrawHint').textContent = picking ? '指向纸面，松开取色' : drawTool ? (kind === 'ink' ? '在纸面书写' : '在纸面拖出形状') : '';
 if (kind === 'shape') $('ShapeType').value = selected?.shape || shapeType;
 if (kind in drawColors) $('Fill').value = selected?.color || drawColors[kind];
}

function stopMarkTool() {
 if (!drawTool) return;
 const {surface,lens,canvas} = drawTool;
 drawTool.events?.abort();
 drawTool = null;
 surface.remove(); lens?.remove();
 if (canvas) canvas.width = canvas.height = 0;
 if (current) paintWatermark();
 syncMarkTools();
}

function makeSurface(mode,kind) {
 const surface = element('div','image-pdf-draw-surface');
 const tool = {mode,kind,surface};
 drawTool = tool;
 surface.oncontextmenu = event => event.preventDefault();
 surface.onclick = event => event.stopPropagation();
 paper.append(surface); paperEmpty.hidden = true;
 syncMarkTools();
 return tool;
}

function pointOnPage(event, bounds) {
 return {x:clamp((event.clientX-bounds.left)/bounds.width,0,1)*current.width,
  y:clamp((event.clientY-bounds.top)/bounds.height,0,1)*current.height};
}

function shapeRect(a,b) {
 const w = Math.min(current.width, Math.max(1,Math.abs(b.x-a.x)));
 const h = Math.min(current.height, Math.max(1,Math.abs(b.y-a.y)));
 return {x:Math.min(a.x,b.x,current.width-w),y:Math.min(a.y,b.y,current.height-h),w,h};
}

// Round caps joined by tapered strips use the same filled path in SVG and PDF export.
function inkSegment(a,b) {
 const f = n => Number(n.toFixed(3));
 const {x,y,r} = b;
 let path = 'M'+f(x-r)+' '+f(y)+'a'+f(r)+' '+f(r)+' 0 1 1 '+f(2*r)+' 0a'+f(r)+' '+f(r)+' 0 1 1 '+f(-2*r)+' 0Z';
 if (!a) return path;
 const dx=x-a.x, dy=y-a.y, distance=Math.hypot(dx,dy);
 if (!distance) return path;
 const nx=-dy/distance, ny=dx/distance;
 const edge=(p,sign)=>f(p.x+sign*nx*p.r)+' '+f(p.y+sign*ny*p.r);
 return path+'M'+edge(a,-1)+'L'+edge(b,-1)+' '+edge(b,1)+' '+edge(a,1)+'Z';
}

function startDrawing(kind) {
 if (!current || busy || drag) return;
 closeMenus(); choose(null); setWatermarkOpen(false);
 const {surface} = makeSurface('draw',kind);
 let pointer = null, start, item, preview, last, paths, bounds, nib;
 function addPoints(event) {
  const events = event.getCoalescedEvents?.() || [];
  const area = surface.getBoundingClientRect();
  let path = '';
  for (const sample of [...events,event]) {
   const p = pointOnPage(sample,area);
   if (last && Math.hypot(p.x-last.x,p.y-last.y)<.12) continue;
   p.r = event.pointerType === 'pen' ? (sample.pressure > 0 ? nib*(.15+.85*sample.pressure) : last?.r ?? nib*.5) : nib*.5;
   path += inkSegment(last,p); last=p;
   bounds.left=Math.min(bounds.left,p.x-p.r); bounds.top=Math.min(bounds.top,p.y-p.r);
   bounds.right=Math.max(bounds.right,p.x+p.r); bounds.bottom=Math.max(bounds.bottom,p.y+p.r);
  }
  if (!path) return;
  paths.push(path);
  const part = svgNode('path'); part.setAttribute('d',path); preview.append(part);
 }
 function update(event) {
  if (kind === 'ink') { addPoints(event); return; }
  Object.assign(item,shapeRect(start,pointOnPage(event,surface.getBoundingClientRect())));
  positionItem(preview,item,current);
 }
 surface.onpointerdown = event => {
  if (event.button !== 0 || pointer !== null || (kind === 'ink' && event.pointerType === 'touch' && !$('Finger').checked)) return;
  event.preventDefault(); pointer=event.pointerId; surface.setPointerCapture(pointer);
  start=pointOnPage(event,surface.getBoundingClientRect());
  item={kind,color:drawColors[kind]};
  if (kind === 'shape') {
   Object.assign(item,shapeRect(start,start),{shape:shapeType});
   preview=makeItemNode(item,current,false); preview.classList.add('drawing');
  } else {
   nib=clamp(Number($('Nib').value)||2,.5,24);
   paths=[]; last=null; bounds={left:Infinity,top:Infinity,right:0,bottom:0};
   preview=svgNode('svg'); preview.setAttribute('viewBox','0 0 '+current.width+' '+current.height);
   preview.setAttribute('preserveAspectRatio','none'); preview.setAttribute('fill',item.color);
  }
  surface.append(preview); update(event);
 };
 surface.onpointermove = event => { if (event.pointerId===pointer) update(event); };
 surface.onpointercancel = surface.onlostpointercapture = event => {
  if (event.pointerId===pointer) { pointer=null; preview.remove(); }
 };
 surface.onpointerup = event => {
  if (event.pointerId!==pointer) return;
  pointer=null; update(event); preview.remove();
  if (kind === 'ink') {
   const box=shapeRect({x:Math.max(0,bounds.left),y:Math.max(0,bounds.top)},
    {x:Math.min(current.width,bounds.right),y:Math.min(current.height,bounds.bottom)});
   Object.assign(item,box,{box:[box.x,box.y,box.w,box.h],path:paths.join('')});
  } else if (item.w<=1 && item.h<=1) {
   Object.assign(item,keepOnPage({...item,w:Math.min(72,current.width),h:Math.min(18,current.height)},current));
  }
  rememberEdit(kind==='ink'?'书写一笔':'添加遮盖形状');
  item.id=++nextId; current.items.push(item);
  if (kind==='shape') { selected=item; paint(); return; }
  // Keep pointer input active between strokes without rebuilding the full paper.
  paper.insertBefore(makeItemNode(item,current,true),markCanvas);
  paintPages(); paintLayers(); syncLayers(); refreshSave();
 };
}

function setMarkColor(kind,color) {
 drawColors[kind]=color;
 if (isMark(selected) && selected.color!==color) {
  rememberEdit('更改标注颜色'); selected.color=color; paint();
 } else syncMarkTools();
}

function positionLoupe(lens,x,y) {
 lens.hidden=false;
 const h=lens.offsetHeight;
 lens.style.left=clamp(x-lens.offsetWidth/2,2,innerWidth-lens.offsetWidth-2)+'px';
 lens.style.top=clamp(y>=h+18 ? y-h-16 : y+18,2,innerHeight-h-2)+'px';
}

async function toggleMagnifier(event) {
 if (drawTool?.mode==='magnify') { stopMarkTool(); return; }
 if (!current || busy || drag) return;
 closeMenus(); choose(null); setWatermarkOpen(false);
 const tool=makeSurface('magnify','magnify'), {surface}=tool;
 const lens=element('div','image-pdf-loupe image-pdf-reading-loupe');
 const view=document.createElement('canvas'), badge=document.createElement('span');
 badge.textContent='3×'; lens.hidden=true; lens.setAttribute('aria-hidden','true');
 lens.append(view,badge); document.body.append(lens); tool.lens=lens;
 const density=Math.min(3,window.devicePixelRatio || 1);
 view.width=Math.round(200*density); view.height=Math.round(132*density);
 const ctx=view.getContext('2d');
 let point=null;
 function show(x,y) {
  point={x,y};
  const canvas=tool.canvas;
  if (!canvas) return;
  const bounds=surface.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  positionLoupe(lens,x,y);
  const px=canvas.width/bounds.width, py=canvas.height/bounds.height;
  const w=view.clientWidth*px/3, h=view.clientHeight*py/3;
  ctx.fillStyle='#eee'; ctx.fillRect(0,0,view.width,view.height);
  ctx.drawImage(canvas,(x-bounds.left)*px-w/2,(y-bounds.top)*py-h/2,w,h,0,0,view.width,view.height);
 }
 function hide() { point=null; lens.hidden=true; }
 surface.onpointermove=surface.onpointerdown=e=>{
  if (e.isPrimary) show(e.clientX,e.clientY);
 };
 surface.onpointerleave=surface.onpointercancel=hide;
 // Arrow keys inspect the visible portion, even when the page is zoomed or scrolled.
 tool.moveBy=(dx,dy)=>{
  const bounds=surface.getBoundingClientRect(), frame=$('Scroll').getBoundingClientRect();
  const left=Math.max(bounds.left,frame.left,0), right=Math.min(bounds.right,frame.right,innerWidth);
  const top=Math.max(bounds.top,frame.top,0), bottom=Math.min(bounds.bottom,frame.bottom,innerHeight);
  if (right<=left || bottom<=top) return;
  show(clamp((point?.x ?? (left+right)/2)+dx,left,right),clamp((point?.y ?? (top+bottom)/2)+dy,top,bottom));
 };
 const events=new AbortController();
 tool.events=events;
 window.addEventListener('scroll',hide,{capture:true,passive:true,signal:events.signal});
 window.addEventListener('resize',hide,{signal:events.signal});
 if (!event.detail) tool.moveBy(0,0);
 try {
  const page={...current,watermark:{...watermark},items:current.items.map(item=>({...item}))};
  const canvas=await ImagePdf.renderPageCanvas(page,240);
  if (tool!==drawTool) { canvas.width=canvas.height=0; return; }
  tool.canvas=canvas;
  if (point) show(point.x,point.y);
 } catch (error) {
  if (tool===drawTool) { stopMarkTool(); status('放大镜加载失败：'+(error.message||error)); }
 }
}

$('Magnify').onclick=toggleMagnifier;
$('Magnify').onkeydown=event=>{
 const move={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]}[event.key];
 if (drawTool?.moveBy && move) { event.preventDefault(); drawTool.moveBy(...move); }
};

async function startSampling() {
 if (!current || busy || drag || drawTool?.mode==='pick') return;
 const resume = drawTool?.kind, target = selected, kind = resume || target?.kind;
 if (!(kind in drawColors)) return;
 stopMarkTool();
 const tool=makeSurface('pick',kind), {surface}=tool;
 tool.resume=resume;
 const page={...current,watermark:{...watermark},items:current.items.filter(item=>item!==target).map(item=>({...item}))};
 try {
  const canvas=await ImagePdf.renderPageCanvas(page,240);
  if (tool!==drawTool) { canvas.width=canvas.height=0; return; }
  tool.canvas=canvas; surface.append(canvas);
  const ctx=canvas.getContext('2d');
  const lens=element('div','image-pdf-loupe'), zoom=document.createElement('canvas'), label=document.createElement('span');
  zoom.width=zoom.height=91;
  const detail=zoom.getContext('2d'); detail.imageSmoothingEnabled=false;
  lens.append(zoom,label); lens.hidden=true; document.body.append(lens); tool.lens=lens;
  let pointer=null;
  function sample(event) {
   const p=pointOnPage(event,surface.getBoundingClientRect());
   const x=Math.min(canvas.width-1,Math.floor(p.x/page.width*canvas.width));
   const y=Math.min(canvas.height-1,Math.floor(p.y/page.height*canvas.height));
   const rgb=ctx.getImageData(x,y,1,1).data;
   const color='#'+Array.from(rgb.slice(0,3),n=>n.toString(16).padStart(2,'0')).join('');
   detail.fillStyle='#ddd'; detail.fillRect(0,0,91,91);
   detail.drawImage(canvas,x-6,y-6,13,13,0,0,91,91);
   detail.strokeStyle='#fff'; detail.strokeRect(41.5,41.5,8,8);
   detail.strokeStyle='#222'; detail.strokeRect(42.5,42.5,6,6);
   label.textContent=color;
   positionLoupe(lens,event.clientX,event.clientY);
   return color;
  }
  surface.onpointermove=event=>{ if (pointer===null || pointer===event.pointerId) sample(event); };
  surface.onpointerleave=()=>{ if (pointer===null) lens.hidden=true; };
  surface.onpointerdown=event=>{
   if (pointer!==null || event.button!==0) return;
   event.preventDefault(); pointer=event.pointerId; surface.setPointerCapture(pointer); sample(event);
  };
  surface.onpointercancel=surface.onlostpointercapture=event=>{
   if (event.pointerId===pointer) { pointer=null; lens.hidden=true; }
  };
  surface.onpointerup=event=>{
   if (pointer!==event.pointerId) return;
   pointer=null; const color=sample(event); stopMarkTool(); setMarkColor(kind,color);
   if (resume) startDrawing(resume);
  };
 } catch (error) {
  if (tool===drawTool) { finishTool(); status('取色失败：'+(error.message||error)); }
 }
}

function finishTool() {
 const resume=drawTool?.resume;
 stopMarkTool();
 if (resume) startDrawing(resume);
}
$('AddShape').onclick=()=>startDrawing('shape');
$('AddInk').onclick=()=>startDrawing('ink');
$('Sample').onclick=startSampling;
$('EndMark').onclick=finishTool;
$('Fill').onchange=event=>{ if (!busy) setMarkColor(drawTool?.kind||selected?.kind,event.target.value); };
$('ShapeType').onchange=event=>{
 shapeType=event.target.value;
 if (!busy && selected?.kind==='shape' && selected.shape!==shapeType) {
  rememberEdit('更改形状'); selected.shape=shapeType; paint();
 }
};
document.addEventListener('keydown',event=>{
 if (drawTool && event.key==='Escape') { event.preventDefault(); finishTool(); }
});
new MutationObserver(()=>{ if ($('Panel').hidden) stopMarkTool(); }).observe($('Panel'),{attributes:true,attributeFilter:['hidden']});

new ResizeObserver(paintPaperSize).observe($('Scroll'));
new ResizeObserver(([entry]) => updateWorkspace(entry.contentRect.width)).observe(workspace);
syncWatermarkControls();
syncHistory();
paint();
})();
// Modified by AI on 2026-12-27 19:17:16
