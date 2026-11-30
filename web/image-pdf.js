'use strict';
(() => {
const A4 = {width: 595.28, height: 841.89};
const fullCrop = () => ({x: 0, y: 0, w: 1, h: 1});
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function pageSize(landscape) {
 return landscape ? {width: A4.height, height: A4.width} : A4;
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

function resize(rect, width, page) {
 const aspect = rect.w / rect.h;
 const max = Math.max(0.1, Math.min(page.width - rect.x, (page.height - rect.y) * aspect));
 const w = clamp(width, Math.min(20, max), max);
 return {...rect, w, h: w / aspect};
}

function applyCrop(item, crop, page) {
 const sx = item.w / item.crop.w, sy = item.h / item.crop.h;
 const rect = {x: item.x + (crop.x - item.crop.x) * sx, y: item.y + (crop.y - item.crop.y) * sy,
  w: crop.w * sx, h: crop.h * sy};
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
 const bitmap = await decode(file);
 try {
  const {width, height} = bitmap;
  if (!width || !height || width * height > 80_000_000) throw new Error('图片的像素尺寸太大');
  const scale = Math.min(1, 960 / Math.max(width, height));
  const preview = makeCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
  const ctx = preview.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, preview.width, preview.height);
  ctx.drawImage(bitmap, 0, 0, preview.width, preview.height);
  return {file, width, height, url: URL.createObjectURL(await jpeg(preview, 0.91))};
 } finally { bitmap.close?.(); }
}

async function renderPage(page, dpi) {
 const scale = dpi / 72;
 const canvas = makeCanvas(Math.round(page.width * scale), Math.round(page.height * scale));
 const ctx = canvas.getContext('2d', {alpha: false});
 ctx.fillStyle = '#fff';
 ctx.fillRect(0, 0, canvas.width, canvas.height);
 for (const item of page.items) {
  const bitmap = await decode(item.photo.file);
  try {
   const src = [item.crop.x * bitmap.width, item.crop.y * bitmap.height, item.crop.w * bitmap.width, item.crop.h * bitmap.height];
   const dest = [item.x * scale, item.y * scale, item.w * scale, item.h * scale];
   ctx.imageSmoothingQuality = 'high';
   if (item.brightness === 100 && item.contrast === 100) {
    ctx.fillRect(...dest);
    ctx.drawImage(bitmap, ...src, ...dest);
    continue;
   }
   const layer = makeCanvas(Math.max(1, Math.round(dest[2])), Math.max(1, Math.round(dest[3])));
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
  } finally { bitmap.close?.(); }
 }
 const width = canvas.width, height = canvas.height;
 try {
  if (page.watermark?.text) {
   ctx.setTransform(width / page.width, 0, 0, height / page.height, 0, 0);
   drawWatermark(ctx, page, page.watermark);
  }
  return {blob: await jpeg(canvas, 0.94), width, height};
 }
 finally { canvas.width = canvas.height = 0; }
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

window.ImagePdf = {pageSize, fullCrop, clamp, fit, keepOnPage, resize, applyCrop, cropDrag, colorTable, drawWatermark,
 readPhoto, writePdf, renderPage};
})();
// Modified by AI on 2026-11-30 10:38:04
