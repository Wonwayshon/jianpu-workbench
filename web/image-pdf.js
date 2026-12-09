'use strict';
(() => {
const PAPER_SIZES = [
 {name: 'A3', mm: [297, 420]},
 {name: 'A4', mm: [210, 297]},
 {name: 'A5', mm: [148, 210]},
 {name: 'B5', mm: [176, 250]},
 {name: 'Letter', mm: [215.9, 279.4]},
 {name: 'Legal', mm: [215.9, 355.6]}
];
const TEXT_LINE_HEIGHT = 1.3;
const TEXT_MAX_SIZE = 144;
const fullCrop = () => ({x: 0, y: 0, w: 1, h: 1});
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function pageSize(landscape, name = 'A4') {
 const paper = PAPER_SIZES.find(size => size.name === name) || PAPER_SIZES[1];
 const [short, long] = paper.mm.map(mm => Math.round(mm * 7200 / 25.4) / 100);
 return landscape ? {width: long, height: short} : {width: short, height: long};
}

function fit(aspect, width, height) {
 const w = Math.min(width, height * aspect);
 return {x: (width - w) / 2, y: (height - w / aspect) / 2, w, h: w / aspect};
}

function keepOnPage(rect, page) {
 const scale = Math.min(1, page.width / rect.w, page.height / rect.h);
 const w = rect.w * scale, h = rect.h * scale;
 return {x: clamp(rect.x, 0, page.width - w), y: clamp(rect.y, 0, page.height - h), w, h};
}

function snapAxis(origin, size, limit, others, position, length, tolerance) {
 let best = {value: origin, guide: null}, distance = Infinity;
 function consider(guide, ownOffset) {
  const next = guide - size * ownOffset;
  const gap = Math.abs(next - origin);
  if (next < -1e-7 || next > limit - size + 1e-7 || gap > tolerance || gap >= distance) return;
  best = {value: clamp(next, 0, limit - size), guide}; distance = gap;
 }
 for (const fraction of [.5, 1 / 3, 2 / 3]) consider(limit * fraction, .5);
 consider(0, 0);
 consider(limit, 1);
 for (const other of others) {
  for (const anchor of [0, .5, 1]) {
   const guide = other[position] + other[length] * anchor;
   for (const own of [0, .5, 1]) consider(guide, own);
  }
 }
 return best;
}

function snapRect(rect, page, others, toleranceX, toleranceY) {
 const x = snapAxis(rect.x, rect.w, page.width, others, 'x', 'w', toleranceX);
 const y = snapAxis(rect.y, rect.h, page.height, others, 'y', 'h', toleranceY);
 return {...rect, x: x.value, y: y.value, guideX: x.guide, guideY: y.guide};
}

function resize(rect, width, page, minWidth = 20) {
 const aspect = rect.w / rect.h;
 const max = Math.max(0.1, Math.min(page.width - rect.x, (page.height - rect.y) * aspect));
 const w = clamp(width, Math.min(minWidth, max), max);
 return {...rect, w, h: w / aspect};
}

function textFont(item, size = item.size, unit = 'px') {
 const family = item.font && !/^(serif|sans-serif|monospace)$/.test(item.font)
  ? `"${item.font.replace(/["\\]/g, '\\$&')}", `
  : item.font ? item.font + ', ' : '';
 return `${item.bold ? 700 : 400} ${size}${unit} ${family}system-ui, sans-serif`;
}

function wrapTextLine(ctx, line, limit) {
 if (ctx.measureText(line).width <= limit) return [line];
 const lines = [];
 let row = '';
 for (const word of line.match(/\S+\s*|\s+/gu)) {
  if (row && ctx.measureText(row + word).width > limit) {
   lines.push(row.trimEnd()); row = '';
  }
  if (ctx.measureText(word).width <= limit) {
   row += word; continue;
  }
  for (const char of word) {
   if (row && ctx.measureText(row + char).width > limit) {
    lines.push(row.trimEnd()); row = '';
   }
   row += char;
  }
 }
 lines.push(row.trimEnd());
 return lines;
}

function layoutText(ctx, item, page) {
 ctx.font = textFont(item);
 const lines = item.text.trim()
  ? item.text.split('\n').flatMap(line => wrapTextLine(ctx, line, page.width * .94))
  : ['输入文字'];
 const w = Math.max(item.size * 1.5, ...lines.map(line => ctx.measureText(line).width)) + 2;
 const h = item.size * TEXT_LINE_HEIGHT * lines.length;
 const rect = keepOnPage({...item, w, h}, page);
 return {...rect, lines, size: item.size * rect.w / w};
}

function drawPageText(ctx, item) {
 if (!item.text.trim()) return;
 ctx.save();
 ctx.font = textFont(item);
 ctx.fillStyle = item.color;
 ctx.textAlign = item.align;
 ctx.textBaseline = 'middle';
 const offset = item.align === 'center' ? item.w / 2 : item.align === 'right' ? item.w - 1 : 1;
 for (const [index, line] of item.lines.entries()) {
  ctx.fillText(line, item.x + offset, item.y + (index + .5) * item.size * TEXT_LINE_HEIGHT, item.w);
 }
 ctx.restore();
}

const turned = rotation => rotation === 90 || rotation === 270;

function rotatePhoto(item, rotation, page) {
 if (turned(item.rotation) !== turned(rotation)) {
  const {x, y, w, h} = item;
  Object.assign(item, keepOnPage({x: x + (w - h) / 2, y: y + (h - w) / 2, w: h, h: w}, page));
 }
 item.rotation = rotation;
}

// Crop coordinates refer to the original image. Use the rotated bounds to keep the crop in place.
function displayCrop({x, y, w, h}, rotation) {
 switch (rotation) {
  case 90: return {x: 1 - y - h, y: x, w: h, h: w};
  case 180: return {x: 1 - x - w, y: 1 - y - h, w, h};
  case 270: return {x: y, y: 1 - x - w, w: h, h: w};
  default: return {x, y, w, h};
 }
}

function applyCrop(item, crop, page) {
 const before = displayCrop(item.crop, item.rotation);
 const after = displayCrop(crop, item.rotation);
 const sx = item.w / before.w, sy = item.h / before.h;
 const rect = {x: item.x + (after.x - before.x) * sx, y: item.y + (after.y - before.y) * sy,
  w: after.w * sx, h: after.h * sy};
 Object.assign(item, keepOnPage(rect, page), {crop: {...crop}});
}

function cropDrag(crop, handle, dx, dy) {
 const minimum = 0.025;
 if (handle === 'start') {
  const right = crop.x + crop.w, bottom = crop.y + crop.h;
  const x = clamp(crop.x + dx, 0, right - minimum), y = clamp(crop.y + dy, 0, bottom - minimum);
  return {x, y, w: right - x, h: bottom - y};
 }
 if (handle === 'end') return {...crop, w: clamp(crop.w + dx, minimum, 1 - crop.x), h: clamp(crop.h + dy, minimum, 1 - crop.y)};
 return {...crop, x: clamp(crop.x + dx, 0, 1 - crop.w), y: clamp(crop.y + dy, 0, 1 - crop.h)};
}

// The canvas filter fallback also covers WebViews that only support CSS filters.
function colorTable(brightness, contrast) {
 return Uint8ClampedArray.from({length: 256}, (_, value) =>
  (Math.min(255, value * brightness / 100) - 127.5) * contrast / 100 + 127.5);
}

function jpeg(canvas, quality) {
 return new Promise((resolve, reject) => canvas.toBlob(blob => {
  if (blob?.type === 'image/jpeg') resolve(blob);
  else reject(new Error('无法生成页面图片'));
 }, 'image/jpeg', quality));
}

async function decode(file) {
 if (typeof createImageBitmap === 'function') {
  try { return await createImageBitmap(file); } catch { /* The image element can decode additional formats. */ }
 }
 const url = URL.createObjectURL(file);
 try {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
 } finally { URL.revokeObjectURL(url); }
}

const makeCanvas = (width, height) => {
 const canvas = document.createElement('canvas');
 canvas.width = width;
 canvas.height = height;
 return canvas;
};

// Use page points in both the live preview and the exported page.
function drawWatermark(ctx, page, mark) {
 if (!mark?.text) return null;
 ctx.save();
 ctx.font = `600 ${mark.size}px system-ui, sans-serif`;
 ctx.fillStyle = '#000';
 ctx.globalAlpha = mark.opacity / 100;
 ctx.textAlign = 'center';
 ctx.textBaseline = 'middle';
 const angle = mark.angle * Math.PI / 180;
 const width = Math.min(ctx.measureText(mark.text).width, Math.min(page.width, page.height) * 0.88);
 const height = mark.size * 1.2;
 const cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle));
 const boxWidth = cos * width + sin * height, boxHeight = sin * width + cos * height;
 const draw = (x, y) => {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(angle);
  ctx.fillText(mark.text, 0, 0, width);
  ctx.restore();
 };
 let position = null;
 if (mark.mode === 'tile') {
  const dx = boxWidth + mark.gap, dy = boxHeight + mark.gap;
  const columns = Math.max(1, Math.floor((page.width + mark.gap) / dx));
  const rows = Math.max(1, Math.floor((page.height + mark.gap) / dy));
  for (let row = 0; row < rows; row++) {
   const y = page.height / 2 + (row - (rows - 1) / 2) * dy;
   for (let col = 0; col < columns; col++) draw(page.width / 2 + (col - (columns - 1) / 2) * dx, y);
  }
 } else {
  const x = clamp(mark.x * page.width, boxWidth / 2, page.width - boxWidth / 2);
  const y = clamp(mark.y * page.height, boxHeight / 2, page.height - boxHeight / 2);
  draw(x, y);
  position = {x, y, width, height};
 }
 ctx.restore();
 return position;
}

