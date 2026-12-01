'use strict';
(() => {
const $ = id => document.getElementById(`imagePdf${id}`);
const paperEmpty = $('PaperEmpty');
const {PAPER_SIZES, TEXT_LINE_HEIGHT, TEXT_MAX_SIZE, pageSize, fullCrop, clamp, fit, keepOnPage, resize, applyCrop,
 cropDrag, readPhoto, writePdf, renderPage, drawWatermark, textFont, layoutText} = ImagePdf;
const MAX_PAGES = 120, MAX_PHOTOS = 160;
let pages = [], current = null, selected = null, busy = false, editing = null;
let draftCrop, zoom = 1, drag = null, nextId = 0;
const button = (text, action) => {
 const node = document.createElement('button');
 node.type = 'button'; node.textContent = text; node.onclick = action;
 return node;
};
const element = (tag, className) => Object.assign(document.createElement(tag), {className});
const status = message => { $('Status').textContent = message; };
const photoCount = () => pages.reduce((sum, page) => sum + page.items.filter(item => item.photo).length, 0);
const textMetrics = document.createElement('canvas').getContext('2d');
const percent = (value, total) => `${value / total * 100}%`;
const watermarkDefaults = () => ({text: '', mode: 'single', size: 36, angle: 0, opacity: 20, gap: 52, x: .5, y: .5});
const markSliders = {Size: ' pt', Angle: '°', Opacity: '%', Gap: ' pt'};
const markModes = $('MarkModes').querySelectorAll('button');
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

function setMoreOpen(open) {
 $('MoreMenu').hidden = !open;
 $('More').setAttribute('aria-expanded', String(open));
}

function moveWatermark(page, x, y) {
 watermark.x = clamp(x / page.width, 0, 1);
 watermark.y = clamp(y / page.height, 0, 1);
 paintWatermark();
}

function makePage({format = 'A4', landscape = false} = {}) {
 return {id: ++nextId, format, landscape, ...pageSize(landscape, format), items: []};
}

function styleItem(node, item, page) {
 Object.assign(node.style, {left: percent(item.x, page.width), top: percent(item.y, page.height),
  width: percent(item.w, page.width), height: percent(item.h, page.height)});
 if (item.kind === 'text') {
  const content = node.firstElementChild;
  content.textContent = item.lines.join('\n');
  Object.assign(content.style, {font: textFont(item, item.size / page.width * 100, 'cqw'),
   lineHeight: TEXT_LINE_HEIGHT, color: item.color, textAlign: item.align});
  node.classList.toggle('empty', !item.text.trim());
  if (node.tabIndex === 0) node.setAttribute('aria-label', item.text.trim() || '空白文字框');
  return;
 }
 const image = node.querySelector('img');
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
  clip.append(image); node.append(clip);
 }
 if (interactive) {
  node.dataset.item = item.id; node.tabIndex = 0; node.setAttribute('role', 'button');
  if (!text) node.setAttribute('aria-label', item.photo.file.name);
  const handle = element('span', 'image-pdf-resize'); handle.dataset.resize = ''; handle.setAttribute('aria-hidden', 'true');
  node.append(handle);
  node.onpointerdown = event => startItemDrag(event, node, item);
  node.oncontextmenu = event => {
   event.preventDefault();
   if (!drag && !busy) editItem(item);
  };
  node.onkeydown = event => {
   if (busy || event.target !== node) return;
   if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); editItem(item); return; }
   const delta = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[event.key];
   if (!delta) return;
   event.preventDefault(); choose(item);
   const step = event.shiftKey ? 12 : 3;
   Object.assign(item, keepOnPage({...item, x: item.x + delta[0] * step, y: item.y + delta[1] * step}, current));
   styleItem(node, item, current); paintPages();
  };
 }
 styleItem(node, item, page);
 return node;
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
 $('AddPage').disabled = busy || pages.length >= MAX_PAGES;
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
 if (!showControls) return;
 if (item && !$('WatermarkPanel').hidden) setWatermarkOpen(false);
 const text = item?.kind === 'text';
 $('Selection').hidden = !item || text;
 $('TextSelection').hidden = !text;
 if (!item) return;
 if (text) {
  $('TextValue').value = item.text;
  $('TextSize').value = Math.round(item.size * 10) / 10;
  $('TextAlign').value = item.align;
  $('TextColor').value = item.color;
  $('TextBold').setAttribute('aria-pressed', String(item.bold));
  return;
 }
 $('PhotoName').textContent = item.photo.file.name;
 $('PhotoScale').value = Math.round(item.w / current.width * 100);
 $('MoveTo').replaceChildren(new Option('移到页面…', ''), ...pages.flatMap((page, i) =>
  page === current ? [] : [new Option(`第 ${i + 1} 页`, page.id)]));
 $('MoveTo').disabled = pages.length < 2;
}

