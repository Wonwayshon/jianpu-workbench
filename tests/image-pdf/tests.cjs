const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const window = {};
vm.runInNewContext(fs.readFileSync('web/image-pdf.js', 'utf8'), {window, Blob, TextEncoder});
const {pageSize, fullCrop, fit, keepOnPage, resize, cropDrag, applyCrop, colorTable, readPhoto, writePdf, drawWatermark,
 layoutText, drawPageText, snapRect, textFont, rotatePhoto, renderPage} = window.ImagePdf;
const approx = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} should be ${expected}`);

(async () => {
 const portrait = pageSize(false), landscape = pageSize(true);
 approx(portrait.width, landscape.height);
 const a5 = pageSize(false, 'A5'), letter = pageSize(true, 'Letter');
 assert.deepEqual([a5.width,a5.height,letter.width,letter.height], [419.53,595.28,792,612]);
 const item = {...fit(.5, portrait.width, portrait.height), crop: fullCrop()};
 const height = item.h;
 applyCrop(item, {x: .25, y: .2, w: .5, h: .6}, portrait);
 approx(item.w / item.h, .5 * .5 / .6);
 approx(item.h, height * .6);
 const bigger = resize(item, portrait.width * 3, portrait);
 approx(bigger.w / bigger.h, item.w / item.h);
 assert.ok(bigger.x + bigger.w <= portrait.width + 1e-8);
 assert.ok(bigger.y + bigger.h <= portrait.height + 1e-8);
 const moved = keepOnPage({...bigger, x: -200, y: landscape.height * 2}, landscape);
 approx(moved.x, 0);
 approx(moved.y + moved.h, landscape.height);
 const snapPage = {width: 300, height: 600};
 const box = {x: 127, y: 176, w: 40, h: 40};
 const snapped = snapRect(box, snapPage, [], 6, 6);
 assert.deepEqual([snapped.x, snapped.y, snapped.guideX, snapped.guideY], [130, 180, 150, 200]);
 const aligned = snapRect({...box, x: 54, y: 24}, snapPage, [{x: 90, y: 20, w: 40, h: 60}], 6, 6);
 assert.deepEqual([aligned.x, aligned.y, aligned.guideX, aligned.guideY], [50, 20, 90, 20]);
 const outside = snapRect({...box, x: 1, y: 31}, snapPage, [], 6, 6);
 assert.deepEqual([outside.x, outside.y, outside.guideX, outside.guideY], [0, 31, 0, null]);
 assert.equal(snapRect(box, snapPage, [], 2, 2).guideX, null);
 const rotated = {x: 100, y: 100, w: 80, h: 120, crop: fullCrop()};
 rotatePhoto(rotated, 90, portrait);
 assert.deepEqual([rotated.x, rotated.y, rotated.w, rotated.h, rotated.rotation], [80, 120, 120, 80, 90]);
 applyCrop(rotated, {x: .25, y: .25, w: .5, h: .5}, portrait);
 assert.deepEqual([rotated.x, rotated.y, rotated.w, rotated.h], [110, 140, 60, 40]);
 rotatePhoto(rotated, 180, portrait);
 assert.deepEqual([rotated.x, rotated.y, rotated.w, rotated.h, rotated.rotation], [120, 130, 40, 60, 180]);
 applyCrop(rotated, fullCrop(), portrait);
 assert.deepEqual([rotated.x, rotated.y, rotated.w, rotated.h], [100, 100, 80, 120]);
 const edge = {x: 0, y: 10, w: portrait.width, h: 50};
 rotatePhoto(edge, 270, portrait);
 assert.equal(edge.w, 50);
 assert.ok(edge.x >= 0 && edge.x + edge.w <= portrait.width && edge.y >= 0 && edge.y + edge.h <= portrait.height);
 const corner = cropDrag(fullCrop(), 'start', 7, 7);
 approx(corner.w, .025);
 approx(corner.h, .025);
 const end = cropDrag({x: .3, y: .4, w: .4, h: .3}, 'end', 7, 7);
 approx(end.x + end.w, 1);
 approx(end.y + end.h, 1);
 assert.equal(colorTable(100, 100)[171], 171);
 assert.equal(colorTable(100, 200)[50], 0);
 assert.equal(colorTable(150, 100)[200], 255);
 await assert.rejects(readPhoto(new Blob(['<svg/>'], {type: 'image/png'})), /JPG、PNG 或 WebP/);

 const stamps = [];
 const ctx = {
  save() {}, restore() {}, measureText: () => ({width: 100}),
  translate(x, y) { this.position = [x, y]; },
  rotate(angle) { this.angle = angle; },
  fillText(text, x, y, width) { stamps.push({text, width, center: this.position, angle: this.angle, opacity: this.globalAlpha}); }
 };
 const mark = {text: '练习谱', size: 30, angle: 0, gap: 40, opacity: 25, mode: 'single', x: 0.85, y: 0.8};
 const spot = drawWatermark(ctx, portrait, mark);
 assert.equal(stamps.length, 1);
 approx(spot.x, portrait.width * 0.85);
 approx(spot.y, portrait.height * 0.8);
 assert.equal(stamps[0].opacity, 0.25);
 approx(drawWatermark(ctx, landscape, {...mark, x: 1, y: 0, angle: -90}).y, 50);
 approx(stamps.at(-1).angle, -Math.PI / 2);
 stamps.length = 0;
 drawWatermark(ctx, portrait, {...mark, mode: 'tile', angle: -30});
 const count = stamps.length;
 assert.ok(count > 1 && stamps.every(({center: [x, y]}) => x > 0 && x < portrait.width && y > 0 && y < portrait.height));
 stamps.length = 0;
 drawWatermark(ctx, portrait, {...mark, mode: 'tile', angle: -30, gap: 180});
 assert.ok(stamps.length > 1 && stamps.length < count);
 const beforeEmpty = stamps.length;
 assert.equal(drawWatermark(ctx, portrait, {...mark, text: ''}), null);
 assert.equal(stamps.length, beforeEmpty);
 const captions = [];
 const textCtx = {save() {}, restore() {}, font: '', measureText(text) {return {width: [...text].length * parseFloat(this.font.split(' ')[1])}},
  fillText(text,x,y) {captions.push({text,x,y,align:this.textAlign,font:this.font,color:this.fillStyle});}};
 const title = {kind: 'text', x: 30, y: 50, text: '月下煮茶\n演奏谱', size: 36, align: 'center', bold: true, color: '#224466', font: 'Songti SC'};
 Object.assign(title, layoutText(textCtx, title, a5));
 drawPageText(textCtx, title);
 assert.deepEqual(captions.map(line=>line.text), ['月下煮茶','演奏谱']);
 assert.ok(captions.every(line=>line.x===title.x+title.w/2&&line.color===title.color&&line.align==='center'));
 assert.equal(captions[0].font, '700 36px "Songti SC", system-ui, sans-serif');
 assert.equal(textFont({...title, font: 'serif'}, 8, 'cqw'), '700 8cqw serif, system-ui, sans-serif');
 approx(captions[1].y-captions[0].y,36*1.3);
 const long = {...title, text: '长句排版'.repeat(35), size: 88};
 Object.assign(long,layoutText(textCtx,long,a5));
 assert.equal(long.lines.join(''),long.text);
 assert.ok(long.lines.length>1&&long.y+long.h<=a5.height&&long.w<=a5.width);

 const first = new Blob([new Uint8Array([255, 216, 226, 130, 0, 255, 217])], {type: 'image/jpeg'});
 const second = new Blob([new Uint8Array([255, 216, 204, 241, 255, 217])], {type: 'image/jpeg'});
 const imported = {photo: {fromPdf: true, file: first, width: 16, height: 16}, crop: fullCrop(),
  brightness: 100, contrast: 100, x: 0, y: 0, w: portrait.width, h: portrait.height};
 const unchanged = await renderPage({...portrait, items: [imported]}, 240);
 assert.equal(unchanged.blob, first);
 assert.deepEqual([unchanged.width, unchanged.height], [16,16]);
 const pdf = await writePdf([landscape, letter], (_, index) => ({blob: index === 0 ? first : second, width: 16, height: 16}));
 assert.equal(pdf.type, 'application/pdf');
 const bytes = Buffer.from(await pdf.arrayBuffer()), data = bytes.toString('latin1');
 assert.match(data, /\/Count 2 \/Kids \[3 0 R 6 0 R\]/);
 assert.match(data, /3 0 obj\n[^\n]+\/MediaBox \[0 0 841\.89 595\.28\]/);
 assert.match(data, /6 0 obj\n[^\n]+\/MediaBox \[0 0 792 612\]/);
 assert.ok(bytes.indexOf(Buffer.from(await first.arrayBuffer())) < bytes.indexOf(Buffer.from(await second.arrayBuffer())));
 const pointer = Number(data.match(/startxref\n(\d+)/)[1]);
 assert.equal(data.slice(pointer, pointer + 4), 'xref');
 const xref = data.slice(pointer).split('\n');
 for (let id = 1; id <= 8; id++) {
  const offset = Number(xref[2 + id].slice(0, 10));
  assert.equal(data.slice(offset, offset + 7), `${id} 0 obj`);
 }
 console.log('PASS: mixed paper sizes, cover text, image crop and contrast, watermark, PDF streams and offsets.');
})().catch(error => { console.error(error); process.exitCode = 1; });
// Modified by AI on 2026-12-02 00:26:14
