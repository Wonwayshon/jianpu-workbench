const asset = path => new URL('./vendor/pdfjs/' + path, import.meta.url).href;
let library;

export async function createPdfTask(file, password, options = {}) {
 if (!library) {
  library = import('./vendor/pdfjs/pdf.min.mjs').then(pdf => {
   pdf.GlobalWorkerOptions.workerSrc = asset('pdf.worker.min.mjs');
   return pdf;
  }).catch(error => {
   library = null;
   throw new Error('PDF 组件无法启动，请更新 Android System WebView / Chrome。' + error.message);
  });
 }
 const pdf = await library;
 return pdf.getDocument({
  ...options, data: new Uint8Array(await file.arrayBuffer()), password, isEvalSupported: false, enableXfa: false,
  cMapUrl: asset('cmaps/'), cMapPacked: true, standardFontDataUrl: asset('standard_fonts/'), wasmUrl: asset('wasm/')
 });
}
// Modified by AI on 2026-12-24 10:04:00