function paintPaper() {
 const paper = $('Paper');
 paper.replaceChildren(...current.items.map(item => makeItemNode(item, current, true)));
 paper.append(markCanvas, paperEmpty, markHandle);
 $('PageTitle').textContent = `第 ${pages.indexOf(current) + 1} 页`;
 $('Size').value = `${current.format}:${current.landscape ? 'landscape' : 'portrait'}`;
 paintPaperSize(); choose(selected);
}

function paint() {
 const hasPages = pages.length > 0;
 $('Empty').hidden = hasPages; $('Work').hidden = !hasPages;
 refreshSave();
 $('Filename').hidden = !hasPages;
 if (hasPages) { paintPages(); paintPaper(); }
}

function switchTo(page, item = null) {
 if (page === current && item === null) return;
 setMoreOpen(false);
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
  return {id: ++nextId, photo, crop: fullCrop(), brightness: 100, contrast: 100, ...keepOnPage(rect, page)};
 });
}

function setBusy(value) {
 busy = value;
 for (const id of ['Fast', 'New', 'AddPhoto', 'AddText', 'DeletePage', 'Size', 'More', 'Watermark', 'WatermarkPanel']) $(id).disabled = value;
 for (const control of $('TextSelection').querySelectorAll('textarea, input, select, button')) control.disabled = value;
 refreshSave();
 if (current) paintWatermark();
 $('Earlier').disabled = value || pages[0] === current;
 $('Later').disabled = value || pages.at(-1) === current;
 $('AddPage').disabled = value || pages.length >= MAX_PAGES;
}

async function addFiles(files, mode) {
 if (!files.length || busy) return;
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
 if (to < 0 || to >= pages.length || from === to) return;
 const [page] = pages.splice(from, 1);
 pages.splice(to, 0, page); paint();
 $('PageList').querySelector(`[data-page="${page.id}"]`)?.focus({preventScroll: true});
 status(`页面已移到第 ${to + 1} 页`);
}