async function readPhoto(file) {
 if (!file.size || file.size > 30 * 1024 * 1024) throw new Error('单张图片须小于 30 MB');
 const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
 const jpg = head[0] === 255 && head[1] === 216 && head[2] === 255;
 const png = [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => byte === head[i]);
 const webp = String.fromCharCode(...head.slice(0, 4)) === 'RIFF' && String.fromCharCode(...head.slice(8)) === 'WEBP';
 if (!jpg && !png && !webp) throw new Error('请选择 JPG、PNG 或 WebP');
 const url = URL.createObjectURL(file);
 try {
  const image = new Image();
  image.src = url;
  await image.decode();
  const width = image.naturalWidth, height = image.naturalHeight;
  if (!width || !height || width * height > 80_000_000) throw new Error('图片的像素尺寸太大');
  return {file, width, height, url, thumbnail: photoThumbnail(image, width, height)};
 } catch (error) { URL.revokeObjectURL(url); throw error; }
}

// Only the page strip uses a reduced image. The editing surface shares the original URL.
function photoThumbnail(image, width, height) {
 const scale = 192 / Math.max(width, height);
 if (scale >= 1) return '';
 const canvas = makeCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
 try {
  const ctx = canvas.getContext('2d', {alpha:false});
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', .85);
 } finally { canvas.width = canvas.height = 0; }
}

