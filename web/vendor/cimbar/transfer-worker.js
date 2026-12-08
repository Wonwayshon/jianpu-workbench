'use strict';
// The v0.6.9 WebAssembly codec uses GLFW for the sender and OpenCV for the receiver.
const limit = 16 * 1024 * 1024;
const compressionLevel = 1; // Fast Zstandard. Incompressible blocks are stored raw within the standard frame.
const modes = [68, 67, 66]; // Standard B, mini Bm and micro Bu.
let scanIndex = 0, lockedMode = false, decodeMode = 0, frameTimer = 0;
let previousFrame = 0, cycleFrames = 0;
function draw() {
  const frame = Module._cimbare_next_frame(0);
  if (!cycleFrames && frame === 1 && previousFrame > 0) {
    cycleFrames = previousFrame;
    postMessage({type:'cycle', totalFrames:cycleFrames});
  }
  previousFrame = frame;
  Module._cimbare_render();
}
function animate(running) {
  clearInterval(frameTimer);
  frameTimer = running ? setInterval(draw, 100) : 0;
}
let cameraBuffer = 0, cameraCapacity = 0, fountainBuffer = 0, fountainCapacity = 0, metadataBuffer = 0;
var Module = {print() {}, printErr() {}};

function prepareSender(canvas) {
  // GLFW's worker build expects these window interfaces even with OffscreenCanvas.
  self.window = self;
  self.matchMedia = () => ({matches:false, addEventListener(){}, removeEventListener(){}});
  self.document = {visibilityState:'visible', hidden:false, getElementById(){return null}, addEventListener(){}, removeEventListener(){}};
  Module.canvas = canvas;
}

// libcimbar v0.6.9 exposes the compressed size in the first fountain header.
function readCycleLength(mode) {
  const {width, height} = Module.canvas;
  const copy = new OffscreenCanvas(width, height).getContext('2d');
  copy.drawImage(Module.canvas, 0, 0);
  const pixels = copy.getImageData(0, 0, width, height).data;
  const capacity = Module._cimbard_get_bufsize();
  const ptr = Module._malloc(pixels.length + capacity);
  try {
    const header = ptr + pixels.length;
    Module.HEAPU8.set(pixels, ptr);
    if (Module._cimbard_scan_extract_decode(ptr, width, height, 4, header, capacity) < 6) return 0;
    const id = new DataView(Module.HEAPU8.buffer).getUint32(header, true);
    const size = Module._cimbard_get_filesize(id);
    if (!size) return 0;
    const chunks = mode === 66 ? 6 : 12;
    const blockSize = capacity / chunks - 6;
    const required = Math.floor(size / blockSize) + 1;
    // next_frame restarts above 8× required blocks. Wirehair skips a short final source block.
    const skipped = size % blockSize ? 1 : 0;
    return Math.floor((8 * required - skipped) / chunks) + 1;
  } finally { Module._free(ptr); }
}

async function encode(file, mode) {
  if (file.size < 1 || file.size > limit) throw Error('请选择 16 MiB 以内的曲谱。');
  if (!modes.includes(mode) || Module._cimbare_configure(mode, compressionLevel) < 0) throw Error('无法设置点阵。');
  if (Module._cimbare_init_window(0, 0) < 0) throw Error('设备无法绘制动态图，请检查 WebGL 支持。');
  const chunk = Module._cimbare_encode_bufsize() * 16;
  const ptr = Module._malloc(chunk);
  try {
    const name = new TextEncoder().encode(file.name);
    Module.HEAPU8.set(name, ptr);
    if (Module._cimbare_init_encode(ptr, name.length, crypto.getRandomValues(new Uint8Array(1))[0] & 127) < 0) throw Error('无法初始化文件编码。');
    let more = 1;
    for (let at = 0; at < file.size; at += chunk) {
      const data = new Uint8Array(await file.slice(at, at + chunk).arrayBuffer());
      Module.HEAPU8.set(data, ptr);
      more = Module._cimbare_encode(ptr, data.length);
      if (more < 0) throw Error('曲谱编码失败。');
    }
    if (more && Module._cimbare_encode(ptr, 0) !== 0) throw Error('曲谱编码未完成。');
  } finally { Module._free(ptr); }
  draw();
  try { cycleFrames = readCycleLength(mode); }
  catch { /* If canvas readback is unavailable, draw() counts the first complete loop. */ }
  postMessage({type:'show',width:Module.canvas.width,height:Module.canvas.height,totalFrames:cycleFrames});

}

