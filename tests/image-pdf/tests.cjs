const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const window = {};
vm.runInNewContext(fs.readFileSync('web/image-pdf.js', 'utf8'), {window, Blob, TextEncoder});
const {pageSize, fullCrop, fit, keepOnPage, resize, cropDrag, applyCrop, colorTable, readPhoto, writePdf} = window.ImagePdf;
const approx = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} should be ${expected}`);

(async () => {
 const portrait = pageSize(false), landscape = pageSize(true);
 approx(portrait.width, landscape.height);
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

 const first = new Blob([new Uint8Array([255, 216, 226, 130, 0, 255, 217])], {type: 'image/jpeg'});
 const second = new Blob([new Uint8Array([255, 216, 204, 241, 255, 217])], {type: 'image/jpeg'});
 const pdf = await writePdf([landscape, portrait], (_, index) => ({blob: index === 0 ? first : second, width: 16, height: 16}));
 assert.equal(pdf.type, 'application/pdf');
 const bytes = Buffer.from(await pdf.arrayBuffer()), data = bytes.toString('latin1');
 assert.match(data, /\/Count 2 \/Kids \[3 0 R 6 0 R\]/);
 assert.match(data, /3 0 obj\n[^\n]+\/MediaBox \[0 0 841\.89 595\.28\]/);
 assert.ok(bytes.indexOf(Buffer.from(await first.arrayBuffer())) < bytes.indexOf(Buffer.from(await second.arrayBuffer())));
 const pointer = Number(data.match(/startxref\n(\d+)/)[1]);
 assert.equal(data.slice(pointer, pointer + 4), 'xref');
 const xref = data.slice(pointer).split('\n');
 for (let id = 1; id <= 8; id++) {
  const offset = Number(xref[2 + id].slice(0, 10));
  assert.equal(data.slice(offset, offset + 7), `${id} 0 obj`);
 }
 console.log('PASS: image-PDF crop, resize, page bounds, contrast, file signature validation, page order, PDF binary streams and byte offsets.');
})().catch(error => { console.error(error); process.exitCode = 1; });
// Modified by AI on 2026-11-30 09:33:35