function runScaleWorker(data, signal, onProgress) {
 return new Promise((resolve,reject) => {
  const worker = new Worker('score-upscale-worker.js');
  const finish = (fn, value) => {
   worker.terminate(); signal?.removeEventListener('abort', cancel); fn(value);
  };
  const cancel = () => finish(reject, new DOMException('已取消', 'AbortError'));
  signal?.addEventListener('abort', cancel, {once:true});
  if (signal?.aborted) { cancel(); return; }
  worker.onerror = () => finish(reject, Error('无法启动谱面处理组件'));
  worker.onmessage = ({data}) => {
   if (data.pixels) finish(resolve, data.pixels);
   else if (data.error) finish(reject, Error(data.error));
   else onProgress?.(data.progress);
  };
  worker.postMessage(data,[data.pixels.buffer]);
 });
}

async function scorePhoto(canvas, source, mode, signal) {
 const blob = await new Promise((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(Error('无法生成增强图片')), 'image/png'));
 if (signal?.aborted) throw new DOMException('已取消', 'AbortError');
 const file = new File([blob], source.file.name, {type:blob.type});
 const thumbnail = photoThumbnail(canvas, canvas.width, canvas.height);
 return {source, mode, file, fromPdf:source.fromPdf, width:canvas.width, height:canvas.height, thumbnail, url:URL.createObjectURL(blob)};
}