function transfer(item, target) {
 if (!target || target === current) return;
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
 const bounds = $('Paper').getBoundingClientRect();
 track(event, markHandle, {
  move: (_, state, dx, dy) => moveWatermark(page, x + dx * page.width / bounds.width, y + dy * page.height / bounds.height),
  end: () => {},
  cancel: () => { watermark.x = oldX; watermark.y = oldY; paintWatermark(); }
 });
};
markHandle.onkeydown = event => {
 if (busy || !markPosition) return;
 const delta = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[event.key];
 if (!delta) return;
 event.preventDefault();
 const step = event.shiftKey ? 12 : 3;
 moveWatermark(current, markPosition.x + delta[0] * step, markPosition.y + delta[1] * step);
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

function startItemDrag(event, node, item) {
 if (event.button !== 0 || busy || drag) return;
 event.preventDefault();
 const resizing = event.target.hasAttribute('data-resize');
 const text = item.kind === 'text';
 const page = current, before = {x: item.x, y: item.y, w: item.w, h: item.h, size: item.size};
 const bounds = $('Paper').getBoundingClientRect();
 choose(item, false); node.focus({preventScroll: true});
 function finish() { clearTarget(); paintPages(); choose(selected); }
 track(event, node, {
  hold: state => { if (state.long && !resizing && !text) dragLabel('拖到页面，或松手编辑', event); },
  move: (next, state, dx, dy) => {
   const target = resizing ? null : targetAt(next);
   if (!resizing && ((!text && state.long) || target)) {
    setItemRect(item, before, before); styleItem(node, item, page);
    highlight(target && target !== page ? target : null); dragLabel(text ? '移动文字' : '移动图片', next); return;
   }
   clearTarget();
   const x = dx * page.width / bounds.width, y = dy * page.height / bounds.height;
   const ratio = before.h / before.w;
   const rect = resizing ? resizeItem(item, before, before.w + (x + y * ratio) / (1 + ratio * ratio), page)
    : keepOnPage({...before, x: before.x + x, y: before.y + y}, page);
   setItemRect(item, rect, before); styleItem(node, item, page);
  },
  end: (next, state) => {
   const target = !resizing && state.moved && targetAt(next);
   if (target && target !== page) { clearTarget(); transfer(item, target); return; }
   finish();
   if (!state.moved && state.long && !resizing) editItem(item);
  },
  cancel: () => { setItemRect(item, before, before); styleItem(node, item, page); finish(); }
 });
}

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
 if (pages.length && !await AppDialogs.confirm({title: '新建 PDF', message: '当前排版会清空。需要保留的话，请先导出 PDF。', accept: '新建'})) return;
 for (const page of pages) for (const {photo} of page.items) if (photo) URL.revokeObjectURL(photo.url);
 current = makePage(); pages = [current]; selected = null; zoom = 1;
 watermark = watermarkDefaults(); syncWatermarkControls(); setWatermarkOpen(false);
 $('Filename').value = '乐谱图片'; $('Zoom').value = 100; status(''); paint();
};
$('AddPage').onclick = () => {
 if (busy || pages.length >= MAX_PAGES) return;
 const page = makePage(current);
 pages.splice(pages.indexOf(current) + 1, 0, page); switchTo(page);
};
$('AddPhoto').onclick = () => $('PageFile').click();
$('AddText').onclick = () => {
 if (busy) return;
 const item = {id: ++nextId, kind: 'text', text: '', size: 36, bold: true, align: 'center', color: '#181b25',
  x: 0, y: current.height * .24};
 Object.assign(item, layoutText(textMetrics, item, current));
 item.x = (current.width - item.w) / 2;
 current.items.push(item); selected = item; paint();
 $('TextValue').focus();
};
$('More').onclick = () => setMoreOpen($('MoreMenu').hidden);
$('More').parentElement.onkeydown = event => {
 if (event.key !== 'Escape' || $('MoreMenu').hidden) return;
 event.preventDefault(); setMoreOpen(false); $('More').focus();
};
document.addEventListener('click', event => {
 if (!$('MoreMenu').hidden && !$('More').parentElement.contains(event.target)) setMoreOpen(false);
});
$('Watermark').onclick = () => {
 setMoreOpen(false);
 const open = $('WatermarkPanel').hidden;
 setWatermarkOpen(open);
 $(open ? 'MarkText' : 'More').focus({preventScroll: true});
};
$('MarkText').oninput = () => {
 watermark.text = $('MarkText').value.trim();
 $('MarkClear').disabled = !watermark.text;
 refreshSave(); paintWatermark();
};
$('MarkClear').onclick = () => {
 $('MarkText').value = ''; $('MarkText').oninput(); $('MarkText').focus();
};
for (const button of markModes) button.onclick = () => {
 watermark.mode = button.dataset.markMode;
 syncWatermarkControls(); paintWatermark();
};
for (const [id, unit] of Object.entries(markSliders)) {
 const slider = $(`Mark${id}`);
 slider.oninput = () => {
  watermark[id.toLowerCase()] = Number(slider.value);
  $(`Mark${id}Value`).textContent = slider.value + unit;
  paintWatermark();
 };
}
paperEmpty.onclick = () => { if (!busy) $('PageFile').click(); };
$('Earlier').onclick = () => reorder(pages.indexOf(current), pages.indexOf(current) - 1);
$('Later').onclick = () => reorder(pages.indexOf(current), pages.indexOf(current) + 1);
$('DeletePage').onclick = async () => {
 setMoreOpen(false); $('More').focus({preventScroll: true});
 if (current.items.length && !await AppDialogs.confirm({title: '删除页面', message: '该页上的图片和文字会从排版中移除。', accept: '删除'})) return;
 for (const {photo} of current.items) if (photo) URL.revokeObjectURL(photo.url);
 const index = pages.indexOf(current);
 pages.splice(index, 1); if (!pages.length) pages.push(makePage(current));
 current = pages[Math.min(index, pages.length - 1)]; selected = null; paint();
};
$('Size').onchange = () => {
 const previous = {...current};
 const [format, direction] = $('Size').value.split(':');
 const landscape = direction === 'landscape';
 Object.assign(current, {format, landscape}, pageSize(landscape, format));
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
$('Paper').onclick = event => { if (!busy && !event.target.closest('[data-item]')) choose(null); };
$('Scroll').ondragover = event => { if (!busy && event.dataTransfer.types.includes('Files')) event.preventDefault(); };
$('Scroll').ondrop = event => { event.preventDefault(); if (!busy) addFiles([...event.dataTransfer.files], 'page'); };
$('PhotoScale').oninput = () => {
 if (busy || !selected) return;
 Object.assign(selected, resize(selected, Number($('PhotoScale').value) / 100 * current.width, current));
 styleItem($('Paper').querySelector('.image-pdf-photo.selected'), selected, current);
};
$('PhotoScale').onchange = () => { paintPages(); choose(selected); };
$('MoveTo').onchange = () => { if (!busy && selected) transfer(selected, pages.find(page => page.id === Number($('MoveTo').value))); };
$('Edit').onclick = () => { if (selected) openEdit(selected); };
function removeSelected() {
 if (busy || !selected) return;
 const photo = selected.photo;
 if (photo) URL.revokeObjectURL(photo.url);
 current.items.splice(current.items.indexOf(selected), 1); selected = null; paint();
 $(photo ? 'AddPhoto' : 'AddText').focus({preventScroll: true});
}
$('RemovePhoto').onclick = $('RemoveText').onclick = removeSelected;

function updateText(changes, reflow = false) {
 const item = selected;
 if (busy || item?.kind !== 'text') return;
 Object.assign(item, changes);
 if (reflow) {
  const rect = layoutText(textMetrics, item, current);
  const anchor = item.align === 'center' ? .5 : item.align === 'right' ? 1 : 0;
  rect.x = clamp(item.x + (item.w - rect.w) * anchor, 0, current.width - rect.w);
  Object.assign(item, rect);
  $('TextSize').value = Math.round(item.size * 10) / 10;
 }
 styleItem($('Paper').querySelector('.image-pdf-text.selected'), item, current);
 refreshSave();
}
$('TextValue').oninput = () => updateText({text: $('TextValue').value.replace(/\t/g, ' ')}, true);
$('TextValue').onchange = paintPages;
$('TextSize').onchange = () => {
 const size = $('TextSize').valueAsNumber;
 if (selected?.kind === 'text' && Number.isFinite(size)) {
  updateText({size: clamp(size, 1, TEXT_MAX_SIZE)}, true);
  paintPages();
 } else if (selected?.kind === 'text') $('TextSize').value = Math.round(selected.size * 10) / 10;
};
$('TextAlign').onchange = () => { updateText({align: $('TextAlign').value}); paintPages(); };
$('TextColor').oninput = () => updateText({color: $('TextColor').value});
$('TextColor').onchange = paintPages;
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
 applyCrop(editing, draftCrop, current);
 editing.brightness = Number($('Brightness').value); editing.contrast = Number($('Contrast').value);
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
syncWatermarkControls();
paint();
})();
// Modified by AI on 2026-12-01 15:41:43
