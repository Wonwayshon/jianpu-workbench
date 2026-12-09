'use strict';
(() => {
const $ = id => document.getElementById(id);
const panel = $('scoreSendPanel'), stage = $('sendStage');
const extensions = {pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',avif:'image/avif',heic:'image/heic',heif:'image/heif',gif:'image/gif',tif:'image/tiff',tiff:'image/tiff',bmp:'image/bmp'};
const nativeLan = typeof window.Platform?.lanTransfer === 'function';
let method = nativeLan && navigator.onLine !== false ? 'lan' : 'optical';
let active = null, received = null;
let manuallySelected = false;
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
    : saved ? '已收到 ' + saved.name : state.message || '等待其他设备发送曲谱。';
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

$('lanToggle').onclick = () => withNetworkProgress($('lanToggle'), async () => {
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
});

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
$('lanFind').onclick = () => withNetworkProgress($('lanFind'), () => lanAction('find', $('lanIp').value.trim()));
$('lanRefresh').onclick = () => withNetworkProgress($('lanRefresh'), () => lanAction('refresh'));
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
function layoutActions() {
  const optical = method === 'optical';
  const scanning = !!active && !active.file;
  $('sendActions').hidden = scanning || !optical;
  $('sendTo').hidden = !optical || !!active;
  $('sendPick').hidden = !!active || !optical;
  $('sendDensityRow').hidden = !optical || scanning;
  $('sendFromHelp').textContent = active?.file?.name || '选择文件后开始播放码图。单文件上限 16 MiB。';
}

function setLabel(id, text) {
  if ($(id).textContent !== text) $(id).textContent = text;
}

function updateScan(session) {
  if (active !== session) return;
  const scan = session.scan, now = performance.now();
  let title, hint;
  if (!session.stream || !scan.ready) {
    title = session.stream ? '正在启动解码器' : '正在打开摄像头';
    hint = session.stream ? '保持码图完整入镜。' : '若系统询问，请允许摄像头访问。';
    if (session.worker && now - scan.loadStart > 30000) {
      fail(session, Error('解码器未能就绪。请结束后重新打开接收，或更新系统浏览器组件。'));
      return;
    }
  } else if (now - scan.lastFrame > 5000) {
    title = '等待摄像头画面';
    hint = '查看预览是否在动，可切换镜头或重新打开摄像头。';
  } else if (scan.percent !== null) {
    title = '正在接收曲谱';
    hint = now - scan.lastAdvance < 4500 ? '保持对准，直到接收完成。'
      : '暂未收到新数据。确认发送端正在播放，保持四角入镜并让码图占满更多画面。';
  } else if (now - scan.lastLocated < 1700) {
    title = '已找到码图，正在辨读';
    hint = '保持对焦。若一直读不清，可在发送端选择特大码点。';
  } else {
    title = '正在寻找码图';
    hint = now - scan.ready < 4500 ? '对准发送端的完整码图，并让对方点「开始发送」。'
      : '尚未识别到完整码图。避开反光，靠近一些，同时保留四角和周围的浅色边缘。';
  }
  setLabel('sendState', title);
  setLabel('scanHint', hint);
  setLabel('scanCount', scan.ready ? '已检查 ' + scan.frames + ' 帧' : '');
  const displayPercent = scan.percent === null ? '' : scan.percent < 1 ? '<1%' : Math.min(99, Math.floor(scan.percent)) + '%';
  setLabel('sendPercent', displayPercent);
  $('sendProgress').hidden = scan.percent === null;
  $('sendProgress').value = Math.min(99, scan.percent ?? 0);
}

const theater = $('sendTheater');
function restoreStage() {
  if (stage.parentElement !== theater || theater.open) return;
  $('sendCameraRow').after(stage);
  active?.fit?.();
}
theater.addEventListener('close', restoreStage);
$('sendLargeClose').onclick = () => theater.close();
$('sendLargeRun').onclick = () => $('sendRun').click();
$('sendExpand').onclick = () => {
  if (!active?.file || theater.open) return;
  $('sendLargeName').textContent = active.file.name;
  $('sendLargeRun').textContent = $('sendRun').textContent;
  theater.append(stage);
  theater.showModal();
  active.fit();
};

function reset() {
  const session = active;
  active = null;
  if (theater.open) theater.close();
  restoreStage();
  $('sendExpand').hidden = true;
  if (session) {
    session.worker?.terminate();
    session.resize?.disconnect();
    if (session.fit) window.removeEventListener('resize', session.fit);
    session.stream?.getTracks().forEach(track => track.stop());
    session.lock?.release().catch(() => {});
    cancelAnimationFrame(session.frame);
    clearInterval(session.watchdog);
    if (session.videoFrame != null) session.video.cancelVideoFrameCallback(session.videoFrame);
  }
  $('sendSession').hidden = $('sendSaveRow').hidden = true;
  for (const id of ['sendState','sendPercent','scanHint','scanCount']) setLabel(id, '');
  $('sendProgress').hidden = true;
  layoutActions();
  stage.style.removeProperty('height');
  delete stage.dataset.cameraState;
  stage.replaceChildren();
  stage.hidden = true;
  received = null;
  for (const id of ['sendCancel','sendSave','sendRun','sendCameraRow','sendZoomRow']) $(id).hidden = true;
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
  layoutActions();
  $('sendLan').setAttribute('aria-pressed', String(!optical));
  $('sendOptical').setAttribute('aria-pressed', String(optical));
  $('sendScan').hidden = $('sendDensityRow').hidden = !optical;
  $('sendHelp').textContent = optical
    ? '用 Cimbar 离线扫码传输。发送端显示码图，接收端打开摄像头。'
    : '连接同一 Wi-Fi 或热点，开启收发后选择对方的笛调之间或 LocalSend。收到曲谱后请先保存，再关闭收发。';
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
  stage.dataset.cameraState = 'loading';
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
    const capabilities = track.getCapabilities?.() || {};
    if (capabilities.focusMode?.includes('continuous')) {
      await track.applyConstraints({...track.getConstraints(),advanced:[{focusMode:'continuous'}]}).catch(() => {});
      if (active !== session) return;
    }
    const zoom = capabilities.zoom;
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
    stage.dataset.cameraState = 'ready';
    const devices = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter(d => d.kind === 'videoinput' && d.deviceId);
    if (active !== session) return;
    const current = track.getSettings().deviceId || devices.find(d => d.label && d.label === track.label)?.deviceId || '';
    if (!wanted || recovered) {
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
    // Leave all four corner markers visible against a light surround, including in dark mode.
    const margin = 12, w = stage.clientWidth - 2 * margin;
    if (theater.open) stage.style.removeProperty('height');
    const h = (theater.open ? stage.clientHeight : innerHeight * 0.68) - 2 * margin;
    if (w <= 0 || h <= 0) return;
    const normal = Math.min(w / width, h / height);
    const rotated = Math.min(w / height, h / width);
    const turn = rotated > normal;
    const scale = Math.max(normal, rotated);
    canvas.style.width = width * scale + 'px';
    canvas.style.height = height * scale + 'px';
    if (!theater.open) stage.style.height = ((turn ? width : height) * scale + 2 * margin) + 'px';
    canvas.style.transform = 'translate(-50%,-50%) rotate(' + (turn ? 90 : 0) + 'deg)';
  };
  session.resize = new ResizeObserver(session.fit);
  session.resize.observe(panel);
  session.resize.observe(theater);
  window.addEventListener('resize', session.fit);
  session.fit();
}
async function optical(file) {
  reset();
  const session = active = {file, running:false};
  layoutActions();
  $('sendSession').hidden = $('sendCancel').hidden = false;
  if (file) setLabel('sendState', '准备发送');
  else {
    session.scan = {frames:0, percent:null, lastLocated:-Infinity, lastFrame:0, lastAdvance:0, ready:0};
    updateScan(session);
    session.watchdog = setInterval(() => updateScan(session), 500);
  }
  $('sendPick').disabled = $('sendScan').disabled = true;
  say(file ? '正在生成动态图…' : '');
  try {
    let video, context;
    if (file) {
      if (file.size < 1 || file.size > 16 * 1024 * 1024) throw Error('请选择 16 MiB 以内的非空曲谱。');
      $('sendDensity').disabled = true;
    } else {
      $('sendDensityRow').hidden = true;
      if (!navigator.mediaDevices?.getUserMedia) throw Error('此页面无法访问摄像头，请使用 App 或通过 HTTPS 打开。');
      video = session.video = document.createElement('video');
      video.autoplay = video.muted = video.playsInline = true;
      const loading = document.createElement('md-circular-progress');
      loading.className = 'wave-progress';loading.indeterminate = true;loading.setAttribute('aria-label','正在打开摄像头');
      stage.replaceChildren(video, loading);
      stage.hidden = false;
      await useCamera(session, video, preferredCamera(), '');
      if (active !== session) return;
      context = document.createElement('canvas').getContext('2d', {willReadFrequently:true});
    }
    const worker = session.worker = new Worker('vendor/cimbar/transfer-worker.js');
    worker.onerror = () => fail(session, Error('Cimbar 无法启动，请确认本地组件已加载并使用新版浏览器。'));
    function nextFrame() {
      if (video.requestVideoFrameCallback) session.videoFrame = video.requestVideoFrameCallback(capture);
      else session.frame = requestAnimationFrame(capture);
    }
    function capture() {
      if (active !== session) return;
      if (session.switching || video.readyState < 2 || !video.videoWidth || session.lastVideoTime === video.currentTime) {
        nextFrame();
        return;
      }
      try {
        session.lastVideoTime = video.currentTime;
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
      if (data.type === 'show' || data.type === 'cycle') {
        const label = data.totalFrames ? `每轮共 ${data.totalFrames} 帧` : '首轮播放后显示帧数';
        setLabel('sendPercent', label);
        setLabel('sendLargeFrames', label);
      }
      if (data.type === 'show') {
        fitSymbols(session, stage.querySelector('canvas'), data.width, data.height);
        $('sendRun').hidden = false;
        $('sendExpand').hidden = typeof theater.showModal !== 'function';
        $('sendDensity').disabled = false;
        setLabel('sendState', '等待开始');
        say('让对方对准码图，再点「开始发送」。');
      } else if (data.type === 'ready' || data.type === 'frame') {
        const scan = session.scan, now = performance.now();
        scan.lastFrame = now;
        if (data.type === 'ready') {
          scan.ready = now;
          updateScan(session);
        } else {
          scan.frames++;
          if (data.located) scan.lastLocated = now;
          if (Number.isFinite(data.progress) && (scan.percent === null || data.progress > scan.percent)) {
            scan.percent = data.progress;
            scan.lastAdvance = now;
            updateScan(session);
          }
        }
        nextFrame();
      } else if (data.type === 'file') {
        const name = data.name.split(/[\\/]/).pop().replace(/[<>:"|?*\u0000-\u001f\u007f]/g, '_').slice(-160);
        const mime = fileType(name);
        if (!mime) return fail(session, Error('此文件类型无法作为曲谱保存。'));
        reset();
        received = {name, blob:data.blob.slice(0, data.blob.size, mime)};
        $('sendSession').hidden = $('sendProgress').hidden = $('sendSaveRow').hidden = $('sendSave').hidden = false;
        setLabel('sendState', '接收完成');
        $('sendProgress').value = 100;
        setLabel('sendPercent', '100%');
        setLabel('scanHint', name + ' · ' + fileSize(data.blob.size));
        say('');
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
    } else {
      session.scan.loadStart = performance.now();
      worker.postMessage({type:'receive'});
    }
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
$('sendMethods').hidden = !nativeLan;
if (nativeLan) $('sendLan').onclick = () => choose('lan');
$('sendOptical').onclick = () => choose('optical');
window.addEventListener('offline', () => {
  if (!manuallySelected && !lan && !active && method === 'lan') select('optical');
});
$('sendPick').onclick = () => $('sendFile').click();
$('sendFile').onchange = event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  reset();
  if (!fileType(file.name)) { say('请选择 PDF 或常用图片文件。'); return; }
  optical(file);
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
  $('sendLargeRun').textContent = $('sendRun').textContent = session.running ? '暂停' : '继续发送';
  setLabel('sendState', session.running ? '正在发送' : '发送已暂停');
  say(session.running ? '对方保存成功后即可结束。' : '点「继续发送」可接着传输。');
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
// Modified by AI on 2026-12-10 01:25:59