async function mixScore(source, effect, strength, signal) {
 if (strength === 0) return source;
 if (strength === 100) return effect;
 const canvas = makeCanvas(effect.width,effect.height);
 try {
  const ctx = canvas.getContext('2d', {alpha:false});
  ctx.fillStyle = 'white'; ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.imageSmoothingQuality = 'high';
  for (const photo of [source,effect]) {
   const image = await decode(photo.file);
   try {
    if (signal?.aborted) throw new DOMException('已取消', 'AbortError');
    ctx.globalAlpha = photo === source ? 1 : strength/100;
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
   } finally { image.close?.(); }
  }
  return await scorePhoto(canvas,source,effect.mode,signal);
 } finally { canvas.width = canvas.height = 0; }
}

// Process luminance before enlarging so JPEG speckles are not magnified with the notation.
async function enhanceScore(photo, mode, signal, onProgress) {
 const neural = ['fsrcnn','edsr','waifu2x'].includes(mode);
 if (!neural && !['gentle','print','cubic','lanczos'].includes(mode)) throw Error('未知的谱面增强方式');
 const check = () => { if (signal?.aborted) throw new DOMException('已取消', 'AbortError'); };
 const source = await decode(photo.file);
 const canvas = makeCanvas(1, 1), output = makeCanvas(1, 1);
 try {
  check();
  const maxScale = Math.min(4096 / Math.max(source.width, source.height), Math.sqrt(8_000_000 / (source.width * source.height)));
  const scale = Math.min(2, maxScale);
  const inputScale = neural ? scale/2 : Math.min(1,maxScale);
  const w = canvas.width = Math.max(1, Math.floor(source.width * inputScale));
  const h = canvas.height = Math.max(1, Math.floor(source.height * inputScale));
  const ctx = canvas.getContext('2d', {alpha:false, willReadFrequently:true});
  ctx.fillStyle = 'white'; ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high'; ctx.drawImage(source, 0, 0, w, h);
  output.width = neural ? 2*w : Math.max(1, Math.floor(source.width * scale));
  output.height = neural ? 2*h : Math.max(1, Math.floor(source.height * scale));
  if (neural || mode === 'cubic' || mode === 'lanczos') {
   const pixels = ctx.getImageData(0,0,w,h).data;
   const result = await runScaleWorker({mode,pixels,width:w,height:h,outW:output.width,outH:output.height},signal,onProgress);
   output.getContext('2d').putImageData(new ImageData(result,output.width,output.height),0,0);
  } else await cleanNotation(canvas,ctx,output,mode,check);
  return await scorePhoto(output,photo,mode,signal);
 } finally { source.close?.(); canvas.width = canvas.height = output.width = output.height = 0; }
}