function finish(id) {
  if (Module._cimbard_get_filesize(id) > limit + 65536) throw Error('文件超过可接收的大小。');
  const length = Module._cimbard_get_filename(id, metadataBuffer, 1024);
  if (length <= 0) throw Error('未能读取曲谱文件名，请重新接收。');
  const name = new TextDecoder().decode(Module.HEAPU8.subarray(metadataBuffer, metadataBuffer + length));
  const chunk = Module._cimbard_get_decompress_bufsize();
  const ptr = Module._malloc(chunk);
  const parts = [];
  let total = 0;
  try {
    while (true) {
      const len = Module._cimbard_decompress_read(id, ptr, chunk);
      if (len === 0 || (len === -14 && total > 0)) break;
      if (len < 0) throw Error('曲谱解压失败，请重新接收。');
      total += len;
      if (total > limit) throw Error('解压后的文件超过 16 MiB。');
      parts.push(Module.HEAPU8.slice(ptr, ptr + len));
    }
  } finally { Module._free(ptr); }
  if (!total) throw Error('收到的文件为空。');
  postMessage({type:'file', name, blob:new Blob(parts)});
}

function decode({pixels, width, height}) {
  if (!width || !height || pixels.length !== width * height * 4 || pixels.length > 1920 * 1920 * 4) throw Error('摄像头画面尺寸无效。');
  if (pixels.length > cameraCapacity) {
    Module._free(cameraBuffer);
    cameraCapacity = pixels.length;
    cameraBuffer = Module._malloc(cameraCapacity);
  }
  if (!lockedMode) {
    const mode = modes[scanIndex++ % modes.length];
    if (decodeMode !== mode) {
      Module._cimbard_configure_decode(mode);
      decodeMode = mode;
    }
  }
  Module.HEAPU8.set(pixels, cameraBuffer);
  const length = Module._cimbard_scan_extract_decode(cameraBuffer, width, height, 4, fountainBuffer, fountainCapacity);
  let progress;
  if (length > 0) {
    const result = Module._cimbard_fountain_decode(fountainBuffer, length);

    if (result > 0) { finish(Number(BigInt.asUintN(32, BigInt(result)))); return; }
    const len = Module._cimbard_get_report(metadataBuffer, 1024);
    try {
      const report = JSON.parse(new TextDecoder().decode(Module.HEAPU8.subarray(metadataBuffer, metadataBuffer + len)));
      if (result >= 0 && Array.isArray(report) && report.some(n => Number.isFinite(n) && n > 0)) {
        lockedMode = true;
        progress = Math.min(100, Math.max(...report.filter(Number.isFinite)) * 100);
      }
    } catch { /* The codec also emits plain-text scan diagnostics. */ }
  }
  // -3 means extraction found no complete symbol. Zero means extraction succeeded
  // but the sampled cells supplied no usable data.
  if (length < 0 && length !== -3) throw Error('无法处理摄像头画面，请重新开启接收。');
  postMessage({type:'frame', located:length >= 0, progress});
}

self.onmessage = async ({data}) => {
  try {
    if (data.type === 'animate') { animate(data.running); return; }
    if (data.type === 'frame') { decode(data); return; }
    if (data.canvas) prepareSender(data.canvas);
    await new Promise((resolve, reject) => {
      Module.onRuntimeInitialized = resolve;
      Module.onAbort = () => reject(Error('无法启动 Cimbar 编解码器。'));
      importScripts('cimbar_js.2026-11-18T0531.js');
    });
    if (data.canvas) { await encode(data.file, data.mode ?? 68); return; }
    for (const mode of modes) {
      Module._cimbard_configure_decode(mode);
      fountainCapacity = Math.max(fountainCapacity, Module._cimbard_get_bufsize());
    }
    fountainBuffer = Module._malloc(fountainCapacity);
    metadataBuffer = Module._malloc(1024);
    postMessage({type:'ready'});
  } catch (error) { postMessage({type:'error', message:String(error.message || error)}); }
};
// Modified by AI on 2026-12-08 22:43:41
