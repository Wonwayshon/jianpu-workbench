'use strict';
(() => {
const $ = id => document.getElementById(id);
const panel = $('scoreSendPanel'), stage = $('sendStage');
const extensions = {pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',avif:'image/avif',heic:'image/heic',heif:'image/heif',gif:'image/gif',tif:'image/tiff',tiff:'image/tiff',bmp:'image/bmp'};
let method = navigator.onLine === false ? 'optical' : 'lan';
let active = null, received = null, shareFile = null;
let manuallySelected = false;
const nativeLan = typeof window.Platform?.lanTransfer === 'function';
let lan = null;
const transfer = (action, id = '') => Platform.lanTransfer(action, id);
const fileSize = bytes => bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + ' MiB' : Math.ceil(bytes / 1024) + ' KiB';

function showLan(session, state) {
  if (session !== lan) return;
  session.state = state;
  const select = $('lanDevices'), previous = select.value;
  const devices = state.devices || [];
  const signature = JSON.stringify(devices);
  if (signature !== session.devices) {
    session.devices = signature;
    select.replaceChildren(...devices.map(d => new Option(d.name + ' · ' + d.host + (d.secure ? '' : ' · HTTP'), d.id)));
    if (!devices.length) select.add(new Option('等待发现设备…', ''));
    if (devices.some(d => d.id === previous)) select.value = previous;
  }
  $('lanIdentity').textContent = [state.name, state.address, state.warning].filter(Boolean).join(' · ');
  $('lanSend').disabled = !select.value || !!session.picking || !!state.sending;
  $('lanCancel').hidden = !state.sending;
  $('lanProgress').textContent = state.sending ? '已发送 ' + fileSize(state.sending.bytes) + ' / ' + fileSize(state.sending.size) : '';
  const offer = state.offer, saved = state.received;
  $('lanAccept').hidden = $('lanDecline').hidden = !offer?.waiting;
  $('lanSave').hidden = $('lanDiscard').hidden = !saved;
  $('lanIncoming').textContent = offer ? offer.sender + ' · ' + offer.name + ' · ' +
    (offer.waiting ? fileSize(offer.size) : '接收中 ' + fileSize(offer.bytes) + ' / ' + fileSize(offer.size))
    : saved ? '已收到 ' + saved.name : state.message || '';
}

async function pollLan(session) {
  try { if (!panel.hidden && !document.hidden) showLan(session, await transfer('state')); }
  catch (e) { if (session === lan) say(String(e.message || e)); }
  if (session === lan) session.timer = setTimeout(() => pollLan(session), 650);
}

let stopping = Promise.resolve();
function closeLan() {
  const session = lan;
  if (!session) return;
  lan = null;
  clearTimeout(session.timer);
  $('lanOnline').hidden = $('lanRefresh').hidden = true;
  $('lanIdentity').textContent = '';
  $('lanToggle').textContent = '开启局域网收发';
  $('lanToggle').disabled = false;
  stopping = session.ready.catch(() => {}).then(() => transfer('stop')).catch(e => say(String(e.message || e)));
}

$('lanToggle').onclick = async () => {
  if (lan) { closeLan(); say(''); return; }
  const session = lan = {};
  $('lanToggle').disabled = true;
  say('正在开启…');
  try {
    session.ready = stopping.then(() => transfer('start'));
    const state = await session.ready;
    if (session !== lan) return;
    $('lanToggle').textContent = '关闭收发';
    $('lanToggle').disabled = $('lanOnline').hidden = $('lanRefresh').hidden = false;
    showLan(session, state);
    say('');
    pollLan(session);
  } catch (e) { if (session === lan) { closeLan(); say(String(e.message || e)); } }
};

async function lanAction(action, id = '') {
  const session = lan;
  if (!session) return;
  try {
    if (action === 'send') { session.picking = true; $('lanSend').disabled = true; }
    const result = await transfer(action, id);
    if (session !== lan) return;
    if (action === 'save' && result) { await transfer('discard', id); say('文件已保存。'); }
    if (action === 'send' && result) say('对方已收到文件。');
    showLan(session, await transfer('state'));
  } catch (e) { if (session === lan) say(String(e.message || e)); }
  finally {
    if (action === 'send' && session === lan) { session.picking = false; showLan(session, session.state); }
  }
}
$('lanSend').onclick = () => lanAction('send', $('lanDevices').value);
$('lanFind').onclick = () => lanAction('find', $('lanIp').value.trim());
$('lanRefresh').onclick = () => lanAction('refresh');
$('lanCancel').onclick = () => lanAction('cancel');
for (const [button, action] of [['lanAccept','accept'],['lanDecline','decline'],['lanSave','save'],['lanDiscard','discard']]) {
  $(button).onclick = () => lanAction(action, (lan?.state.offer || lan?.state.received)?.id);
}
const cameraKey = 'flute.cimbar.camera';
function preferredCamera() {
  try { return localStorage.getItem(cameraKey) || ''; } catch { return ''; }
}
function rememberCamera(id) {
  try { localStorage.setItem(cameraKey, id); } catch { /* Storage can be unavailable in private browsing. */ }
}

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
    session.resize?.disconnect();
    if (session.fit) window.removeEventListener('resize', session.fit);
    session.stream?.getTracks().forEach(track => track.stop());
    session.lock?.release().catch(() => {});
    cancelAnimationFrame(session.frame);
  }
  stage.style.removeProperty('height');
  stage.replaceChildren();
  stage.hidden = true;
  received = shareFile = null;
  for (const id of ['sendCancel','sendSave','sendShare','sendRun','sendCameraRow','sendZoomRow']) $(id).hidden = true;
  $('sendDensity').disabled = false;
  $('sendDensityRow').hidden = method !== 'optical';
  $('sendRun').textContent = '开始发送';
  $('sendPick').disabled = false;
  $('sendScan').disabled = false;
}
function select(value) {
  closeLan();
  reset();
  method = value;
  const optical = value === 'optical';
  $('lanControls').hidden = optical || !nativeLan;
  $('sendPick').hidden = !optical && nativeLan;
  $('sendLan').setAttribute('aria-pressed', String(!optical));
  $('sendOptical').setAttribute('aria-pressed', String(optical));
  $('sendScan').hidden = $('sendDensityRow').hidden = !optical;
  $('sendHelp').textContent = optical
    ? '接收端对准完整码图，再由发送端点「开始发送」。对焦困难时可选特大码点。单文件上限 16 MiB。'
    : nativeLan ? '连接同一 Wi-Fi 或热点，开启收发后选择对方的笛调之间或 LocalSend。收到曲谱后请先保存，再关闭收发。'
    : '两台设备连接同一 Wi-Fi 或热点，并安装 LocalSend。接收端打开 LocalSend，发送端选择曲谱和接收设备。';
  say('');
}
function fail(session, error) {
  if (active !== session) return;
  reset();
  say(error?.name === 'NotAllowedError' ? '摄像头权限未开启，请在系统或浏览器设置中允许访问。' : String(error?.message || error));
}
function requestCamera(id) {
  const lens = id ? {deviceId:{exact:id}} : {facingMode:{ideal:'environment'}};
  return navigator.mediaDevices.getUserMedia({video:{...lens,width:{ideal:1920},resizeMode:{ideal:'none'}},audio:false});
}
function namedMainLens(devices, currentTrack) {
  // Some WebViews expose facing and focal length only in their localized device names.
  const auxiliary = /front|user.facing|telephoto|tele\b|macro|前置|前摄|长焦|微距/i;
  if (currentTrack.getSettings().facingMode !== 'user' && !auxiliary.test(currentTrack.label)) return;
  return devices.find(d => /back|rear|environment|后置|后摄/i.test(d.label)
    && /main|primary|wide|1\s*[x×]|主摄|广角/i.test(d.label)
    && !/ultra|超广|tele|长焦|macro|微距/i.test(d.label));
}
async function useCamera(session, video, wanted, fallback, remember = false) {
  session.switching = true;
  const picker = $('sendCamera');
  picker.disabled = true;
  $('sendZoomRow').hidden = true;
  // Android devices may require releasing the current camera before opening another.
  session.stream?.getTracks().forEach(track => track.stop());
  let stream, recovered = false;
  try {
    try { stream = await requestCamera(wanted); }
    catch (e) {
      if (!wanted || e.name === 'NotAllowedError' || active !== session) throw e;
      stream = await requestCamera(fallback);
      recovered = true;
    }
    if (active !== session) { stream.getTracks().forEach(t => t.stop()); return; }
    session.stream = stream;
    const track = stream.getVideoTracks()[0];
    const zoom = track.getCapabilities?.().zoom;
    if (zoom && zoom.max > zoom.min) {
      const normal = Math.max(zoom.min, Math.min(1, zoom.max));
      await track.applyConstraints({...track.getConstraints(),advanced:[{zoom:normal}]}).catch(() => {});
      if (active !== session) return;
      const slider = $('sendZoom');
      slider.min = zoom.min; slider.max = zoom.max; slider.step = zoom.step || 0.1;
      slider.value = track.getSettings().zoom ?? normal;
      $('sendZoomValue').textContent = Number(slider.value).toFixed(1) + '×';
      $('sendZoomRow').hidden = false;
    }
    video.srcObject = stream;
    await video.play();
    if (active !== session) return;
    const devices = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter(d => d.kind === 'videoinput' && d.deviceId);
    if (active !== session) return;
    const current = track.getSettings().deviceId || devices.find(d => d.label && d.label === track.label)?.deviceId || '';
    if (!wanted) {
      const main = namedMainLens(devices, track);
      if (main && main.deviceId !== current) return await useCamera(session, video, main.deviceId, current);
    }
    picker.replaceChildren(...devices.map((d,i) => new Option(d.label || '摄像头 ' + (i+1), d.deviceId)));
    if (!devices.some(d => d.deviceId === current)) picker.add(new Option(track.label || '当前镜头', current), 0);
    picker.value = current;
    picker.disabled = picker.options.length <= 1;
    if (remember && !recovered && current) rememberCamera(current);
    else if (recovered && !fallback) rememberCamera('');
    $('sendCameraRow').hidden = false;
    if (recovered) say('所选镜头不可用，已打开可用镜头。');
  } finally { session.switching = false; }
}
$('sendCamera').onchange = async () => {
  const session = active;
  if (!session?.stream || session.switching) return;
  const previous = session.stream.getVideoTracks()[0]?.getSettings().deviceId || '';
  try { await useCamera(session, stage.querySelector('video'), $('sendCamera').value, previous, true); }
  catch (error) { fail(session, error); }
};
$('sendZoom').onchange = async event => {
  const session = active, track = session?.stream?.getVideoTracks()[0];
  if (!track) return;
  try { await track.applyConstraints({...track.getConstraints(),advanced:[{zoom:Number(event.target.value)}]}); }
  catch { if (active === session) say('这个镜头无法设置所选倍率。'); }
  if (active === session && track === session.stream.getVideoTracks()[0]) {
    event.target.value = track.getSettings().zoom ?? event.target.value;
    $('sendZoomValue').textContent = Number(event.target.value).toFixed(1) + '×';
  }
};
// Use the orientation that gives each transmitted symbol the most screen pixels.
function fitSymbols(session, canvas, width, height) {
  session.fit = () => {
    if (active !== session) return;
    const w = stage.clientWidth, h = innerHeight * 0.68;
    if (!w || !h) return;
    const normal = Math.min(w / width, h / height);
    const rotated = Math.min(w / height, h / width);
    const turn = rotated > normal;
    const scale = Math.max(normal, rotated);
    canvas.style.width = width * scale + 'px';
    canvas.style.height = height * scale + 'px';
    stage.style.height = (turn ? width : height) * scale + 'px';
    canvas.style.transform = 'translate(-50%,-50%) rotate(' + (turn ? 90 : 0) + 'deg)';
  };
  session.resize = new ResizeObserver(session.fit);
  session.resize.observe(panel);
  window.addEventListener('resize', session.fit);
  session.fit();
}
async function optical(file) {
  reset();
  const session = active = {file, running:false};
  $('sendCancel').hidden = false;
  $('sendPick').disabled = $('sendScan').disabled = true;
  say(file ? '正在生成动态图…' : '正在启动摄像头…');
  try {
    let video, context;
    if (file) {
      if (file.size < 1 || file.size > 16 * 1024 * 1024) throw Error('请选择 16 MiB 以内的非空曲谱。');
      $('sendDensity').disabled = true;
    } else {
      $('sendDensityRow').hidden = true;
      if (!navigator.mediaDevices?.getUserMedia) throw Error('此页面无法访问摄像头，请使用 App 或通过 HTTPS 打开。');
      video = document.createElement('video');
      video.autoplay = video.muted = video.playsInline = true;
      stage.replaceChildren(video);
      stage.hidden = false;
      await useCamera(session, video, preferredCamera(), '');
      if (active !== session) return;
      context = document.createElement('canvas').getContext('2d', {willReadFrequently:true});
    }
    const worker = session.worker = new Worker('vendor/cimbar/transfer-worker.js');
    worker.onerror = () => fail(session, Error('Cimbar 无法启动，请确认本地组件已加载并使用新版浏览器。'));
    function capture() {
      if (active !== session) return;
      if (session.switching || video.readyState < 2 || !video.videoWidth) {
        session.frame = requestAnimationFrame(capture);
        return;
      }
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
        fitSymbols(session, stage.querySelector('canvas'), data.width, data.height);
        $('sendRun').hidden = false;
        $('sendDensity').disabled = false;
        say(file.name + ' · 对准静止码后点「开始发送」。');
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
      worker.postMessage({type:'encode', canvas:offscreen, file, mode:Number($('sendDensity').value)}, [offscreen]);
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
  if (!manuallySelected && !lan && !active && !shareFile && method === 'lan') select('optical');
});
$('sendPick').onclick = async () => {
  if (method === 'lan' && !navigator.canShare) {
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
$('sendDensity').onchange = () => {
  if (active?.file && !active.started) optical(active.file);
};
$('sendRun').onclick = () => {
  const session = active;
  if (!session?.file || !session.worker) return;
  session.started = true;
  session.running = !session.running;
  $('sendDensity').disabled = true;
  session.worker.postMessage({type:'animate', running:session.running});
  $('sendRun').textContent = session.running ? '暂停' : '继续发送';
  say(session.file.name + (session.running ? ' · 正在发送，对方收到后点「结束」。' : ' · 已暂停，接收进度可继续。'));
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
window.addEventListener('pagehide', () => { closeLan(); reset(); });
select(method);
})();
// Modified by AI on 2026-12-04 23:35:45