async function cleanNotation(canvas,ctx,output,mode,check) {
  const w = canvas.width, h = canvas.height;
  const data = ctx.getImageData(0, 0, w, h), pixels = data.data, gray = new Uint8Array(w * h);
  for (let i = 0; i < gray.length; i++) {
   const j = 4 * i;
   gray[i] = (77 * pixels[j] + 150 * pixels[j + 1] + 29 * pixels[j + 2] + 128) >> 8;
  }
  const weights = Float32Array.from({length:256}, (_, d) => Math.exp(-d*d / (2*22*22)));
  const tone = Uint8ClampedArray.from({length:256}, (_, v) => {
   if (mode === 'gentle') return (v - 10) * 255 / (245 - 10);
   const t = clamp((v - 48) / (226 - 48), 0, 1);
   return 255 * t * t * (3 - 2*t);
  });
  for (let y = 0; y < h; y++) {
   if (y % 64 === 0) { await new Promise(resolve => setTimeout(resolve, 0)); check(); }
   const top = Math.max(0, y - 1), bottom = Math.min(h - 1, y + 1);
   for (let x = 0; x < w; x++) {
    const i = y*w + x, center = gray[i];
    let sum = 0, mass = 0;
    for (let yy = top; yy <= bottom; yy++) {
     for (let xx = Math.max(0, x-1); xx <= Math.min(w-1, x+1); xx++) {
      const v = gray[yy*w + xx], weight = weights[Math.abs(v-center)] * (xx === x ? 2 : 1) * (yy === y ? 2 : 1);
      sum += v * weight; mass += weight;
     }
    }
    const clean = Math.round(sum / mass);
    pixels[4*i] = pixels[4*i+1] = pixels[4*i+2] = mode === 'gentle' ? tone[clean] : clean;
   }
  }
  ctx.putImageData(data, 0, 0);
  const dest = output.getContext('2d', {alpha:false, willReadFrequently:mode === 'print'});
  dest.imageSmoothingQuality = 'high'; dest.drawImage(canvas, 0, 0, output.width, output.height);
  // Shape ink edges at output resolution so curves keep their antialiased boundary.
  if (mode === 'print') {
   for (let y = 0; y < output.height; y += 128) {
    await new Promise(resolve => setTimeout(resolve, 0)); check();
    const strip = dest.getImageData(0, y, output.width, Math.min(128, output.height - y));
    const rgba = strip.data;
    for (let j = 0; j < rgba.length; j += 4) rgba[j] = rgba[j+1] = rgba[j+2] = tone[rgba[j]];
    dest.putImageData(strip, 0, y);
   }
  }
}

async function readPdf(file, capacity, onPage) {
 if (!file.size || file.size > 80 * 1024 * 1024) throw new Error('请选择 80 MB 以内的 PDF');
 const header = await file.slice(0, 1024).text();
 if (!header.includes('%PDF-')) throw new Error('文件不是有效的 PDF');
 const {createPdfTask} = await import('./pdf-source.mjs');
 const task = await createPdfTask(file, undefined, {stopAtErrors: true, canvasMaxAreaInBytes: 32_000_000});
 const loaded = [];
 let bytes = 0;
 try {
  const doc = await SecurityLimits.timed(task.promise);
  if (!doc.numPages) throw new Error('PDF 没有可导入的页面');
  if (doc.numPages > capacity) throw new Error(`此 PDF 有 ${doc.numPages} 页，本次最多可导入 ${capacity} 页`);
  for (let number = 1; number <= doc.numPages; number++) {
   onPage(number, doc.numPages);
   const page = await SecurityLimits.timed(doc.getPage(number));
   const canvas = makeCanvas(1, 1);
   try {
    const {width, height} = page.getViewport({scale: 1});
    if (![width, height].every(value => Number.isFinite(value) && value >= 1 && value <= 14400)) {
     throw new Error(`第 ${number} 页的尺寸不受支持`);
    }
    const viewport = page.getViewport({scale: rasterScale(width, height, 240)});
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const render = page.render({canvas, viewport, background: '#fff'});
    await SecurityLimits.timed(render.promise, () => render.cancel());
    const blob = await jpeg(canvas, 0.96);
    bytes += blob.size;
    if (bytes > 120 * 1024 * 1024) throw new Error('页面图片超过 120 MB，请拆分 PDF 后分批导入');
    const image = new File([blob], `${file.name} · 第 ${number} 页`, {type: blob.type});
    const thumbnail = photoThumbnail(canvas, canvas.width, canvas.height);
    loaded.push({width, height, photo: {file:image, width:canvas.width, height:canvas.height,
     thumbnail, url:URL.createObjectURL(image), fromPdf:true}});
   } finally {
    canvas.width = canvas.height = 0;
    page.cleanup();
   }
  }
  return loaded;
 } catch (error) {
  for (const {photo} of loaded) URL.revokeObjectURL(photo.url);
  throw error;
 } finally { await task.destroy().catch(() => {}); }
}

