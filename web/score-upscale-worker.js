'use strict';

const bound = (x, lo, hi) => Math.max(lo, Math.min(x, hi));
const progress = fraction => postMessage({progress:Math.round(100 * fraction)});

function taps(length, output, mode) {
 const radius = mode === 'lanczos' ? 4 : 2, count = 2 * radius;
 const indices = new Int32Array(output * count), weights = new Float32Array(output * count);
 function kernel(d) {
  if (!d) return 1;
  if (d >= radius) return 0;
  if (mode === 'lanczos') {
   const a = Math.PI * d;
   return Math.sin(a) * Math.sin(a / 4) * 4 / (a * a);
  }
  // Keys bicubic with a = -0.75, as in OpenCV INTER_CUBIC.
  return d <= 1 ? 1.25*d**3 - 2.25*d*d + 1 : -.75*d**3 + 3.75*d*d - 6*d + 3;
 }
 for (let i = 0; i < output; i++) {
  const pos = (i + .5) * length / output - .5, start = Math.floor(pos) - radius + 1;
  let sum = 0;
  for (let k = 0; k < count; k++) {
   indices[i*count+k] = bound(start+k, 0, length-1);
   sum += weights[i*count+k] = kernel(Math.abs(pos-start-k));
  }
  for (let k = 0; k < count; k++) weights[i*count+k] /= sum;
 }
 return {indices, weights, count};
}

function interpolate({pixels, width, height, outW, outH, mode}) {
 const out = new Uint8ClampedArray(outW*outH*4);
 const xs = taps(width,outW,mode), ys = taps(height,outH,mode);
 const rows = new Map();
 for (let y = 0; y < outH; y++) {
  const first = ys.indices[y*ys.count];
  for (const key of rows.keys()) if (key < first) rows.delete(key);
  const row = new Float32Array(outW*3);
  for (let k = 0; k < ys.count; k++) {
   const sy = ys.indices[y*ys.count+k], wy = ys.weights[y*ys.count+k];
   let line = rows.get(sy);
   if (!line) {
    line = new Float32Array(outW*3);
    for (let x = 0; x < outW; x++) for (let j = 0; j < xs.count; j++) {
     const at = 4*(sy*width+xs.indices[x*xs.count+j]), weight = xs.weights[x*xs.count+j];
     for (let c = 0; c < 3; c++) line[x*3+c] += weight*pixels[at+c];
    }
    rows.set(sy,line);
   }
   for (let i = 0; i < line.length; i++) row[i] += line[i]*wy;
  }
  for (let x = 0; x < outW; x++) {
   const at = 4*(y*outW+x);
   for (let c=0;c<3;c++) out[at+c] = row[3*x+c];
   out[at+3] = 255;
  }
  if (y % 64 === 0) progress(y/outH);
 }
 return out;
}

async function neural({pixels, width, height, mode}) {
 const dir = new URL('vendor/score-sr/', self.location.href);
 importScripts(new URL('ort.wasm.min.js', dir).href);
 ort.env.wasm.numThreads = 1;
 ort.env.wasm.wasmPaths = dir.href;
 const session = await ort.InferenceSession.create(new URL(mode+'.onnx',dir).href, {executionProviders:['wasm']});
 const mono = mode === 'fsrcnn', valid = mode === 'waifu2x';
 const channels = mono ? 1 : 3, halo = valid ? 7 : mono ? 6 : 36, tile = 128;
 const out = new Uint8ClampedArray(width*height*16);
 let completed = 0;
 try {
  for (let y = 0; y < height; y += tile) for (let x = 0; x < width; x += tile) {
   const w = Math.min(tile,width-x), h = Math.min(tile,height-y);
   // Same-padded networks must see the actual page boundary. Waifu2x uses valid convolutions.
   const left = valid ? x-halo : Math.max(0,x-halo), top = valid ? y-halo : Math.max(0,y-halo);
   const right = valid ? x+w+halo : Math.min(width,x+w+halo), bottom = valid ? y+h+halo : Math.min(height,y+h+halo);
   const iw = right-left, ih = bottom-top, area = iw*ih;
   const input = new Float32Array(area*channels);
   for (let j = 0; j < ih; j++) for (let i = 0; i < iw; i++) {
    const at = (bound(top+j,0,height-1)*width+bound(left+i,0,width-1))*4, p = j*iw+i;
    if (mono) input[p] = (.299*pixels[at]+.587*pixels[at+1]+.114*pixels[at+2])/255;
    else for (let c=0;c<3;c++) input[c*area+p] = pixels[at+c]/255;
   }
   const outputs = await session.run({x:new ort.Tensor('float32',input,[1,channels,ih,iw])});
   const tensor = outputs[session.outputNames[0]], [, , oh, ow] = tensor.dims, values = tensor.data;
   const dx = valid ? 0 : (x-left)*2, dy = valid ? 0 : (y-top)*2;
   for (let j=0;j<h*2;j++) for (let i=0;i<w*2;i++) {
    const pos = (dy+j)*ow + dx+i, at = 4*((2*y+j)*width*2+2*x+i);
    if (mono) {
     const src = 4*((y+(j>>1))*width+x+(i>>1));
     const delta = values[pos]*255 - (.299*pixels[src]+.587*pixels[src+1]+.114*pixels[src+2]);
     for (let c=0;c<3;c++) out[at+c] = pixels[src+c]+delta;
    } else for (let c=0;c<3;c++) out[at+c] = values[pos+c*ow*oh]*255;
    out[at+3] = 255;
   }
   completed += w*h;
   progress(completed/(width*height));
  }
  return out;
 } finally { await session.release(); }
}

self.onmessage = async ({data}) => {
 try {
  const pixels = ['cubic','lanczos'].includes(data.mode) ? interpolate(data) : await neural(data);
  postMessage({pixels},[pixels.buffer]);
 } catch (error) { postMessage({error:String(error?.message || error)}); }
};
// Modified by AI on 2026-12-06 16:25:46
