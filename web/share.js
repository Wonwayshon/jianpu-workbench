'use strict';
// Share codes: an archive's text (title, note, pages) as a pure-content QR code, no server involved.
// JSON → UTF-8 → deflate-raw → Base45, prefixed "DTZJ1:". Base45 fits the QR alphanumeric mode (5.5 bits per
// character), about 20% denser than base64 in byte mode. Scanning: camera (BarcodeDetector or jsQR), a photo,
// or a pasted code.
(() => {
const PREFIX='DTZJ1:',TEXT_PREFIX='DTZJ1B:',B45='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
// External scanners open our GitHub Pages handoff URL; the fragment stays client-side so the page
// attempts to launch the installed app (flutekeylab://import) and falls back to GitHub Releases.
const WEB_SHARE_URL='https://wonwayshon.github.io/jianpu-workbench/#';
const RELEASES_URL='https://github.com/Wonwayshon/jianpu-workbench/releases/latest';
const APP_PACKAGE='wang.weixuan.flutekeylab';
// Capacity of QR version 40 in alphanumeric mode at error correction L / M.
const MAX_L=4296,MAX_M=3391;

function b45encode(bytes){
 let out='';
 for(let i=0;i<bytes.length;i+=2){
  if(i+1<bytes.length){let x=bytes[i]*256+bytes[i+1];const e=x%45;x=(x-e)/45;const d=x%45;out+=B45[e]+B45[d]+B45[(x-d)/45]}
  else{const x=bytes[i];out+=B45[x%45]+B45[Math.floor(x/45)]}
 }
 return out;
}
function b45decode(str){
 const v=[...str].map(c=>{const i=B45.indexOf(c);if(i<0)throw new Error('分享码里有无效字符。');return i}),out=[];
 for(let i=0;i<v.length;i+=3){
  if(i+2<v.length){const x=v[i]+v[i+1]*45+v[i+2]*2025;if(x>65535)throw new Error('分享码已损坏。');out.push(x>>8,x&255)}
  else if(i+1<v.length){const x=v[i]+v[i+1]*45;if(x>255)throw new Error('分享码已损坏。');out.push(x)}
  else throw new Error('分享码不完整。');
 }
 return new Uint8Array(out);
}
async function pipe(bytes,stream){return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer())}

// Legacy sidecar codes carried overrides as [page, offset, marking] in an optional e field.
// Keep their decoder; newly generated codes preserve overrides inline in the exact original text.
const MARK=/(^|[^\s\[])\[([^\]\d\s][^\]\s]{0,15})\]/gm,MARK_TEXT=/^[^\]\d\s\[][^\]\s\[]{0,15}$/;
function splitMarks(text){
 const marks=[];let removed=0;
 const clean=text.replace(MARK,(m,a,b,o,str)=>{const lineStart=str.lastIndexOf('\n',o)+1;if(/^\s*$/.test(str.slice(lineStart,o+a.length)))return m;marks.push([o+a.length-removed,b]);removed+=b.length+2;return a});
 return {clean,marks};
}
function joinMarks(text,marks){
 let out=text;for(const [at,mark] of [...marks].sort((x,y)=>y[0]-x[0]))out=out.slice(0,at)+'['+mark+']'+out.slice(at);return out;
}
// Inline overrides keep the compatible QR readable by existing apps. Text codes use space-free Base64url.
function b64encode(bytes){let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
function b64decode(s){if(!s||!/^[A-Za-z0-9_-]+$/.test(s)||s.length%4===1)throw new Error('分享码已损坏。');const text=atob(s.replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(text,c=>c.charCodeAt(0))}
async function pack(data,prefix=TEXT_PREFIX){const bytes=new TextEncoder().encode(JSON.stringify(data));if(bytes.length>2*1024*1024)throw new Error('分享内容超过 2 MB。');const packed=await pipe(bytes,new CompressionStream('deflate-raw'));const code=prefix+(prefix===PREFIX?b45encode(packed):b64encode(packed));if(code.length>100000)throw new Error('分享码超过长度限制，请拆分谱子。');return code}
async function unpack(code,prefix){if(String(code||'').length>100000)throw new Error('分享码过长。');const text=String(code||'').trim(),at=text.indexOf(prefix);if(at<0)throw new Error('分享码类型不正确。');const body=text.slice(at+prefix.length),packed=prefix===PREFIX?b45decode(body.replace(/\s+/g,m=>m.includes('\n')?'':m)):b64decode(body.replace(/\s/g,''));const bytes=await SecurityLimits.readStream(new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw')),2*1024*1024);try{return JSON.parse(await bytes.text())}catch{throw new Error('分享码内容无法读取。')}}
function content(record){const pages=(record.results||[]).filter(r=>r.text.trim()).map(r=>[r.page,r.text]);if(!pages.length)throw new Error('这份存档还没有识别出的文字。');return {t:record.title,n:record.note||undefined,p:pages}}
async function encode(record,{text=false}={}){return pack(content(record),text?TEXT_PREFIX:PREFIX)}
async function decode(code){
 const data=await unpack(code,String(code).includes(TEXT_PREFIX)?TEXT_PREFIX:PREFIX);
 if(typeof data.t!=='string'||!Array.isArray(data.p)||!data.p.length||data.p.length>300||data.t.length>120)throw new Error('分享码内容无法读取。');
 const pages=new Set();for(const p of data.p){if(!Array.isArray(p)||!Number.isSafeInteger(p[0])||p[0]<1||pages.has(p[0])||typeof p[1]!=='string'||p[1].length>100000)throw new Error('分享码页码或文字无效。');pages.add(p[0])}
 // Markings that do not fit their page are dropped; the score itself still imports.
 const marks=new Map(),seen=new Set();
 if(Array.isArray(data.e)&&data.e.length<=20000)for(const e of data.e){
  if(!Array.isArray(e)||!pages.has(e[0])||!Number.isSafeInteger(e[1])||e[1]<0||typeof e[2]!=='string'||!MARK_TEXT.test(e[2])||seen.has(e[0]+':'+e[1]))continue;
  seen.add(e[0]+':'+e[1]);if(!marks.has(e[0]))marks.set(e[0],[]);marks.get(e[0]).push([e[1],e[2]]);
 }
 return {title:data.t,note:typeof data.n==='string'?data.n:'',pages:data.p.map(([page,text])=>({page,text:joinMarks(text,(marks.get(page)||[]).filter(([at])=>at<=text.length))}))};
}

function qrSvg(code,{level=code.length>MAX_M?'L':'M',link=code.startsWith(PREFIX)||code.startsWith(TEXT_PREFIX)}={}){
 let qr=null,linked=false;
 if(!['M','L'].includes(level))throw new Error('无效的二维码纠错等级。');
 if(code.length>(level==='M'?MAX_M:MAX_L))return null;
 if(link){
  try{
   // Use URL-safe Base64url (DTZJ1B:) in the QR link fragment so browsers/cameras never mangle Base45 spaces or %.
   const urlCode=code.startsWith(TEXT_PREFIX)?code:TEXT_PREFIX+b64encode(b45decode(code.slice(PREFIX.length)));
   const q=qrcode(0,level);q.addData(WEB_SHARE_URL+urlCode,'Byte');q.make();
   qr=q;linked=true;
  }catch{/* Near version-40 limit: fall back to raw Alphanumeric code so max capacity is preserved. */}
 }
 if(!qr){qr=qrcode(0,level);qr.addData(code,code.startsWith(TEXT_PREFIX)?'Byte':'Alphanumeric');qr.make()}
 const n=qr.getModuleCount(),q=4;let d='';
 for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(qr.isDark(r,c))d+=`M${c+q} ${r+q}h1v1h-1z`;
 return {svg:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n+2*q} ${n+2*q}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`,modules:n,level,path:d,linked};
}

// Workers are local and bounded. Closing the sheet aborts every pending compression attempt.
function strongDeflate(bytes,{iterations,signal,timeout=2000}){
 return new Promise((resolve,reject)=>{
  let worker=null,timer=0,settled=false;
  const finish=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);worker?.terminate();signal?.removeEventListener('abort',abort);error?reject(error):resolve(value)};
  const abort=()=>finish(new DOMException('分享已取消','AbortError'));
  if(signal?.aborted){abort();return}
  try{worker=new Worker(new URL('share-compression-worker.js',document.baseURI));
   worker.onmessage=({data})=>{if(data.error)finish(new Error(data.error));else if(data.bytes instanceof Uint8Array)finish(null,data.bytes);else finish(new Error('压缩结果无效'))};
   worker.onerror=e=>{e.preventDefault?.();finish(new Error('压缩组件无法运行'))};
   signal?.addEventListener('abort',abort,{once:true});timer=setTimeout(()=>finish(new Error('压缩计算超时')),timeout);
   const input=bytes.slice();worker.postMessage({bytes:input,iterations},[input.buffer]);
  }catch(e){finish(e)}
 });
}
function encoded(packed,prefix){const code=prefix+(prefix===PREFIX?b45encode(packed):b64encode(packed));if(code.length>100000)throw new Error('分享码超过长度限制，请拆分谱子。');return code}
function resultFor(packed,stage,initialLevel,link){
 const code=encoded(packed,PREFIX);let qr=qrSvg(code,link===undefined?{}:{link});
 // Do not accidentally increase density when stronger compression crosses the automatic L→M boundary.
 if(initialLevel==='L'&&qr?.level==='M'){const low=qrSvg(code,{level:'L',...(link===undefined?{}:{link})});if(low.modules<qr.modules)qr=low}
 return {code,shortCode:encoded(packed,TEXT_PREFIX),qr,packedBytes:packed.length,stage};
}
async function verified(packed,original){
 const blob=await SecurityLimits.readStream(new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw')),original.length);
 const bytes=new Uint8Array(await blob.arrayBuffer());return bytes.length===original.length&&bytes.every((v,i)=>v===original[i]);
}
async function prepare(record,{onProgress,signal,compressor=strongDeflate,budget=4000}={}){
 const bytes=new TextEncoder().encode(JSON.stringify(content(record)));if(bytes.length>2*1024*1024)throw new Error('分享内容超过 2 MB。');
 const check=()=>{if(signal?.aborted)throw new DOMException('分享已取消','AbortError')};check();
 const packed=await pipe(bytes,new CompressionStream('deflate-raw'));check();let best=resultFor(packed,'fast');
 const fastBytes=best.packedBytes,fastModules=best.qr?.modules||null,initialLevel=best.qr?.level,initialLink=best.qr?best.qr.linked:undefined;
 onProgress?.({stage:'fast',result:best});
 let attempted=false,fallback=false;
 if(!best.qr||best.qr.modules>121){const end=performance.now()+Math.max(0,Math.min(4000,budget));
  for(const [iterations,stage] of [[5,'strong'],[15,'maximum']]){
   check();const remaining=end-performance.now();if(remaining<100)break;attempted=true;onProgress?.({stage,result:best});
   try{const trial=await compressor(bytes,{iterations,signal,timeout:Math.min(remaining,iterations===5?2000:2500)});check();
    if(!(trial instanceof Uint8Array)||trial.length>=best.packedBytes)continue;
    if(!await verified(trial,bytes)){fallback=true;continue}check();const candidate=resultFor(trial,stage,initialLevel||best.qr?.level,initialLink);
    if((candidate.qr?.modules??Infinity)<=(best.qr?.modules??Infinity))best=candidate;
   }catch(e){check();fallback=true;break}
   if(best.qr&&best.qr.modules<=121)break;
  }
 }
 return {...best,fastBytes,fastModules,attempted,fallback,savedBytes:fastBytes-best.packedBytes};
}
const $=id=>document.getElementById(id);let shareTicket=0,shareAbort=null;const shareCloseBound=new WeakSet();
async function show(record){
 shareAbort?.abort();const controller=shareAbort=new AbortController(),ticket=++shareTicket,dlg=$('shareDialog');
 const short=$('shareCopyShort');
 $('shareTitle').textContent='分享曲谱';$('shareStatus').textContent='正在生成二维码…';$('shareQr').replaceChildren();$('shareInfo').textContent='';
 for(const b of [$('shareCopy'),$('shareSave'),short]){b.hidden=false;b.disabled=true} $('shareSave').hidden=true;
 if(!shareCloseBound.has(dlg)){shareCloseBound.add(dlg);dlg.addEventListener('close',()=>{if(!dlg.open)shareAbort?.abort()})}if(!dlg.open)dlg.showModal?dlg.showModal():dlg.setAttribute('open','');
 const current=()=>ticket===shareTicket&&dlg.open&&!controller.signal.aborted;
 let result;
 try{result=await prepare(record,{signal:controller.signal,onProgress:({stage})=>{if(!current())return;$('shareStatus').textContent=stage==='fast'?'正在检查二维码容量…':stage==='strong'?'数据较大，正在尝试加强压缩…':'正在尝试更充分的压缩…'}})}
 catch(e){if(current()){$('shareInfo').textContent=e.message;$('shareStatus').textContent='';for(const b of [$('shareCopy'),$('shareSave'),short])b.hidden=true}return}
 if(!current())return;const {code,shortCode,qr:q}=result;
 const pages=record.results.filter(row=>row.text.trim()).length;
 const card=q?await shareCard(q,record.title,pages):null;
 if(!current())return;
 if(card)$('shareQr').replaceChildren(card);
 else $('shareInfo').textContent='这份曲谱超出单张二维码容量，请复制分享码发送。';
 $('shareStatus').textContent='';
 for(const b of [$('shareCopy'),$('shareSave'),short])b.disabled=false;$('shareSave').hidden=!card;
 async function copy(value,message){
  try{await Platform.copyText(value);if(current())$('shareStatus').textContent=message}
  catch(error){if(current())$('shareStatus').textContent=error.message}
 }
 $('shareCopy').onclick=()=>copy(code,'已复制，可在「谱库 → 添加乐谱 → 扫码 / 分享码导入」粘贴。');
 short.onclick=()=>copy(shortCode,'短分享码已复制，请用支持短码的新版 App 导入。');
 $('shareSave').onclick=async()=>{
  const button=$('shareSave');button.disabled=true;
  try{
   const png=await new Promise(resolve=>card.toBlob(resolve,'image/png'));
   if(!png)throw new Error('图片生成失败，请重试。');
   const saved=await ScoreLibrary.saveBlob(png,record.title+'-分享码.png','image/png');
   if(current())$('shareStatus').textContent=saved===false?'':'分享图片已导出。';
  }catch(error){if(current())$('shareStatus').textContent=error.message}
  finally{if(current())button.disabled=false}
 };
}
async function shareCard(qr,title,pages){
 const canvas=document.createElement('canvas'),g=canvas.getContext('2d');
 const width=1080,margin=48,modules=qr.modules+8;
 // Draw whole modules at integer coordinates. The SVG path includes the quiet zone.
 const scale=Math.floor((width-margin*2)/modules),size=modules*scale;
 const font='system-ui, "PingFang SC", sans-serif';
 const titleFont='bold 78px "Songti SC", "Noto Serif CJK SC", "Noto Serif CJK", serif';
 g.font=titleFont;
 const lines=[''];
 for(const char of title){
  const i=lines.length-1;
  if(g.measureText(lines[i]+char).width<=width-margin*2){lines[i]+=char;continue}
  if(!i){lines.push(char);continue}
  const letters=Array.from(lines[i]);
  while(letters.length&&g.measureText(letters.join('')+'…').width>width-margin*2)letters.pop();
  lines[i]=letters.join('')+'…';break;
 }
 const header=238+(lines.length-1)*92,qrTop=header+24,stub=qrTop+size+30;
 canvas.width=width;canvas.height=stub+182;
 canvas.setAttribute('role','img');
 canvas.setAttribute('aria-label',title+'，'+pages+' 页曲谱。相机扫码直达笛调之间，或在 App 内「添加乐谱 → 扫码导入」。');
 g.fillStyle='#fff9ec';g.fillRect(0,0,width,header);
 // Five engraved staff lines curve out of the corner, clear of the title and QR.
 g.save();g.beginPath();g.rect(0,0,width,112);g.clip();g.strokeStyle='#c9ad78';g.lineWidth=2.5;
 for(let i=0;i<5;i++){
  const y=14*i;
  g.beginPath();g.moveTo(width-360,-56+y);g.bezierCurveTo(width-210,162+y,width-84,-28+y,width+36,34+y);g.stroke();
 }
 g.restore();
 const logo=new Image();logo.src='assets/logo-light.png';
 let brandX=margin;
 try{await logo.decode();g.drawImage(logo,margin-8,26,72,72);brandX+=76}catch{}
 g.fillStyle='#273a35';g.font='600 39px '+font;g.fillText('笛调之间',brandX,76);
 g.fillStyle='#22302a';g.font=titleFont;
 lines.forEach((line,i)=>g.fillText(line,margin,194+i*92));
 g.fillStyle='#fff';g.fillRect(0,header,width,stub-header);
 g.save();g.translate(Math.floor((width-size)/2),qrTop);g.scale(scale,scale);g.fillStyle='#000';g.fill(new Path2D(qr.path));g.restore();
 g.fillStyle='#213e35';g.fillRect(0,stub,width,canvas.height-stub);
 g.strokeStyle='#cbbd9c';g.lineWidth=3;g.setLineDash([12,9]);g.beginPath();g.moveTo(0,stub);g.lineTo(width,stub);g.stroke();g.setLineDash([]);
 g.fillStyle='#fff9ec';g.font='600 42px '+font;g.fillText('扫码打开 · 笛调之间',margin,stub+70);
 const guideText='相机直扫拉起  ·  或 App 内 添加乐谱 → 扫码导入';
 g.font='500 28px '+font;
 const pillW=Math.min(width-230-margin,Math.ceil(g.measureText(guideText).width)+36),pillH=48,pillY=stub+100;
 g.fillStyle='rgba(255,249,236,0.12)';g.strokeStyle='rgba(255,249,236,0.24)';g.lineWidth=2;
 g.beginPath();g.roundRect(margin,pillY,pillW,pillH,24);g.fill();g.stroke();
 g.fillStyle='#e8eee0';g.fillText(guideText,margin+18,pillY+34);
 const count=String(pages),countX=width-94;
 g.strokeStyle='#648477';g.lineWidth=2;g.beginPath();g.moveTo(width-194,stub+34);g.lineTo(width-194,stub+148);g.stroke();
 g.textAlign='center';g.fillStyle='#fff9ec';g.font='56px Georgia, serif';g.fillText(count,countX,stub+86);
 g.fillStyle='#e1e7d8';g.font='31px '+font;g.fillText('页曲谱',countX,stub+136);
 return canvas;
}

// ---------- scanning ----------
let cameraTicket=0,stream=null,raf=0,jsqrLoad=null,detector=null;
function loadJsQR(){return jsqrLoad||(jsqrLoad=new Promise((ok,no)=>{if(window.jsQR)return ok();const s=document.createElement('script');s.src='vendor/jsQR.js';s.onload=ok;s.onerror=()=>no(new Error('扫码组件加载失败。'));document.head.append(s)}))}
async function detectIn(source,w,h){
 if(detector===null){try{detector='BarcodeDetector' in window&&(await BarcodeDetector.getSupportedFormats()).includes('qr_code')?new BarcodeDetector({formats:['qr_code']}):false}catch{detector=false}}
 if(detector){try{const r=await detector.detect(source);if(r[0]?.rawValue)return r[0].rawValue}catch{}}
 await loadJsQR();
 const c=detectIn.canvas||(detectIn.canvas=document.createElement('canvas')),scale=Math.min(1,1600/Math.max(w,h));
 c.width=Math.round(w*scale);c.height=Math.round(h*scale);const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(source,0,0,c.width,c.height);
 const r=jsQR(g.getImageData(0,0,c.width,c.height).data,c.width,c.height,{inversionAttempts:'dontInvert'});return r?.data||null;
}
let scanSession=null;
const shareCode=text=>typeof text==='string'&&(text.includes(PREFIX)||text.includes(TEXT_PREFIX));
function scanStatus(message,error=false){
 const status=$('scanStatus');status.textContent=message;status.classList.toggle('error',error);
}
function cameraState(state){
 const stage=$('scanVideo').parentElement;
 stage.dataset.cameraState=state;stage.hidden=state==='idle';
 $('scanCamera').textContent=stage.hidden?'打开相机':'关闭相机';
}
function stopCamera(){
 cameraTicket++;cancelAnimationFrame(raf);raf=0;
 stream?.getTracks().forEach(t=>t.stop());stream=null;
 $('scanVideo').srcObject=null;cameraState('idle');
}
async function startCamera(){
 stopCamera();
 const ticket=cameraTicket,v=$('scanVideo'),stage=v.parentElement;
 cameraState('loading');scanStatus('正在打开相机…');
 try{
  const next=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment',width:{ideal:1920},height:{ideal:1080}},audio:false});
  if(ticket!==cameraTicket){next.getTracks().forEach(t=>t.stop());return}
  stream=next;v.srcObject=next;await v.play();
 }catch{
  if(ticket!==cameraTicket)return;
  stopCamera();scanStatus('无法打开相机，可以选择二维码图片或粘贴分享码。',true);return;
 }
 if(ticket!==cameraTicket)return;
 let busy=false,last=0;
 const loop=async t=>{
  if(ticket!==cameraTicket)return;
  raf=requestAnimationFrame(loop);if(v.readyState<2||!v.videoWidth)return;
  if(stage.dataset.cameraState==='loading'){cameraState('ready');scanStatus('把二维码放进取景框内。')}
  if(busy||t-last<180)return;busy=true;last=t;
  try{
   const code=await detectIn(v,v.videoWidth,v.videoHeight);
   if(code&&ticket===cameraTicket){if(shareCode(code))await importScan(()=>code);else scanStatus('扫到的不是笛调之间的分享码。',true)}
  }catch(error){if(ticket===cameraTicket){stopCamera();scanStatus(error.message,true)}}
  finally{busy=false}
 };
 raf=requestAnimationFrame(loop);
}
function scanBusy(busy){
 for(const id of ['scanChoosePhoto','scanChooseFile','scanCamera','scanPaste'])$(id).disabled=busy;
}
async function importScan(readCode,message='正在导入曲谱…'){
 const session=scanSession,dlg=$('scanDialog');
 if(!session||session.busy||!dlg.open)return;
 const current=()=>scanSession===session&&dlg.open;
 session.busy=true;scanBusy(true);stopCamera();scanStatus(message);
 try{
  const code=await readCode(current);
  if(!current())return;
  if(!code){scanStatus('');return}
  if(!shareCode(code))throw new Error('识别到的内容不是笛调之间的曲谱分享码。');
  const data=await decode(code);
  if(!current())return;
  scanStatus('正在导入曲谱…');await session.callback(data);
  if(current())dlg.close();
 }catch(error){if(current())scanStatus(error.message||'导入失败，请重试。',true)}
 finally{if(current()){session.busy=false;scanBusy(false)}}
}
async function readScanImage(file){
 if(file.type&&file.type!=='application/octet-stream'&&!file.type.startsWith('image/'))throw new Error('请选择二维码图片。');
 if(file.size>80*1024*1024)throw new Error('图片超过 80 MB，请裁切后重试。');
 let image,url;
 try{
  if(typeof createImageBitmap==='function')image=await createImageBitmap(file).catch(()=>null);
  if(!image){url=URL.createObjectURL(file);image=new Image();image.src=url;await image.decode()}
 }catch{throw new Error('无法读取图片，请换用 PNG、JPEG 或 WebP 图片。')}
 finally{if(url)URL.revokeObjectURL(url)}
 try{
  const width=image.naturalWidth||image.width,height=image.naturalHeight||image.height;
  if(width*height>32000000)throw new Error('图片尺寸过大，请裁切二维码后重试。');
  const code=await detectIn(image,width,height);
  if(!code)throw new Error('图片中没有找到二维码，请换一张清晰的图片。');
  return code;
 }finally{image.close?.()}
}
function scan(callback){
 const dlg=$('scanDialog');if(dlg.open)return;
 const android=Platform.kind==='android';
 const touch=android||Platform.kind!=='desktop'&&(navigator.maxTouchPoints>0&&matchMedia('(pointer: coarse)').matches);
 scanSession={callback,busy:false};scanBusy(false);scanStatus('');
 dlg.dataset.pointer=touch?'touch':'desktop';
 $('scanDropHint').hidden=touch;$('scanChooseFile').hidden=!android;
 $('scanChoosePhoto').textContent=android?'从相册选择':'选择图片';
 $('scanShortcut').textContent=/Mac/.test(navigator.platform)?'⌘V':'Ctrl+V';
 dlg.showModal?dlg.showModal():dlg.setAttribute('open','');
}
function bind(){
 const dlg=$('scanDialog'),drop=$('scanDrop');
 let dragDepth=0;
 const importImage=file=>importScan(()=>readScanImage(file),'正在识别二维码图片…');
 const clearDrag=()=>{dragDepth=0;drop.removeAttribute('data-dragging')};
 dlg.onclose=()=>{if(!dlg.open){scanSession=null;stopCamera();clearDrag()}};
 for(const [inputId,button] of [['scanPhoto','scanChoosePhoto'],['scanFile','scanChooseFile']]){
  const input=$(inputId);$(button).onclick=()=>input.click();
  input.onchange=()=>{const file=input.files[0];input.value='';if(file)importImage(file)};
 }
 $('scanCamera').onclick=()=>{if($('scanVideo').parentElement.hidden)startCamera();else{stopCamera();scanStatus('')}};
 $('scanPaste').onclick=()=>importScan(async current=>{
  let text='';try{text=await Platform.readClipboard()}catch{}
  if(!current())return null;
  return shareCode(text)?text:AppDialogs.pasteCode(text);
 },'');
 dlg.addEventListener('paste',event=>{
  const clipboard=event.clipboardData;if(!clipboard)return;
  const image=[...clipboard.items].find(item=>item.kind==='file'&&item.type.startsWith('image/'))?.getAsFile()
   ||[...clipboard.files].find(file=>file.type.startsWith('image/'));
  const text=clipboard.getData('text/plain');
  if(image||shareCode(text)){event.preventDefault();if(image)importImage(image);else importScan(()=>text)}
 });
 const fileDrag=event=>event.dataTransfer?.types.includes('Files');
 dlg.addEventListener('dragenter',event=>{
  if(!fileDrag(event))return;
  event.preventDefault();dragDepth++;drop.toggleAttribute('data-dragging',!scanSession?.busy);
 });
 dlg.addEventListener('dragover',event=>{
  if(!fileDrag(event))return;
  event.preventDefault();event.dataTransfer.dropEffect=scanSession?.busy?'none':'copy';
 });
 dlg.addEventListener('dragleave',()=>{if(dragDepth>0&&!--dragDepth)clearDrag()});
 dlg.addEventListener('drop',event=>{
  clearDrag();if(!fileDrag(event))return;
  event.preventDefault();
  const files=[...event.dataTransfer.files],file=files.find(item=>item.type.startsWith('image/'))||files[0];
  if(file)importImage(file);
 });
}
function extractShareCode(raw){
 if(typeof raw!=='string'||raw.length>120000)return null;
 let text=raw.trim();
 try{
  if(/^(https?|flutekeylab):/i.test(text)){
   const u=new URL(text);
   const q=u.searchParams.get('code');
   let frag=u.hash?u.hash.slice(1):'';
   if(frag)try{frag=decodeURIComponent(frag)}catch{}
   text=(q||frag||text).trim();
  }else if(text.startsWith('#')){
   let frag=text.slice(1);
   try{frag=decodeURIComponent(frag)}catch{}
   text=frag.trim();
  }
 }catch{}
 const at=text.includes(TEXT_PREFIX)?text.indexOf(TEXT_PREFIX):text.indexOf(PREFIX);
 if(at<0)return null;
 const code=text.slice(at).trim();
 return code.length<=100000?code:null;
}
function buildDeepLink(code,{android=false}={}){
 const encoded=encodeURIComponent(code);
 if(android){
  return `intent://import?code=${encoded}#Intent;scheme=flutekeylab;package=${APP_PACKAGE};S.browser_fallback_url=${encodeURIComponent(RELEASES_URL)};end`;
 }
 return `flutekeylab://import?code=${encoded}`;
}
async function handleWebShareHash({onOpenInWeb,onImportNative}={}){
 const rawHash=typeof location==='object'?location.hash||'':'';
 const code=extractShareCode(rawHash);
 if(!code)return false;
 try{history.replaceState(null,'',location.pathname+location.search)}catch{}
 // Inside native app, hand straight to in-app import dialog.
 if(window.Platform?.kind!=='browser'&&onImportNative){onImportNative(code);return true}
 let data;
 try{data=await decode(code)}catch{return false}
 const ua=typeof navigator==='object'?navigator.userAgent||'':'';
 const isWeChat=/MicroMessenger/i.test(ua),isAndroid=/Android/i.test(ua);
 const deepLink=buildDeepLink(code,{android:isAndroid});
 const dlg=document.createElement('dialog');
 dlg.id='shareHandoffDialog';dlg.className='sheet share-handoff-sheet';dlg.setAttribute('aria-label','打开分享乐谱');
 const body=document.createElement('div');body.className='sheet-body';
 const head=document.createElement('div');head.className='sheet-head';
 const title=document.createElement('h2');title.textContent='收到分享的乐谱';
 const close=window.AppSheets?AppSheets.closeButton():Object.assign(document.createElement('button'),{type:'button',textContent:'✕'});
 head.append(title,close);
 const card=document.createElement('div');card.className='incoming-file-card';
 const badge=document.createElement('span');badge.className='archive-icon type-text';badge.textContent='谱';badge.setAttribute('aria-hidden','true');
 const info=document.createElement('div');info.className='storage-info';
 const nameEl=document.createElement('strong');nameEl.textContent=data.title||'分享的乐谱';
 const metaEl=document.createElement('small');metaEl.textContent=`${data.pages.length} 页简谱`+(data.note?` · ${data.note}`:'');
 info.append(nameEl,metaEl);card.append(badge,info);
 const hint=document.createElement('p');hint.className='share-handoff-note';
 const status=document.createElement('p');status.className='subtle share-handoff-countdown';status.setAttribute('role','status');
 const actions=document.createElement('div');actions.className='share-handoff-actions';
 let timer=0,tick=0,settled=false;
 const stopFallback=()=>{settled=true;clearTimeout(timer);clearInterval(tick);status.textContent=''};
 const cleanup=()=>{
  stopFallback();
  document.removeEventListener('visibilitychange',onLeave);
  window.removeEventListener('pagehide',onLeave);
  window.removeEventListener('blur',onLeave);
  dlg.remove();
 };
 const onLeave=()=>stopFallback();
 document.addEventListener('visibilitychange',onLeave);
 window.addEventListener('pagehide',onLeave);
 window.addEventListener('blur',onLeave);
 close.onclick=()=>{stopFallback();dlg.close()};
 dlg.addEventListener('close',cleanup,{once:true});
 dlg.addEventListener('click',e=>{if(e.target===dlg){stopFallback();dlg.close()}});
 const launchApp=()=>{
  try{
   const a=document.createElement('a');a.href=deepLink;a.style.display='none';
   document.body.append(a);a.click();a.remove();
  }catch{try{location.href=deepLink}catch{}}
 };
 const goDownload=()=>{stopFallback();location.href=RELEASES_URL};
 if(isWeChat){
  hint.textContent='微信内置浏览器不支持直接拉起应用。请点右上角「···」选择「在浏览器中打开」以启动「笛调之间」，或直接在下方操作：';
  const webBtn=document.createElement('md-filled-button');webBtn.type='button';webBtn.textContent='在网页版查看';
  webBtn.onclick=()=>{stopFallback();dlg.close();onOpenInWeb?.(data)};
  const copyBtn=document.createElement('md-filled-tonal-button');copyBtn.type='button';copyBtn.textContent='复制分享码';
  copyBtn.onclick=async()=>{try{await Platform.copyText(code);status.textContent='分享码已复制，打开「笛调之间 → 谱库 → 添加乐谱 → 扫码 / 分享码导入」粘贴即可。'}catch{status.textContent='复制失败，请长按手动复制。'}};
  const dlBtn=document.createElement('md-outlined-button');dlBtn.type='button';dlBtn.textContent='前往 GitHub 下载';
  dlBtn.onclick=goDownload;
  actions.append(webBtn,copyBtn,dlBtn);
 }else{
  hint.textContent='正在尝试启动本地「笛调之间」并进入导入画面；如弹出系统提示，请点击「打开」。';
  const openBtn=document.createElement('md-filled-button');openBtn.id='shareHandoffOpenApp';openBtn.type='button';openBtn.textContent='打开「笛调之间」导入';
  openBtn.onclick=()=>{stopFallback();launchApp()};
  const dlBtn=document.createElement('md-filled-tonal-button');dlBtn.id='shareHandoffDownload';dlBtn.type='button';dlBtn.textContent='前往 GitHub 下载';
  dlBtn.onclick=goDownload;
  const webBtn=document.createElement('md-text-button');webBtn.id='shareHandoffWeb';webBtn.type='button';webBtn.textContent='改用网页版直接查看';
  webBtn.onclick=()=>{stopFallback();dlg.close();onOpenInWeb?.(data)};
  actions.append(openBtn,dlBtn,webBtn);
 }
 body.append(head,card,hint,status,actions);dlg.append(body);document.body.append(dlg);
 if(dlg.showModal)dlg.showModal();else dlg.setAttribute('open','');
 if(!isWeChat){
  // Trigger OS "Open 笛调之间?" prompt; if app is not installed and page stays focused, fall back to GitHub Releases.
  launchApp();
  let left=4;
  status.textContent=`若未安装应用，${left} 秒后将自动前往 GitHub 下载页（点下方按钮可取消）。`;
  tick=setInterval(()=>{
   if(settled)return;
   left--;
   if(left>0)status.textContent=`若未安装应用，${left} 秒后将自动前往 GitHub 下载页（点下方按钮可取消）。`;
   else{clearInterval(tick);status.textContent='正在前往 GitHub 下载页…'}
  },1000);
  timer=setTimeout(()=>{if(!settled&&!document.hidden)goDownload()},4200);
 }
 return true;
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind);else bind();
window.ScoreShare={encode,decode,show,scan,qrSvg,b45encode,b45decode,splitMarks,joinMarks,pack,unpack,prepare,strongDeflate,extractShareCode,buildDeepLink,handleWebShareHash,WEB_SHARE_URL,RELEASES_URL,capacity:{maxCharacters:MAX_L,maxCompressedBytes:2860,maxModules:177}};
})();
// Modified by AI on 2026-12-29 09:53:00