function rasterScale(width, height, dpi) {
 return Math.min(dpi / 72, Math.sqrt(8_000_000 / (width * height)), 4096 / Math.max(width, height));
}

const shapes = {
 rect: ['矩形','M0 0H100V100H0Z'],
 rounded: ['圆角矩形','M12 0H88Q100 0 100 12V88Q100 100 88 100H12Q0 100 0 88V12Q0 0 12 0Z'],
 ellipse: ['椭圆','M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0Z'],
 triangle: ['三角形','M50 0L100 100H0Z'],
 diamond: ['菱形','M50 0L100 50 50 100 0 50Z'],
 arrow: ['箭头','M0 32H62V0L100 50 62 100V68H0Z']
};
const isMark = item => item?.kind === 'shape' || item?.kind === 'ink';
function markGeometry(item) {
 return item.kind === 'shape' ? {path:shapes[item.shape][1], box:[0,0,100,100]} : item;
}
function drawMark(ctx,item) {
 const {path,box:[x,y,w,h]} = markGeometry(item);
 ctx.save();
 ctx.beginPath(); ctx.rect(item.x,item.y,item.w,item.h); ctx.clip();
 ctx.translate(item.x,item.y); ctx.scale(item.w/w,item.h/h); ctx.translate(-x,-y);
 ctx.fillStyle = item.color; ctx.fill(new Path2D(path));
 ctx.restore();
}

async function renderPage(page, dpi) {
 const item = page.items[0];
 if (page.items.length === 1 && item.photo?.fromPdf && !item.photo.mode && !page.watermark?.text && !item.rotation &&
  item.brightness === 100 && item.contrast === 100 && !item.x && !item.y &&
  item.w === page.width && item.h === page.height && item.crop.w === 1 && item.crop.h === 1) {
  const {file: blob, width, height} = item.photo;
  return {blob, width, height};
 }
 const canvas = await renderPageCanvas(page,dpi);
 try { return {blob:await jpeg(canvas,.94),width:canvas.width,height:canvas.height}; }
 finally { canvas.width = canvas.height = 0; }
}

