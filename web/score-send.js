'use strict';
(() => {
const $ = id => document.getElementById(id);
const panel = $('scoreSendPanel'), stage = $('sendStage');
const extensions = {pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',avif:'image/avif',heic:'image/heic',heif:'image/heif',gif:'image/gif',tif:'image/tiff',tiff:'image/tiff',bmp:'image/bmp'};
let method = navigator.onLine === false ? 'optical' : 'lan';
let active = null, received = null, shareFile = null;
let manuallySelected = false;
const say = text => { $('sendStatus').textContent = text; };
function fileType(name) {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  return Object.hasOwn(extensions, ext) ? extensions[ext] : '';
}
function reset() {
  const session = active;
  active = null;
  if (session) {
    session.worker?.terminate();
    session.stream?.getTracks().forEach(track => track.stop());
    session.lock?.release().catch(() => {});
    cancelAnimationFrame(session.frame);
  }
  stage.replaceChildren();
  stage.hidden = true;
  received = shareFile = null;
  for (const id of ['sendCancel','sendSave','sendShare']) $(id).hidden = true;
  $('sendPick').disabled = false;
  $('sendScan').disabled = false;
}
function select(value) {
  reset();
  method = value;
  const optical = value === 'optical';
  $('sendLan').setAttribute('aria-pressed', String(!optical));
  $('sendOptical').setAttribute('aria-pressed', String(optical));
  $('sendScan').hidden = !optical;
  $('sendHelp').textContent = optical
    ? '发送端选择曲谱，接收端点「摄像头接收」，将整个动态图放入取景框。每次可传 16 MiB 以内的文件。'
    : '两台设备连接同一 Wi-Fi 或热点，并安装 LocalSend。接收端打开 LocalSend，发送端选择曲谱和接收设备。';
  say('');
}
function fail(session, error) {
  if (active !== session) return;
  reset();
  say(error?.name === 'NotAllowedError' ? '摄像头权限未开启，请在系统或浏览器设置中允许访问。' : String(error?.message || error));
}
async function optical(file) {
  reset();
  const session = active = {};
  $('sendCancel').hidden = false;
  $('sendPick').disabled = $('sendScan').disabled = true;
  say(file ? '正在生成动态图…' : '正在启动摄像头…');
  try {
    let video, context;
    if (file) {
      if (file.size < 1 || file.size > 16 * 1024 * 1024) throw Error('请选择 16 MiB 以内的非空曲谱。');
    } else {
      if (!navigator.mediaDevices?.getUserMedia) throw Error('此页面无法访问摄像头，请使用 App 或通过 HTTPS 打开。');
      const stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}},audio:false});
      if (active !== session) { stream.getTracks().forEach(track => track.stop()); return; }
      session.stream = stream;
      video = document.createElement('video');
      video.autoplay = video.muted = video.playsInline = true;
      video.srcObject = stream;
      stage.replaceChildren(video);
      stage.hidden = false;
      await video.play();
      if (active !== session) return;
      context = document.createElement('canvas').getContext('2d', {willReadFrequently:true});
    }
    const worker = session.worker = new Worker('vendor/cimbar/transfer-worker.js');
    worker.onerror = () => fail(session, Error('Cimbar 无法启动，请确认本地组件已加载并使用新版浏览器。'));
    function capture() {
      if (active !== session || !video.videoWidth) return;
      try {
        const scale = Math.min(1, 1920 / Math.max(video.videoWidth, video.videoHeight));
        const w = Math.round(video.videoWidth * scale), h = Math.round(video.videoHeight * scale), buffer = context.canvas;
        if (buffer.width !== w || buffer.height !== h) { buffer.width = w; buffer.height = h; }
        context.drawImage(video, 0, 0, w, h);
        const pixels = context.getImageData(0, 0, w, h).data;
        worker.postMessage({type:'frame', pixels, width:w, height:h}, [pixels.buffer]);
      } catch (e) { fail(session, e); }
    }
    worker.onmessage = ({data}) => {
      if (active !== session) return;
      if (data.type === 'error') return fail(session, Error(data.message));
      if (data.type === 'show') {
        say(file.name + ' · 正在循环显示。对方收到后点「结束」。');
      } else if (data.type === 'ready' || data.type === 'frame') {
        if (data.type === 'ready') say('请对准完整的彩色动态图并保持稳定。');
        else if (Number.isFinite(data.progress)) say('已接收 ' + data.progress + '%');
        session.frame = requestAnimationFrame(capture);
      } else if (data.type === 'file') {
        const name = data.name.split(/[\\/]/).pop().replace(/[<>:"|?*\u0000-\u001f\u007f]/g, '_').slice(-160);
        const mime = fileType(name);
        if (!mime) return fail(session, Error('此文件类型无法作为曲谱保存。'));
        reset();
        received = {name, blob:data.blob.slice(0, data.blob.size, mime)};
        $('sendSave').hidden = false;
        say('已收到 ' + name + ' · ' + Math.ceil(data.blob.size / 1024) + ' KiB');
      }
    };
    if (file) {
      const canvas = document.createElement('canvas');
      if (!canvas.transferControlToOffscreen) throw Error('此设备无法绘制 Cimbar 动态图，请使用新版浏览器或 LocalSend。');
      canvas.setAttribute('aria-label','Cimbar 文件传输动态图');
      stage.replaceChildren(canvas);
      stage.hidden = false;
      const offscreen = canvas.transferControlToOffscreen();
      worker.postMessage({type:'encode', canvas:offscreen, file}, [offscreen]);
    } else worker.postMessage({type:'receive'});
    navigator.wakeLock?.request('screen').then(lock => {
      if (active === session) session.lock = lock;
      else lock.release().catch(() => {});
    }).catch(() => {});
  } catch (e) { fail(session, e); }
}
function choose(value) {
  manuallySelected = true;
  if (method !== value) select(value);
}
$('sendLan').onclick = () => choose('lan');
$('sendOptical').onclick = () => choose('optical');
window.addEventListener('offline', () => {
  if (!manuallySelected && !active && !shareFile && method === 'lan') select('optical');
});
$('sendPick').onclick = async () => {
  if (method === 'lan' && Platform.sendWithLocalSend) {
    reset();
    const session = active = {};
    $('sendPick').disabled = true;
    try {
      const opened = await Platform.sendWithLocalSend();
      if (active === session) { reset(); say(opened ? '已交给 LocalSend，请选择接收设备。' : ''); }
    } catch (e) { fail(session, e); }
  } else if (method === 'lan' && !navigator.canShare) {
    say('当前浏览器无法分享文件。请在 LocalSend 中选择曲谱，或切换到 Cimbar。');
  } else $('sendFile').click();
};
$('sendFile').onchange = event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  reset();
  if (!fileType(file.name)) { say('请选择 PDF 或常用图片文件。'); return; }
  if (method === 'optical') { optical(file); return; }
  if (!navigator.canShare?.({files:[file]})) { say('系统不支持分享这种文件，请在 LocalSend 中选择曲谱。'); return; }
  shareFile = file;
  $('sendShare').hidden = false;
  say(file.name + ' · 请在系统分享面板选择 LocalSend。');
};
$('sendShare').onclick = async () => {
  const file = shareFile;
  if (!file) return;
  try { await navigator.share({files:[file]}); if (file === shareFile) { reset(); say('已交给系统分享。'); } }
  catch (e) { if (file === shareFile && e.name !== 'AbortError') say('分享失败，请在 LocalSend 中选择曲谱。'); }
};
$('sendScan').onclick = () => optical(null);
$('sendSave').onclick = async () => {
  const entry = received;
  if (!entry) return;
  try {
    const ok = await Platform.saveBlob(entry.blob, entry.name, entry.blob.type);
    if (entry === received && ok !== false) say('已提交保存 ' + entry.name);
  } catch (e) { if (entry === received) say('保存失败，请重试。'); }
};
$('sendCancel').onclick = () => { reset(); say('传输已结束。'); };
new MutationObserver(() => { if (panel.hidden && active) { reset(); say('传输已结束。'); } }).observe(panel, {attributes:true, attributeFilter:['hidden']});
window.addEventListener('pagehide', reset);
select(method);
})();
// Modified by AI on 2026-12-04 18:02:32