async function renderPageCanvas(page,dpi) {
 const scale = rasterScale(page.width, page.height, dpi);
 const canvas = makeCanvas(Math.max(1, Math.round(page.width * scale)), Math.max(1, Math.round(page.height * scale)));
 const ctx = canvas.getContext('2d', {alpha: false});
 ctx.fillStyle = '#fff';
 ctx.fillRect(0, 0, canvas.width, canvas.height);
 const width = canvas.width, height = canvas.height;
 const sx = width / page.width, sy = height / page.height;
 ctx.setTransform(sx, 0, 0, sy, 0, 0);
 try {
  for (const item of page.items) {
   if (isMark(item)) { drawMark(ctx,item); continue; }
   if (item.kind === 'text') { drawPageText(ctx, item); continue; }
   const bitmap = await decode(item.photo.file);
   ctx.save();
   try {
    const src = [item.crop.x * bitmap.width, item.crop.y * bitmap.height, item.crop.w * bitmap.width, item.crop.h * bitmap.height];
    const sideways = turned(item.rotation);
    const drawW = sideways ? item.h : item.w, drawH = sideways ? item.w : item.h;
    const dest = [-drawW / 2, -drawH / 2, drawW, drawH];
    ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
    ctx.rotate((item.rotation || 0) * Math.PI / 180);
    ctx.imageSmoothingQuality = 'high';
    if (item.brightness === 100 && item.contrast === 100) {
     ctx.fillRect(...dest);
     ctx.drawImage(bitmap, ...src, ...dest);
     continue;
    }
    const layer = makeCanvas(Math.max(1, Math.round(drawW * (sideways ? sy : sx))), Math.max(1, Math.round(drawH * (sideways ? sx : sy))));
    const pixels = layer.getContext('2d', {alpha: false, willReadFrequently: true});
    pixels.fillStyle = '#fff';
    pixels.fillRect(0, 0, layer.width, layer.height);
    pixels.imageSmoothingQuality = 'high';
    pixels.drawImage(bitmap, ...src, 0, 0, layer.width, layer.height);
    const data = pixels.getImageData(0, 0, layer.width, layer.height), table = colorTable(item.brightness, item.contrast);
    for (let i = 0; i < data.data.length; i += 4) {
     data.data[i] = table[data.data[i]];
     data.data[i + 1] = table[data.data[i + 1]];
     data.data[i + 2] = table[data.data[i + 2]];
    }
    pixels.putImageData(data, 0, 0);
    ctx.drawImage(layer, ...dest);
    layer.width = layer.height = 0;
   } finally { ctx.restore(); bitmap.close?.(); }
  }
  drawWatermark(ctx, page, page.watermark);
  return canvas;
 } catch (error) { canvas.width = canvas.height = 0; throw error; }
}

// PDF uses byte offsets. JPEG streams stay as Blobs, so the writer never builds a base64 copy.
async function writePdf(pages, rasterize) {
 const encoder = new TextEncoder(), chunks = [], offsets = [0];
 let bytes = 0;
 function append(part) {
  const data = typeof part === 'string' ? encoder.encode(part) : part;
  chunks.push(data);
  bytes += data instanceof Blob ? data.size : data.byteLength;
 }
 function object(id, data, stream) {
  offsets[id] = bytes;
  append(`${id} 0 obj\n${data}\n`);
  if (stream !== undefined) { append('stream\n'); append(stream); append('\nendstream\n'); }
  append('endobj\n');
 }
 append('%PDF-1.4\n');
 append(new Uint8Array([37, 226, 227, 207, 211, 10]));
 object(1, '<< /Type /Catalog /Pages 2 0 R >>');
 const ids = pages.map((_, i) => 3 + i * 3);
 object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${ids.map(id => `${id} 0 R`).join(' ')}] >>`);
 for (const [i, page] of pages.entries()) {
  const id = ids[i], {width, height} = page;
  object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Im0 ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`);
  const drawing = `q\n${width} 0 0 ${height} 0 0 cm\n/Im0 Do\nQ`;
  object(id + 1, `<< /Length ${drawing.length} >>`, drawing);
  const image = await rasterize(page, i);
  object(id + 2, `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.blob.size} >>`, image.blob);
  if (bytes > 120 * 1024 * 1024) throw new Error('PDF 超过 120 MB，请改用较小文件或分批导出');
 }
 const xref = bytes;
 append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
 for (const offset of offsets.slice(1)) append(`${String(offset).padStart(10, '0')} 00000 n \n`);
 append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
 return new Blob(chunks, {type: 'application/pdf'});
}

window.ImagePdf = {shapes, isMark, markGeometry, renderPageCanvas, PAPER_SIZES, TEXT_LINE_HEIGHT, TEXT_MAX_SIZE, pageSize, fullCrop, clamp, fit, keepOnPage, snapRect, resize,
 applyCrop, cropDrag, colorTable, drawWatermark, textFont, layoutText, drawPageText, readPhoto, readPdf, enhanceScore, mixScore, rotatePhoto, turned, writePdf, renderPage, jpeg};
})();
// Modified by AI on 2026-12-10 00:58:34
