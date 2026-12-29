'use strict';
(() => {
  const byId = id => document.getElementById(id);
  const state = {doc:null,file:null,loading:false,rendering:false,busy:false,cancelled:false,page:1,results:[],activePage:null,archiveId:null,createdAt:null,sourceName:'',pageCount:0,dirty:false,worker:null,renderTask:null,image:null,fileId:null,fileMeta:null};
  const MAX_PAGES = 20;
  const MAX_FILE_BYTES = 80 * 1024 * 1024;

  function parsePages(value, count) {
    const picked = new Set();
    for (const part of value.trim().replace(/，/g, ',').split(',')) {
      const match = part.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/);
      if (!match) throw new Error('页码请写成 1、1-3 或 1-3,8,12。');
      const first = Number(match[1]), last = Number(match[2] || first);
      if (!Number.isSafeInteger(first) || first < 1 || last < first || last > count) throw new Error(`页码必须在 1–${count} 之间，范围从小到大填写。`);
      if (last - first + 1 > MAX_PAGES) throw new Error(`一次最多识别 ${MAX_PAGES} 页，可分批追加。`);
      for (let page = first; page <= last; page++) {
        picked.add(page);
        if (picked.size > MAX_PAGES) throw new Error(`一次最多识别 ${MAX_PAGES} 页，可分批追加。`);
      }
    }
    return [...picked].sort((a,b) => a-b);
  }
  function joinText(items) {
    let output = '', previousY = null;
    for (const item of items) {
      if (typeof item.str !== 'string') continue;
      const y = item.transform && item.transform[5];
      const changedLine = previousY !== null && Number.isFinite(y) && Math.abs(y-previousY) > Math.max(3, (item.height || 10) * .6);
      if (changedLine && output && !output.endsWith('\n')) output += '\n';
      output += item.str;
      output += item.hasEOL ? '\n' : ' ';
      previousY = item.hasEOL ? null : y;
    }
    return output.replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
  }
  function usableText(text) {
    return (text.match(/[0-7]/g) || []).length >= 8 && !text.includes('\ufffd');
  }
  function checkedRecord(raw, freshId = false) {
    if (!raw || typeof raw.title !== 'string' || !Array.isArray(raw.results) || raw.results.length > 300) throw new Error('存档格式不正确，或单份存档超过 300 页。');
    const unique = new Set();
    const results = raw.results.map(item => {
      if (!item || !Number.isSafeInteger(item.page) || item.page < 1 || unique.has(item.page) || typeof item.text !== 'string' || item.text.length > 100000) throw new Error('存档中的页码或文字无效。');
      unique.add(item.page);
      const preview = typeof item.preview === 'string' ? item.preview : '';
      if (preview && (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(preview) || preview.length > 700000)) throw new Error('存档中的页面预览无效或过大。');
      const erhuEdits=window.ErhuDeveloper?.checkedHistory(item.erhuEdits,item.text);
      return {page:item.page,text:item.text,...(erhuEdits?{erhuEdits}:{}),preview,method:String(item.method || '导入').slice(0,80),reviewed:item.reviewed === true,convertedText:typeof item.convertedText === 'string' ? item.convertedText.slice(0,200000) : ''};
    }).sort((a,b)=>a.page-b.page);
    const settings = raw.settings || {};
    const now = new Date().toISOString();
    const file=typeof raw.fileId==='string'&&/^file-[\w-]{1,80}$/.test(raw.fileId)?{fileId:raw.fileId,fileName:String(raw.fileName||'').slice(0,240),fileType:String(raw.fileType||'').slice(0,80),fileSize:Number(raw.fileSize)||0}:{};
    const note=typeof raw.note==='string'?raw.note.slice(0,1000):'';
    return {schema:2,...file,note,id:freshId ? newId() : (typeof raw.id === 'string' && /^[\w-]{1,100}$/.test(raw.id) ? raw.id : newId()),title:raw.title.slice(0,120),sourceName:String(raw.sourceName || '存档').slice(0,240),pageCount:Math.max(results.length?results[results.length-1].page:0,Number.isSafeInteger(raw.pageCount)?raw.pageCount:0),createdAt:validDate(raw.createdAt,now),updatedAt:validDate(raw.updatedAt,now),results,settings:{key:['0','1','2','3','4','5','6','7','8','9','10','11'].includes(String(settings.key))?String(settings.key):'0',octave:['3','4','5','6'].includes(String(settings.octave))?String(settings.octave):'4',shift:['-12','0','12','24'].includes(String(settings.shift))?String(settings.shift):'0',spelling:['auto','flat','sharp'].includes(settings.spelling)?settings.spelling:'auto'}};
  }
  function validDate(value,fallback) { return typeof value==='string' && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : fallback; }
  function newId() { return 'score-'+Date.now().toString(36)+'-'+Array.from(crypto.getRandomValues(new Uint8Array(8)),v=>v.toString(16).padStart(2,'0')).join(''); }
  function report(id, message, error = false) { const el=byId(id);el.textContent=message;el.classList.toggle('error',error); }
  function backupReport(message,error=false){report('pdfArchiveStatus',message,error);const el=byId('pdfBackupStatus');if(el){el.hidden=false;el.textContent=message;el.classList.toggle('error',error)}}
  function syncControls() {
    const locked=state.loading||state.rendering||state.busy;
    for(const id of ['pdfFile','pdfReload','pdfPage','pdfPrev','pdfNext','pdfGo','pdfPages','pdfMode','pdfRun']) byId(id).disabled=locked || (id!=='pdfFile' && id!=='pdfReload' && !state.doc && !state.image && !state.word);
    byId('pdfReload').disabled=locked||!state.file;
    byId('pdfPrev').disabled=locked||!(state.doc||state.word)||state.page<=1;
    byId('pdfNext').disabled=locked||!(state.doc||state.word)||state.page>=state.pageCount;
    byId('pdfCancel').disabled=!state.busy;
    byId('imageFile').disabled=state.busy||ocrBusy;byId('runOCR').disabled=state.busy||ocrBusy||!selectedImage;
    for(const id of ['pdfResultPage','pdfDraft','pdfReviewed','pdfToScore','pdfSave','pdfExportText','pdfCopyPrompt','pdfSavePage','pdfPrintPage']) byId(id).disabled=locked || !state.results.length;
    byId('pdfToScore').disabled=locked||!currentResult()||!currentResult().reviewed||!currentResult().text.trim();
    byId('pdfImport').disabled=state.busy||state.loading;
    byId('pdfSave').textContent=state.archiveId?'更新这份存档':'保存为新存档';
    byId('pdfDirty').textContent=state.dirty?'有未保存的修改':'';
  }
  function getSettings() { return {key:byId('songKey').value,octave:byId('tonicOctave').value,shift:byId('shift').value,spelling:byId('spelling').value}; }
  function putSettings(s) { byId('songKey').value=s.key;byId('tonicOctave').value=s.octave;byId('shift').value=s.shift;byId('spelling').value=s.spelling;updateScore(); }
  function currentResult() { return state.results.find(row=>row.page===state.activePage); }
  function markDirty() { state.dirty=true;syncControls(); }
  async function canReplace() { return !state.busy && !state.loading && !state.rendering && (!state.dirty || await AppDialogs.confirm({message:'有未保存的结果。是否放弃这些修改，打开另一份内容？'})); }
  async function closeDocument() { if(state.doc){await state.doc.destroy();state.doc=null;} }
  const isImage=file=>['image/png','image/jpeg','image/webp'].includes(file.type)||/\.(png|jpe?g|webp)$/i.test(file.name);
  const isDocx=file=>/\.docx$/i.test(file.name)||file.type==='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const isDoc=file=>/\.doc$/i.test(file.name)||file.type==='application/msword';
  // Word (.docx): body text becomes a "document text" page, embedded pictures become image pages (document order).
  async function readDocx(file){
    const items=await ScoreLibrary.readZip(file),byName=new Map(items.map(i=>[i.name,i.blob]));
    const xml=byName.get('word/document.xml');if(!xml)throw new Error('不是有效的 Word 文档。');
    const parse=async name=>{const b=byName.get(name);if(b.size>8*1024*1024)throw new Error('Word XML 超过 8 MB');const text=await b.text();if(/<!DOCTYPE|<!ENTITY/i.test(text))throw new Error('Word 包含不支持的实体声明');const d=new DOMParser().parseFromString(text,'application/xml');if(d.querySelector('parsererror'))throw new Error('Word XML 损坏');return d};
    const doc=await parse('word/document.xml'),W='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const lines=[...doc.getElementsByTagNameNS(W,'p')].map(p=>{let t='';for(const n of p.getElementsByTagNameNS(W,'*')){if(n.localName==='t')t+=n.textContent;else if(n.localName==='tab')t+=' ';else if(n.localName==='br')t+='\n'}return t});
    const text=lines.join('\n').replace(/\n{3,}/g,'\n\n').trim();
    const rels=new Map();if(byName.has('word/_rels/document.xml.rels'))for(const r of (await parse('word/_rels/document.xml.rels')).getElementsByTagName('Relationship'))rels.set(r.getAttribute('Id'),'word/'+r.getAttribute('Target').replace(/^\/?word\//,''));
    const order=[];for(const el of doc.getElementsByTagName('*'))if(el.localName==='blip'){const id=el.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','embed');const target=rels.get(id);if(target&&!order.includes(target))order.push(target)}
    for(const name of byName.keys())if(/^word\/media\//.test(name)&&!order.includes(name))order.push(name);
    if(text.length>100000||order.length>60)throw new Error('Word 文字或图片数量过多，请分批导入。');const pages=[];let pixels=0;if(text)pages.push({kind:'text',text});
    for(const name of order){if(!/\.(png|jpe?g|gif|bmp|webp)$/i.test(name))continue;try{const bitmap=await SecurityLimits.bitmap(byName.get(name));pixels+=bitmap.width*bitmap.height;if(pixels>32000000){bitmap.close();throw new Error('Word 图片总尺寸过大，请拆分导入。')}pages.push({kind:'image',bitmap})}catch(error){for(const p of pages)p.bitmap?.close();throw error}}
    if(!pages.length)throw new Error('Word 文档里没有文字或可识别的图片。');
    return {pages};
  }
  function drawBitmap(canvas,img,longest){const scale=Math.min(1,longest/Math.max(img.width,img.height));canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));const c=canvas.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,canvas.width,canvas.height);c.drawImage(img,0,0,canvas.width,canvas.height)}
  function drawTextPage(canvas,text){canvas.width=900;canvas.height=1100;const c=canvas.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,900,1100);c.fillStyle='#182d3d';c.font='22px ui-monospace,monospace';text.split('\n').slice(0,44).forEach((l,i)=>c.fillText(l.slice(0,64),24,40+i*24))}
  const COMPRESS_KEY='flute.compressImages';
  const shouldCompressImages=()=>{try{return localStorage.getItem(COMPRESS_KEY)==='1'}catch{return false}};
  function setCompressImages(on){
    try{if(on)localStorage.setItem(COMPRESS_KEY,'1');else localStorage.removeItem(COMPRESS_KEY)}catch{}
    const cb=byId('pdfCompressImage');if(cb)cb.checked=!!on;
  }
  async function compressImageBlob(blob,name='score.jpg',{maxSide=2400,quality=0.82}={}){
    const bitmap=await SecurityLimits.bitmap(blob);
    try{
      const scale=Math.min(1,maxSide/Math.max(1,bitmap.width,bitmap.height));
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));
      canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const out=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
      if(!out||out.size>=blob.size*0.95)return {blob,name,type:blob.type||'image/jpeg',saved:0,compressed:false};
      const nextName=(name||'score').replace(/\.[^.]+$/,'')+'.jpg';
      return {blob:out,name:nextName,type:'image/jpeg',saved:blob.size-out.size,compressed:true};
    }finally{bitmap.close?.()}
  }
  async function prepareFileForStore(file,forceCompress=null){
    const want=forceCompress===null?shouldCompressImages():!!forceCompress;
    if(want&&isImage(file))return compressImageBlob(file,file.name);
    return {blob:file,name:file.name,type:file.type||'application/octet-stream',saved:0,compressed:false};
  }
  // Stores a file in the library without recognition (score manager mode).
  async function addFileOnly(file,forceCompress=null) {
    try{
      const prepared=await prepareFileForStore(file,forceCompress);
      const stored=await ScoreLibrary.storeFile(prepared.blob,prepared.name,prepared.type),now=new Date().toISOString();
      await ScoreLibrary.putRecord(checkedRecord({id:newId(),title:file.name.replace(/\.[^.]+$/,''),sourceName:prepared.name,pageCount:0,createdAt:now,updatedAt:now,results:[],settings:getSettings(),fileId:stored.id,fileName:stored.name,fileType:stored.type,fileSize:stored.size}));
      const extra=prepared.compressed?`（已压缩，节省 ${sizeText(prepared.saved)}）`:stored.deduped?'（与已有原文件相同，已复用）':'';
      report('pdfStatus',`已把「${file.name}」存入谱库（未识别）${extra}。需要时在「我的存档」里打开再识别。`);resetPicker();await refreshArchives();
    }catch(error){report('pdfStatus',`存入谱库失败：${error.message}`,true);}
  }
  // Opens a PDF or an image. `keep` reopens an archive's stored file together with its saved results.
  async function openFile(file, retry=false, keep=null) {
    if(!file || (!retry && !keep && !await canReplace())) return;
    const image=isImage(file),word=isDocx(file);
    if(!image&&!word&&!isDoc(file)&&!/\.pdf$/i.test(file.name)&&file.type!=='application/pdf'){report('pdfStatus','请选择 PDF、图片（PNG / JPG / WebP）或 Word 文档。',true);return;}
    if(isDoc(file)&&!word){if(keep){report('pdfStatus','老式 .doc 文件无法在应用内打开，可用「原文件」导出后用其他应用查看。',true);return;}await addFileOnly(file);if(byId('pdfParse').checked)report('pdfStatus',`「${file.name}」是老式 .doc，无法解析，已作为文件存入谱库。另存为 .docx 后可识别。`);return;}
    if(file.size>MAX_FILE_BYTES){report('pdfStatus','文件超过 80 MB，请先拆成较小文件再导入。',true);return;}
    if(!keep&&!byId('pdfParse').checked){await addFileOnly(file);return;}
    state.loading=true;state.file=file;syncControls();report('pdfStatus',image?'正在打开图片…':word?'正在读取 Word 文档…':'正在打开 PDF，仅预览选中的页面…');
    let task;
    try {
      let doc=null,bitmap=null,wordDoc=null;
      if(image)bitmap=await SecurityLimits.bitmap(file);
      else if(word)wordDoc=await readDocx(file);
      else{
        const {createPdfTask}=await import('./pdf-source.mjs');
        task=await createPdfTask(file,byId('pdfPassword').value||undefined);
        doc=await SecurityLimits.timed(task.promise,()=>task.destroy());if(doc.numPages>2000){await doc.destroy();throw new Error('PDF 超过 2000 页，请拆分文件。')}
      }
      await closeDocument();state.image?.close?.();state.doc=doc;state.image=bitmap;state.word=wordDoc;state.pageCount=doc?doc.numPages:wordDoc?wordDoc.pages.length:1;state.page=1;state.sourceName=file.name;state.dirty=false;
      if(keep){state.results=keep.results;state.activePage=keep.results[0]?.page||null;state.archiveId=keep.id;state.createdAt=keep.createdAt;state.fileMeta=keep.fileMeta;}
      else{state.results=[];state.activePage=null;state.archiveId=null;state.createdAt=null;state.fileMeta=null;}
      byId('pdfPassword').value='';byId('pdfTitle').value=keep?keep.title:file.name.replace(/\.[^.]+$/,'');byId('pdfPages').value='1';byId('pdfPage').value='1';byId('pdfPage').max=state.pageCount;byId('pdfTotal').textContent=`共 ${state.pageCount} 页`;
      byId('pdfControls').hidden=false;byId('pdfControls').classList.toggle('pdf-image-mode',image);renderResults();report('pdfResultStatus','');
      state.loading=false;await previewPage(1);
      report('pdfStatus',word?`${file.name} · Word：${wordDoc.pages[0].kind==='text'?'第 1 页为文档文字，':''}${wordDoc.pages.filter(p=>p.kind==='image').length} 张图片各为一页。`:image?`${file.name} · 图片。点「识别所选页」按转谱页选定的识别方式识别。`:`${file.name} · ${state.pageCount} 页。输入页码或范围后识别；页码按文件顺序计算。`);
    } catch(error) {
      if(task) await task.destroy().catch(()=>{});
      report('pdfStatus',error.name==='PasswordException'?'PDF 需要密码，或密码不正确。填写密码后点“重新打开”。':`打开失败：${error.message||'文件可能损坏或不受支持'}`,true);
    } finally {state.loading=false;syncControls();}
  }
  function drawImage(canvas,longest) {
    const img=state.image,scale=Math.min(1,longest/Math.max(img.width,img.height));
    canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
    const c=canvas.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,canvas.width,canvas.height);c.drawImage(img,0,0,canvas.width,canvas.height);
  }
  async function renderPage(page, canvas, longest, batch=true) {
    const natural=page.getViewport({scale:1});
    const scale=Math.min(longest/Math.max(natural.width,natural.height),Math.sqrt(3500000/(natural.width*natural.height)),4);
    const viewport=page.getViewport({scale});
    canvas.width=Math.max(1,Math.ceil(viewport.width));canvas.height=Math.max(1,Math.ceil(viewport.height));
    const task=page.render({canvasContext:canvas.getContext('2d'),canvas,viewport,background:'rgb(255,255,255)'});
    if(batch)state.renderTask=task;
    try {await SecurityLimits.timed(task.promise,()=>task.cancel());} finally {if(state.renderTask===task)state.renderTask=null;}
  }
  async function previewPage(number) {
    if((!state.doc&&!state.image&&!state.word)||state.busy||state.rendering)return;
    if(state.word){const wp=state.word.pages[number-1];if(!wp)return;state.page=number;byId('pdfPage').value=number;if(wp.kind==='text'){drawTextPage(byId('pdfCanvas'),wp.text);byId('pdfTextHint').textContent=`第 ${number} 页 · 文档文字（${wp.text.length} 字），识别时直接作为草稿`}else{drawBitmap(byId('pdfCanvas'),wp.bitmap,1200);byId('pdfTextHint').textContent=`第 ${number} 页 · 文档中的图片，识别时按转谱页选定的识别方式处理`}syncControls();return;}
    if(state.image){drawImage(byId('pdfCanvas'),1200);state.page=1;byId('pdfTextHint').textContent='图片 · 识别时按转谱页选定的识别方式处理';return;}
    if(!Number.isInteger(number)||number<1||number>state.pageCount){report('pdfStatus',`请输入 1–${state.pageCount} 的页码。`,true);return;}
    state.rendering=true;syncControls();let page;
    try {
      page=await state.doc.getPage(number);await renderPage(page,byId('pdfCanvas'),1200);
      const text=joinText((await page.getTextContent()).items);
      state.page=number;byId('pdfPage').value=number;byId('pdfTextHint').textContent=`第 ${number} 页 · ${text.trim().length ? `发现文字层（${text.length} 个字符）；仍需检查音符是否完整`:'未发现文字层，将使用图片 OCR'}`;
    }catch(error){report('pdfStatus',`预览失败：${error.message}`,true);}finally{if(page)page.cleanup();state.rendering=false;syncControls();}
  }
  function smallPreview(canvas) {
    const image=document.createElement('canvas'),scale=Math.min(1,900/Math.max(canvas.width,canvas.height));
    image.width=Math.max(1,Math.round(canvas.width*scale));image.height=Math.max(1,Math.round(canvas.height*scale));image.getContext('2d').drawImage(canvas,0,0,image.width,image.height);
    return image.toDataURL('image/jpeg',.72);
  }
  async function runRecognition() {
    if((!state.doc&&!state.image&&!state.word)||state.busy)return;
    if(ocrBusy){report('pdfBatchStatus','图片 OCR 仍在运行，请等待完成后再处理 PDF。',true);return;}
    let pages;
    try{pages=parsePages(byId('pdfPages').value,state.pageCount);}catch(error){report('pdfBatchStatus',error.message,true);return;}
    if(state.results.some(row=>pages.includes(row.page))&&!await AppDialogs.confirm({message:'所选页中有已有结果。重新识别会覆盖这些页的文字与校对状态，继续吗？'}))return;
    if(new Set([...state.results.map(r=>r.page),...pages]).size>300){report('pdfBatchStatus','一份存档最多保存 300 页，请先存档，再重新打开 PDF 建立另一份存档。',true);return;}
    state.busy=true;state.cancelled=false;byId('pdfProgress').hidden=false;byId('pdfProgress').max=pages.length;byId('pdfProgress').value=0;syncControls();
    const mode=byId('pdfMode').value;let completed=0;
    try {
      for(const number of pages){
        if(state.cancelled)break;
        report('pdfBatchStatus',`正在处理第 ${number} 页 · ${completed+1}/${pages.length}`);
        let page,canvas;
        try {
          canvas=document.createElement('canvas');let text='';
          const wp=state.word?.pages[number-1];
          if(state.doc){page=await state.doc.getPage(number);text=joinText((await page.getTextContent()).items);}
          if(wp?.kind==='text')text=wp.text;
          const useText=wp?wp.kind==='text':!!state.doc&&(mode==='text'||(mode==='auto'&&usableText(text)));
          if(state.doc)await renderPage(page,canvas,useText?1200:2300);else if(wp?.kind==='image')drawBitmap(canvas,wp.bitmap,2300);else if(!wp)drawImage(canvas,2300);
          let recognized=text,method=wp?'文档文字':'文字层提取';
          if(!useText){
            method='图片识别';state.ocrPage=number;
            if(!state.worker){
              state.worker=await createScoreRecognizer(step=>{if(!state.cancelled)report('pdfBatchStatus',`第 ${state.ocrPage} 页 · ${step} · 已完成 ${completed}/${pages.length} 页`);});
            }
            if(state.cancelled)break;
            state.ocrPage=number;
            recognized=(await state.worker.recognize(canvas)).data.text.trim();method=state.worker.label;
          }
          if(state.cancelled)break;
          const row={page:number,text:recognized,method,preview:wp?.kind==='text'?'':smallPreview(canvas),reviewed:false,convertedText:''};
          state.results=state.results.filter(item=>item.page!==number).concat(row).sort((a,b)=>a.page-b.page);state.activePage=number;state.dirty=true;completed++;
          byId('pdfProgress').value=completed;renderResults();
          await new Promise(resolve=>setTimeout(resolve,0));
        }finally{if(page)page.cleanup();if(canvas){canvas.width=0;canvas.height=0;}}
      }
      report('pdfBatchStatus',`${state.cancelled?'已停止':'处理完成'}：本次完成 ${completed} 页。结果尚未存档，请逐页校对后保存。${mode==='text'?'若音符未提取出来，请选择“强制图片 OCR”重试。':''}`);
    }catch(error){report('pdfBatchStatus',state.cancelled?`已停止，保留本次已完成的 ${completed} 页。`:`识别中断：${error.message}。已完成的 ${completed} 页仍可保存。`,!state.cancelled);
    }finally{if(state.worker){await state.worker.terminate().catch(()=>{});state.worker=null;}state.busy=false;syncControls();}
  }
  function renderResults() {
    byId('pdfResults').hidden=!state.results.length;
    const select=byId('pdfResultPage');select.replaceChildren();
    for(const row of state.results) select.add(new Option(`第 ${row.page} 页 · ${row.method} · ${row.reviewed?'已校对':'待校对'}`,row.page));
    if(!currentResult())state.activePage=state.results[0]?.page||null;
    select.value=state.activePage;showResult();
  }
  function renderDraftPreview() {const text=byId('pdfDraft').value;const wrap=byId('pdfDraftPreviewWrap');if(!text.trim()){wrap.hidden=true;return}wrap.hidden=false;try{Jianpu.render(byId('pdfDraftPreview'),Jianpu.parse(text).lines);byId('pdfDraftError').hidden=true;}catch(error){byId('pdfDraftPreview').replaceChildren();byId('pdfDraftError').hidden=false;byId('pdfDraftError').textContent=error.message;}}
  function showResult() {
    const row=currentResult();if(!row)return;
    byId('pdfDraft').value=row.text;renderDraftPreview();byId('pdfReviewed').checked=row.reviewed;
    byId('pdfResultImage').hidden=!row.preview;byId('pdfResultImage').src=row.preview||'';
    byId('pdfResultImage').alt=`${state.sourceName} 第 ${row.page} 页存档预览`;
    byId('pdfNoPreview').hidden=!!row.preview;byId('pdfSourceLabel').textContent=`来源：${state.sourceName} · 第 ${row.page} 页`;
    syncControls();
  }
  async function allArchives(){return ScoreLibrary.records();}
  function makeRecord() {
    const now=new Date().toISOString();
    return checkedRecord({id:state.archiveId||newId(),title:byId('pdfTitle').value.trim()||state.sourceName||'未命名简谱',sourceName:state.sourceName,pageCount:state.pageCount,createdAt:state.createdAt||now,updatedAt:now,results:state.results,settings:getSettings(),...(state.fileMeta||{})});
  }
  // Keeps the original file with the archive (stored once per opened file, SHA-256 deduplicated).
  async function storeCurrentFile() {
    if(state.fileMeta||!state.file)return;
    const prepared=await prepareFileForStore(state.file);
    const stored=await ScoreLibrary.storeFile(prepared.blob,prepared.name,prepared.type);
    state.fileMeta={fileId:stored.id,fileName:stored.name,fileType:stored.type,fileSize:stored.size};
  }
  async function saveArchive() {
    if((!state.results.length&&!state.file)||state.busy)return;
    try{await storeCurrentFile();const draft=makeRecord(),fresh=state.archiveId?await ScoreLibrary.getRecord(state.archiveId):null;const record=checkedRecord({...fresh,...draft,note:fresh?.note||''});await ScoreLibrary.putRecord(record);state.archiveId=record.id;state.createdAt=record.createdAt;state.dirty=false;syncControls();report('pdfResultStatus',`已存档「${record.title}」，共 ${record.results.length} 页。`);await refreshArchives();}
    catch(error){report('pdfResultStatus',`保存失败：${error.message}。请先导出文本备份，检查设备剩余空间。`,true);}
  }
  function exportFile(filename,mime,text) {
    return Platform.saveBlob(new Blob([text],{type:mime+';charset=utf-8'}),filename,mime);
  }
  let textExportUI=null;
  function openTextExport(record) {
    if(!textExportUI){
      const dlg=document.createElement('dialog');
      dlg.id='textExportDialog';dlg.className='sheet text-export-sheet';dlg.setAttribute('aria-label','导出与分享');
      const body=document.createElement('div');body.className='sheet-body';
      const head=document.createElement('div');head.className='sheet-head';
      const title=document.createElement('h2');title.textContent='导出 / 分享';
      const close=AppSheets.closeButton();close.onclick=()=>dlg.close();
      head.append(title,close);
      const songCard=document.createElement('div');songCard.className='incoming-file-card export-song-card';
      const makeTile=(cls,svg,label,sub)=>{
        const btn=document.createElement('button');btn.type='button';btn.className='export-tile '+cls;
        const ic=document.createElement('span');ic.className='export-tile-icon';ic.setAttribute('aria-hidden','true');ic.innerHTML=svg;
        const txt=document.createElement('span');txt.className='export-tile-text';
        const strong=document.createElement('strong');strong.textContent=label;
        const small=document.createElement('small');small.textContent=sub;
        txt.append(strong,small);btn.append(ic,txt);
        return {btn,strong,small};
      };
      const grid=document.createElement('div');grid.className='export-action-grid';
      const shareTile=makeTile('is-share','<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.2"/><rect x="14" y="3" width="7" height="7" rx="1.2"/><rect x="3" y="14" width="7" height="7" rx="1.2"/><path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 20h2M20 14v2"/></svg>','二维码 / 分享码','生成分享图或扫码直达');
      const pdfTile=makeTile('is-pdf','<svg viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 13h6M9 17h4"/></svg>','导出 PDF','排版为简谱或五线谱');
      const copyTile=makeTile('is-copy','<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>','复制谱文','一键复制全部纯谱文');
      const saveTile=makeTile('is-save','<svg viewBox="0 0 24 24"><path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>','保存谱文 (.txt)','导出为纯文本文件');
      const origTile=makeTile('is-orig export-tile-wide','<svg viewBox="0 0 24 24"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M9 15h6"/></svg>','导出原文件','');
      grid.append(shareTile.btn,pdfTile.btn,copyTile.btn,saveTile.btn,origTile.btn);
      const status=document.createElement('p');status.className='text-export-status';status.setAttribute('role','status');
      body.append(head,songCard,grid,status);dlg.append(body);document.body.append(dlg);
      dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close()});
      textExportUI={dlg,songCard,shareTile,pdfTile,copyTile,saveTile,origTile,status,copyTimer:0};
    }
    const ui=textExportUI;
    const pure=record.results.length?ArchiveWorkspace.textFor(record.results).trim():'';
    const hasText=!!pure;
    const resetCopy=()=>{clearTimeout(ui.copyTimer);ui.copyTile.strong.textContent='复制谱文';ui.copyTile.small.textContent='一键复制全部纯谱文';ui.copyTile.btn.classList.remove('is-done')};
    const badge=archiveBadge(record);
    const info=document.createElement('div');info.className='storage-info';
    const nameEl=document.createElement('strong');nameEl.textContent=record.title;
    const subParts=[];
    if(hasText)subParts.push(`${record.results.length} 页简谱 · ${pure.length} 字`);
    if(record.fileId)subParts.push(record.fileName||'含原文件');
    const subEl=document.createElement('small');subEl.textContent=subParts.join(' · ')||'曲谱存档';
    info.append(nameEl,subEl);
    ui.songCard.replaceChildren(badge,info);
    ui.shareTile.btn.hidden=!hasText;
    ui.pdfTile.btn.hidden=!hasText;
    ui.copyTile.btn.hidden=!hasText;
    ui.saveTile.btn.hidden=!hasText;
    ui.origTile.btn.hidden=!record.fileId;
    if(record.fileId)ui.origTile.small.textContent=`${record.fileName||'原文件'}${record.fileSize?' · '+sizeText(record.fileSize):''}`;
    ui.status.textContent='';resetCopy();
    ui.pdfTile.btn.onclick=()=>{try{ui.dlg.close();window.openScorePdfExport(record)}catch(error){if(!ui.dlg.open)ui.dlg.showModal();ui.status.textContent='导出失败：'+(error?.message||error)}};
    ui.shareTile.btn.onclick=()=>{ui.dlg.close();ScoreShare.show(record)};
    ui.origTile.btn.onclick=async()=>{
      try{await downloadOriginal(record);ui.status.textContent=`已导出 ${record.fileName||'原文件'}`}
      catch(error){ui.status.textContent='导出失败：'+(error?.message||error)}
    };
    ui.copyTile.btn.onclick=async()=>{
      try{
        const ok=await Platform.copyText(pure);
        if(!ok){ui.status.textContent='当前环境无法直接复制，可点击「保存谱文 (.txt)」导出。';return}
        ui.status.textContent='';
        clearTimeout(ui.copyTimer);
        ui.copyTile.strong.textContent='已复制 ✓';
        ui.copyTile.small.textContent='可直接粘贴到聊天或文档';
        ui.copyTile.btn.classList.add('is-done');
        ui.copyTimer=setTimeout(resetCopy,1800);
      }catch(error){ui.status.textContent='复制失败：'+(error?.message||error)}
    };
    ui.saveTile.btn.onclick=async()=>{
      try{
        await exportFile(record.title+'.txt','text/plain',pure);
        ui.status.textContent=`已保存 ${record.title}.txt`;
      }catch(error){ui.status.textContent='保存失败：'+(error?.message||error)}
    };
    if(!ui.dlg.open)ui.dlg.showModal();
  }
  async function linkFileToRecord(record,file,forceCompress=null){
    if(file.size>MAX_FILE_BYTES)throw new Error('文件超过 80 MB，请先拆成较小文件再关联。');
    if(!/^(application\/pdf|image\/(png|jpeg|webp)|application\/msword|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document)$/.test(file.type)&&!/\.(pdf|png|jpe?g|webp|docx?)$/i.test(file.name))throw new Error('只能关联 PDF、图片或 Word 文件。');
    if(record.fileId&&!await AppDialogs.confirm({message:`用「${file.name}」替换「${record.title}」的原文件「${record.fileName}」？已识别的文字保留，替换前的版本可在「回收站与历史版本」恢复。`}))return false;
    const prepared=await prepareFileForStore(file,forceCompress);
    const stored=await ScoreLibrary.storeFile(prepared.blob,prepared.name,prepared.type);
    const latest=await ScoreLibrary.getRecord(record.id)||record;
    await ScoreLibrary.putRecord(checkedRecord({...latest,fileId:stored.id,fileName:stored.name,fileType:stored.type,fileSize:stored.size,updatedAt:new Date().toISOString()}));
    const note=prepared.compressed?`（已压缩，节省 ${sizeText(prepared.saved)}）`:stored.deduped?'（已自动去重复用）':'';
    report('pdfArchiveStatus',`已为「${record.title}」关联「${stored.name}」${note}，文件已在本机谱库里另存一份。`);
    await refreshArchives();
    return true;
  }
  async function optimizePdfLossless(blob,name){
    const mod=await import('./vendor/concert/pdf.mjs');
    const {PDFDocument,PDFName,PDFRawStream}=mod;
    const originalBytes=new Uint8Array(await blob.arrayBuffer());
    const src=await PDFDocument.load(originalBytes,{ignoreEncryption:true});
    if(src.isEncrypted)throw new Error('加密 PDF 无法直接优化，请先解除密码。');
    const pageCount=src.getPageCount();
    if(!pageCount)return {compressed:false,blob,name,type:'application/pdf',saved:0};
    // Repack only live pages into a fresh PDF: strips incremental revisions, orphaned objects,
    // unused embedded fonts/resources, and thumbnails without changing glyphs or pixels.
    const out=await PDFDocument.create();
    const copied=await out.copyPages(src,src.getPageIndices());
    for(const p of copied)out.addPage(p);
    if(PDFRawStream&&PDFName&&typeof CompressionStream==='function'){
      for(const [ref,obj] of out.context.enumerateIndirectObjects()){
        if(obj instanceof PDFRawStream&&!obj.dict.get(PDFName.of('Filter'))&&obj.contents.length>=256){
          const deflated=new Uint8Array(await new Response(new Blob([obj.contents]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
          if(deflated.length+32<obj.contents.length){
            obj.dict.set(PDFName.of('Filter'),PDFName.of('FlateDecode'));
            obj.dict.set(PDFName.of('Length'),out.context.obj(deflated.length));
            out.context.assign(ref,PDFRawStream.of(obj.dict,deflated));
          }
        }
      }
    }
    const nextBytes=await out.save({useObjectStreams:true,addDefaultPage:false});
    if(nextBytes.length>=originalBytes.length-4096||nextBytes.length>=originalBytes.length*0.97){
      return {compressed:false,blob,name,type:'application/pdf',saved:0};
    }
    const verify=await PDFDocument.load(nextBytes);
    if(verify.getPageCount()!==pageCount)throw new Error('无损优化校验失败，已保留原文件。');
    return {compressed:true,blob:new Blob([nextBytes],{type:'application/pdf'}),name,type:'application/pdf',saved:originalBytes.length-nextBytes.length};
  }
  async function compressPdfLossy(blob,name,onPage){
    const {createPdfTask}=await import('./pdf-source.mjs');
    const task=await createPdfTask(blob);
    try{
      const doc=await SecurityLimits.timed(task.promise,()=>task.destroy());
      const total=doc.numPages;
      if(!total)return {compressed:false,blob,name,type:'application/pdf',saved:0};
      if(total>120)throw new Error(`该 PDF 共 ${total} 页，超过单次深度压缩上限（120 页）。`);
      const pageSizes=[];
      for(let i=1;i<=total;i++){
        const p=await doc.getPage(i);
        const vp=p.getViewport({scale:1});
        pageSizes.push([vp.width,vp.height]);
        p.cleanup();
      }
      const nextBlob=await ImagePdf.writePdf(pageSizes,async(_sz,idx)=>{
        onPage?.(idx+1,total);
        const p=await doc.getPage(idx+1);
        const canvas=document.createElement('canvas');
        try{
          await renderPage(p,canvas,2000,false);
          return await ImagePdf.jpeg(canvas,0.82);
        }finally{
          p.cleanup();canvas.width=canvas.height=0;
        }
      });
      if(nextBlob.size>=blob.size*0.92||blob.size-nextBlob.size<8192){
        return {compressed:false,blob,name,type:'application/pdf',saved:0};
      }
      return {compressed:true,blob:nextBlob,name,type:'application/pdf',saved:blob.size-nextBlob.size};
    }finally{await task.destroy().catch(()=>{})}
  }
  const isPdfMeta=item=>/pdf/i.test(item?.fileType||'')||/\.pdf$/i.test(item?.fileName||'');
  let storageUI=null;
  async function openStorageManager(){
    if(!storageUI){
      const dlg=document.createElement('dialog');
      dlg.id='storageDialog';dlg.className='sheet storage-sheet';dlg.setAttribute('aria-label','存储空间与压缩');
      const body=document.createElement('div');body.className='sheet-body';
      const head=document.createElement('div');head.className='sheet-head';
      const title=document.createElement('h2');title.textContent='存储空间与压缩';
      const close=AppSheets.closeButton();close.onclick=()=>dlg.close();
      head.append(title,close);
      const cards=document.createElement('div');cards.className='storage-cards';
      const prefRow=document.createElement('label');prefRow.className='storage-pref';
      const prefSw=document.createElement('md-switch');prefSw.id='storageAutoCompress';prefSw.setAttribute('aria-label','导入或关联图片时自动高清压缩');
      prefRow.append(Object.assign(document.createElement('span'),{textContent:'导入 / 关联图片时自动高清压缩（默认关闭，保留原图）'}),prefSw);
      const batch=document.createElement('div');batch.className='storage-batch';
      const threshold=document.createElement('app-option-select');threshold.id='storageThreshold';threshold.setAttribute('aria-label','批量压缩体积阈值');
      for(const [val,label] of [['524288','超过 500 KB'],['1048576','超过 1 MB'],['2097152','超过 2 MB'],['5242880','超过 5 MB']])threshold.add(new Option(label,val));
      threshold.value='1048576';
      const batchBtn=document.createElement('md-filled-tonal-button');batchBtn.id='storageBatchCompress';batchBtn.type='button';batchBtn.textContent='批量压缩图片';
      const pdfLosslessBtn=document.createElement('md-outlined-button');pdfLosslessBtn.id='storagePdfLossless';pdfLosslessBtn.type='button';pdfLosslessBtn.textContent='无损优化 PDF';
      const pdfLossyBtn=document.createElement('md-outlined-button');pdfLossyBtn.id='storagePdfLossy';pdfLossyBtn.type='button';pdfLossyBtn.textContent='深度压缩 PDF（有损）';
      const releaseAllBtn=document.createElement('md-outlined-button');releaseAllBtn.id='storageReleaseAll';releaseAllBtn.type='button';releaseAllBtn.textContent='释放已同步本机原文件';releaseAllBtn.hidden=true;
      const clearRecBtn=document.createElement('md-text-button');clearRecBtn.id='storageClearRecovery';clearRecBtn.type='button';clearRecBtn.textContent='清空回收站释放';clearRecBtn.hidden=true;
      batch.append(threshold,batchBtn,pdfLosslessBtn,pdfLossyBtn,releaseAllBtn,clearRecBtn);
      const status=document.createElement('p');status.className='storage-status';status.setAttribute('role','status');
      const list=document.createElement('div');list.className='storage-list';list.setAttribute('role','list');list.setAttribute('aria-label','已关联原文件');
      body.append(head,cards,prefRow,batch,status,list);dlg.append(body);document.body.append(dlg);
      dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close()});
      storageUI={dlg,cards,prefSw,threshold,batchBtn,pdfLosslessBtn,pdfLossyBtn,releaseAllBtn,clearRecBtn,status,list,selected:new Set(),stats:null,busy:false};
    }
    const ui=storageUI;
    ui.prefSw.selected=shouldCompressImages();
    ui.prefSw.onchange=()=>setCompressImages(ui.prefSw.selected);
    const selectedByKind=()=>{
      const items=ui.stats?.items||[];
      const sel=items.filter(x=>ui.selected.has(x.recordId)&&x.localCached);
      return {
        images:sel.filter(x=>x.isImage).map(x=>x.recordId),
        pdfs:sel.filter(x=>isPdfMeta(x)).map(x=>x.recordId)
      };
    };
    const syncSelectedBtn=()=>{
      const {images,pdfs}=selectedByKind();
      ui.batchBtn.disabled=ui.busy;
      ui.pdfLosslessBtn.disabled=ui.busy;
      ui.pdfLossyBtn.disabled=ui.busy;
      ui.batchBtn.textContent=images.length?`压缩所选图片 (${images.length})`:'批量压缩图片';
      ui.pdfLosslessBtn.textContent=pdfs.length?`无损优化 PDF (${pdfs.length})`:'无损优化 PDF';
      ui.pdfLossyBtn.textContent=pdfs.length?`深度压缩 PDF (${pdfs.length})`:'深度压缩 PDF（有损）';
    };
    async function compressRecords(recordIds,mode='image'){
      if(ui.busy||!recordIds.length)return;
      ui.busy=true;syncSelectedBtn();
      let count=0,skipped=0,saved=0;
      const reason=mode==='pdf-lossless'?'无损优化 PDF 前版本':mode==='pdf-lossy'?'深度压缩 PDF 前版本':'压缩原图前版本';
      try{
        for(const id of recordIds){
          const rec=await ScoreLibrary.getRecord(id);
          if(!rec||rec.deleted||!rec.fileId)continue;
          const file=await ScoreLibrary.getFile(rec.fileId);
          if(!file?.blob)continue;
          const isImg=/^image\//i.test(file.type||rec.fileType)||/\.(png|jpe?g|webp)$/i.test(file.name||rec.fileName);
          const isPdf=/pdf/i.test(file.type||rec.fileType)||/\.pdf$/i.test(file.name||rec.fileName);
          if(mode==='image'&&!isImg){skipped++;continue}
          if(mode!=='image'&&!isPdf){skipped++;continue}
          ui.status.textContent=mode==='pdf-lossless'?`正在无损优化「${rec.title}」…`:`正在压缩「${rec.title}」…`;
          const fname=file.name||rec.fileName||(mode==='image'?'score.jpg':'score.pdf');
          const res=mode==='pdf-lossless'
            ?await optimizePdfLossless(file.blob,fname)
            :mode==='pdf-lossy'
              ?await compressPdfLossy(file.blob,fname,(p,n)=>{ui.status.textContent=`正在深度压缩「${rec.title}」（第 ${p}/${n} 页）…`})
              :await compressImageBlob(file.blob,fname);
          if(!res.compressed){skipped++;continue}
          const stored=await ScoreLibrary.storeFile(res.blob,res.name,res.type);
          await ScoreLibrary.putRecord(checkedRecord({...rec,fileId:stored.id,fileName:stored.name,fileType:stored.type,fileSize:stored.size,updatedAt:new Date().toISOString()}),reason);
          count++;saved+=res.saved;
        }
        ui.selected.clear();
        await refreshArchives();
        await renderStats();
        const noun=mode==='image'?'张图片':'份 PDF';
        const actionWord=mode==='pdf-lossless'?'无损优化':'压缩';
        ui.status.textContent=count?`已${actionWord} ${count} ${noun}，节省 ${sizeText(saved)}（旧原文件可在回收站恢复，清空回收站后彻底释放空间）。${skipped?`另有 ${skipped} 项已足够精简未改动。`:''}`:(mode==='pdf-lossless'?'所选 PDF 结构已很精简，无损优化未发现明显冗余（扫描版 PDF 可尝试「深度压缩 PDF（有损）」）。':'没有可进一步压缩的文件。');
      }catch(error){ui.status.textContent='处理失败：'+(error?.message||error)}
      finally{ui.busy=false;syncSelectedBtn()}
    }
    async function renderStats(){
      const st=await ScoreLibrary.storageStats();
      ui.stats=st;
      const metrics=[
        ['总占用',sizeText(st.totalBytes)],
        ['原文件',`${sizeText(st.filesBytes)} · ${st.fileCount} 份`],
        ['纯谱文',sizeText(st.textBytes)],
        ['回收站可释放',st.reclaimableFileBytes?sizeText(st.reclaimableFileBytes):'0 KB']
      ];
      if(st.concertBytes>0)metrics.push(['演出计划',sizeText(st.concertBytes)]);
      ui.cards.replaceChildren(...metrics.map(([k,v])=>{
        const c=document.createElement('div');c.className='storage-card';
        c.innerHTML=`<span>${k}</span><strong>${v}</strong>`;return c;
      }));
      const releasable=st.items.filter(x=>x.localCached&&x.remoteSynced);
      ui.releaseAllBtn.hidden=!releasable.length;
      ui.releaseAllBtn.textContent=`释放已同步原文件 (${releasable.length})`;
      ui.clearRecBtn.hidden=!(st.reclaimableFileBytes>0||st.recoveryCount>0);
      ui.selected=new Set([...ui.selected].filter(id=>st.items.some(x=>x.recordId===id&&(x.isImage||isPdfMeta(x))&&x.localCached)));
      if(!st.items.length){
        const empty=document.createElement('p');empty.className='subtle storage-empty';empty.textContent='当前没有关联原文件（纯简谱文字本身占用极小）。';
        ui.list.replaceChildren(empty);syncSelectedBtn();return;
      }
      ui.list.replaceChildren(...st.items.map(item=>{
        const row=document.createElement('div');row.className='storage-item';row.setAttribute('role','listitem');
        const checkWrap=document.createElement('span');checkWrap.className='storage-check';
        const isPdf=isPdfMeta(item);
        if((item.isImage||isPdf)&&item.localCached){
          const cb=document.createElement('md-checkbox');cb.checked=ui.selected.has(item.recordId);
          cb.setAttribute('aria-label','选择压缩 '+item.title);
          cb.onchange=()=>{if(cb.checked)ui.selected.add(item.recordId);else ui.selected.delete(item.recordId);syncSelectedBtn()};
          checkWrap.append(cb);
        }
        const badge=document.createElement('span');badge.className='archive-icon type-'+(item.isImage?'image':isPdf?'pdf':'word');
        badge.textContent=item.isImage?'图':isPdf?'PDF':'W';
        const info=document.createElement('div');info.className='storage-info';
        const name=document.createElement('strong');name.textContent=item.title;
        const meta=document.createElement('small');
        const tags=[sizeText(item.size)];
        if(!item.localCached)tags.push('仅云端');
        else if(item.remoteSynced)tags.push('已同步 WebDAV');
        if(item.sharedCount>1)tags.push(`共用 ${item.sharedCount} 份`);
        meta.textContent=`${item.fileName||'原文件'} · ${tags.join(' · ')}`;
        info.append(name,meta);
        const acts=document.createElement('div');acts.className='storage-item-actions';
        if(item.localCached&&item.remoteSynced){
          const rel=document.createElement('md-text-button');rel.type='button';rel.textContent='释放本机';
          rel.onclick=async()=>{
            try{const freed=await ScoreLibrary.releaseCachedFile(item.fileId);ui.status.textContent=`已释放「${item.title}」本机原文件缓存（${sizeText(freed)}），查看原谱时将按需从 WebDAV 拉回。`;await renderStats()}
            catch(e){ui.status.textContent=e.message}
          };
          acts.append(rel);
        }
        const unlink=document.createElement('md-text-button');unlink.type='button';unlink.textContent='移除原文件';
        unlink.onclick=async()=>{
          if(!await AppDialogs.confirm({title:'移除原文件',message:`仅移除「${item.title}」关联的原文件？简谱文字完全保留，旧原文件可先在回收站恢复。`,accept:'移除'}))return;
          await ScoreLibrary.removeRecordFile(item.recordId);await refreshArchives();await renderStats();
          ui.status.textContent=`已移除「${item.title}」的原文件关联（简谱保留）。`;
        };
        acts.append(unlink);
        row.append(checkWrap,badge,info,acts);return row;
      }));
      syncSelectedBtn();
    }
    ui.batchBtn.onclick=async()=>{
      const {images}=selectedByKind();
      const minBytes=Number(ui.threshold.value)||1048576;
      const targets=images.length?images:(ui.stats?.items||[]).filter(x=>x.isImage&&x.localCached&&x.size>=minBytes).map(x=>x.recordId);
      if(!targets.length){ui.status.textContent=`没有超过 ${sizeText(minBytes)} 的本机图片。`;return}
      const desc=images.length?`将高清压缩已选的 ${targets.length} 张图片（长边 ≤ 2400px）？`:`将高清压缩 ${targets.length} 张超过 ${sizeText(minBytes)} 的图片（长边 ≤ 2400px）？`;
      if(!await AppDialogs.confirm({title:'压缩图片（有损）',message:desc+'此操作会按高清 JPEG 重新编码，旧原图会自动备份到回收站。',accept:'开始压缩'}))return;
      await compressRecords(targets,'image');
    };
    ui.pdfLosslessBtn.onclick=async()=>{
      const {pdfs}=selectedByKind();
      const minBytes=Number(ui.threshold.value)||1048576;
      const targets=pdfs.length?pdfs:(ui.stats?.items||[]).filter(x=>isPdfMeta(x)&&x.localCached&&x.size>=minBytes).map(x=>x.recordId);
      if(!targets.length){ui.status.textContent=`没有${pdfs.length?'已选':`超过 ${sizeText(minBytes)} `}的本机 PDF。`;return}
      await compressRecords(targets,'pdf-lossless');
    };
    ui.pdfLossyBtn.onclick=async()=>{
      const {pdfs}=selectedByKind();
      const minBytes=Number(ui.threshold.value)||1048576;
      const targets=pdfs.length?pdfs:(ui.stats?.items||[]).filter(x=>isPdfMeta(x)&&x.localCached&&x.size>=minBytes).map(x=>x.recordId);
      if(!targets.length){ui.status.textContent=`没有${pdfs.length?'已选':`超过 ${sizeText(minBytes)} `}的本机 PDF。`;return}
      if(!await AppDialogs.confirm({
        title:'有损深度压缩 PDF？',
        message:`即将对 ${targets.length} 份 PDF 进行有损深度压缩：每页会按约 200 DPI 重新渲染为高清图片再打包。扫描版/拍照乐谱通常可缩小 60%–90%，但原本可选中的文字层与矢量线条将转为位图（不可逆）。旧原文件会先备份到回收站。确定继续吗？`,
        accept:'已知晓，开始压缩'
      }))return;
      await compressRecords(targets,'pdf-lossy');
    };
    ui.releaseAllBtn.onclick=async()=>{
      const targets=(ui.stats?.items||[]).filter(x=>x.localCached&&x.remoteSynced);
      if(!targets.length)return;
      if(!await AppDialogs.confirm({title:'释放本机原文件缓存',message:`释放 ${targets.length} 份已同步到 WebDAV 的本机原文件？简谱文字仍保留在本机，查看原谱时再按需从网盘拉回。`,accept:'释放'}))return;
      let freed=0,seen=new Set();
      for(const item of targets){if(seen.has(item.fileId))continue;seen.add(item.fileId);freed+=await ScoreLibrary.releaseCachedFile(item.fileId)}
      ui.status.textContent=`已释放 ${seen.size} 份云端原文件的本机缓存，节省 ${sizeText(freed)}。`;
      await renderStats();
    };
    ui.clearRecBtn.onclick=async()=>{
      if(!await AppDialogs.confirm({title:'清空回收站与历史版本',message:'彻底清除回收站记录及未被引用的旧原文件？此操作不可撤销。',accept:'清空'}))return;
      await ScoreLibrary.clearRecovery();await refreshRecovery();await renderStats();
      ui.status.textContent='已清空回收站并释放未引用的旧原文件空间。';
    };
    ui.status.textContent='';
    await renderStats();
    if(!ui.dlg.open)ui.dlg.showModal();
  }
  let incomingUI=null;
  async function openIncomingFile(file){
    if(!file)return;
    if(file.size>MAX_FILE_BYTES){AppDialogs.notice('文件超过 80 MB，请先拆成较小文件再导入。','无法导入');return}
    const image=isImage(file),pdf=/\.pdf$/i.test(file.name)||file.type==='application/pdf';
    if(!image&&!pdf){AppDialogs.notice('目前仅支持从外部打开 PDF 或图片（PNG / JPG / WebP）。','不支持的文件');return}
    if(!incomingUI){
      const dlg=document.createElement('dialog');
      dlg.id='incomingFileDialog';dlg.className='sheet incoming-file-sheet';dlg.setAttribute('aria-label','导入外部乐谱');
      const body=document.createElement('div');body.className='sheet-body';
      const head=document.createElement('div');head.className='sheet-head';
      const title=document.createElement('h2');title.textContent='收到外部乐谱';
      const close=AppSheets.closeButton();close.onclick=()=>dlg.close();
      head.append(title,close);
      const summary=document.createElement('div');summary.className='incoming-file-card';
      const compRow=document.createElement('label');compRow.className='storage-pref';
      const compSw=document.createElement('md-switch');compSw.setAttribute('aria-label','压缩图片再保存');
      compRow.append(Object.assign(document.createElement('span'),{textContent:'高清压缩图片再保存（默认保留原图）'}),compSw);
      const createActions=document.createElement('div');createActions.className='incoming-primary-actions';
      const createNewBtn=document.createElement('md-filled-button');createNewBtn.id='incomingCreateNew';createNewBtn.type='button';createNewBtn.textContent='创建新谱并识谱';
      const saveOnlyBtn=document.createElement('md-filled-tonal-button');saveOnlyBtn.id='incomingSaveOnly';saveOnlyBtn.type='button';saveOnlyBtn.textContent='仅存为新存档';
      createActions.append(createNewBtn,saveOnlyBtn);
      const linkHead=document.createElement('h3');linkHead.className='incoming-link-head';linkHead.textContent='或关联到已有曲谱';
      const search=document.createElement('md-filled-text-field');search.id='incomingSearch';search.type='search';search.placeholder='搜索已有曲名…';search.setAttribute('aria-label','搜索已有曲谱');
      const list=document.createElement('div');list.id='incomingArchiveList';list.className='incoming-archive-list';list.setAttribute('role','list');
      body.append(head,summary,compRow,createActions,linkHead,search,list);dlg.append(body);document.body.append(dlg);
      dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close()});
      incomingUI={dlg,summary,compRow,compSw,createNewBtn,saveOnlyBtn,search,list};
    }
    const ui=incomingUI;
    ui.summary.innerHTML=`<span class="archive-icon type-${image?'image':'pdf'}" aria-hidden="true">${image?'图':'PDF'}</span><div class="storage-info"><strong></strong><small></small></div>`;
    ui.summary.querySelector('strong').textContent=file.name||'外部乐谱';
    ui.summary.querySelector('small').textContent=`${image?'图片':'PDF'} · ${sizeText(file.size)}`;
    ui.compRow.hidden=!image;
    ui.compSw.selected=shouldCompressImages();
    const forceCompress=()=>image?ui.compSw.selected:false;
    ui.createNewBtn.onclick=async()=>{
      const comp=forceCompress();ui.dlg.close();
      setLibraryView(false);showTab('pdf');
      byId('pdfParse').checked=true;
      const prepared=comp?await prepareFileForStore(file,true):{blob:file,name:file.name,type:file.type};
      const readyFile=prepared.blob===file?file:new File([prepared.blob],prepared.name,{type:prepared.type});
      await openFile(readyFile);
    };
    ui.saveOnlyBtn.onclick=async()=>{
      const comp=forceCompress();ui.dlg.close();
      setLibraryView(true);showTab('pdf');
      await addFileOnly(file,comp);
    };
    const records=await allArchives();
    const drawList=()=>{
      const q=ui.search.value.trim().toLowerCase();
      const matched=records.filter(r=>!q||r.title.toLowerCase().includes(q)||(r.note||'').toLowerCase().includes(q));
      if(!matched.length){
        ui.list.replaceChildren(Object.assign(document.createElement('p'),{className:'subtle storage-empty',textContent:records.length?'没有匹配的曲谱':'谱库还是空的，可以先点上方「创建新谱」。'}));
        return;
      }
      ui.list.replaceChildren(...matched.slice(0,50).map(rec=>{
        const item=document.createElement('md-list-item');item.type='button';
        const hl=document.createElement('span');hl.slot='headline';hl.textContent=rec.title;
        const sup=document.createElement('span');sup.slot='supporting-text';
        sup.textContent=rec.fileId?`已有原文件：${rec.fileName||'已关联'}（点此替换）`:'尚未关联原文件';
        item.append(hl,sup);
        item.onclick=async()=>{
          const comp=forceCompress();ui.dlg.close();
          try{if(await linkFileToRecord(rec,file,comp)){setLibraryView(true);showTab('pdf')}}
          catch(err){report('pdfArchiveStatus',err.message,true)}
        };
        return item;
      }));
    };
    ui.search.value='';ui.search.oninput=drawList;drawList();
    if(!ui.dlg.open)ui.dlg.showModal();
  }
  window.handleIncomingScoreFile=openIncomingFile;
  async function openArchive(record) {
    if(!await canReplace())return;
    const clean=checkedRecord(record),fileMeta=clean.fileId?{fileId:clean.fileId,fileName:clean.fileName,fileType:clean.fileType,fileSize:clean.fileSize}:null;
    const stored=fileMeta?await ScoreLibrary.fetchFile(clean):null;
    setLibraryView(false);showTab('pdf');putSettings(clean.settings);
    if(stored){
      await openFile(new File([stored.blob],stored.name||clean.fileName||'score',{type:stored.type||clean.fileType}),true,{...clean,fileMeta});
      report('pdfStatus',clean.results.length?`已打开存档和原文件：可继续识别其他页，或校对已有 ${clean.results.length} 页。`:'已打开原文件（尚未识别）。选择页码后点「识别所选页」。');
    }else{
      if(!clean.results.length){report('pdfStatus','这份存档没有原文件，也没有识别结果。',true);return;}
      await closeDocument();state.image=null;state.word=null;state.file=null;state.results=clean.results;state.activePage=clean.results[0].page;state.archiveId=clean.id;state.createdAt=clean.createdAt;state.sourceName=clean.sourceName;state.pageCount=clean.pageCount;state.fileMeta=null;state.dirty=false;
      byId('pdfFile').value='';byId('pdfTitle').value=clean.title;byId('pdfControls').hidden=true;renderResults();
      report('pdfStatus','已打开存档（没有保存原文件，只能查看和校对已有结果）。');
    }
    report('pdfResultStatus','');(clean.results.length?byId('pdfResults'):byId('pdfControls')).scrollIntoView({behavior:'smooth',block:'start'});
  }
  const sizeText=n=>n>=1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB';
  async function downloadOriginal(record) {
    const f=await ScoreLibrary.fetchFile(record);if(!f)throw new Error('原文件不在本机（可能尚未从 WebDAV 同步下来）。');
    await ScoreLibrary.saveBlob(f.blob,f.name||record.fileName||'score',f.type);
  }
  // Workbench association is independent of the PDF reader's currently open archive.
  let scoreSource=null,scoreSaving=false,scoreArchiveReady;
  let original=null;
  function recordOriginal(record,rows){
    const previews=rows.filter(r=>typeof r.preview==='string'&&r.preview.length<=700000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(r.preview)).map(r=>({page:r.page,url:r.preview}));
    const supported=/\.(pdf|png|jpe?g|webp)$/i.test(record.fileName||'')||['application/pdf','image/png','image/jpeg','image/webp'].includes(record.fileType);
    return {fileId:supported?record.fileId:null,fileName:record.fileName||'',fileType:record.fileType||'',page:rows[0]?.page||1,previews};
  }
  window.scoreOriginal=()=>{
    if(original)return original.file||original.fileId||original.previews?.length?original:null;
    return selectedImage?{file:selectedImage,page:1}:null;
  };
  window.showScoreOriginal=(host,source)=>{
    const controller=new AbortController(),signal=controller.signal;
    let task,url;
    const image=src=>Object.assign(document.createElement('img'),{src,alt:'原谱'});
    async function showPages(numbers,draw){
      const select=document.createElement('app-option-select');select.setAttribute('aria-label','原谱页码');
      for(const n of numbers)select.add(new Option('第 '+n+' 页',n));
      select.value=numbers.includes(source.page)?source.page:numbers[0];
      const content=document.createElement('div');host.replaceChildren();
      if(numbers.length>1)host.append(select);host.append(content);
      const show=async()=>{
        select.disabled=true;content.textContent='正在读取原谱…';
        try{const page=await draw(Number(select.value));if(!signal.aborted)content.replaceChildren(page)}
        catch(e){if(!signal.aborted)content.textContent='原谱页面读取失败：'+e.message}
        finally{select.disabled=false}
      };
      select.onchange=()=>{source.page=Number(select.value);return show()};await show();
    }
    async function linkOriginalFromScore(btn,statusEl){
      const input=document.createElement('input');
      input.type='file';input.accept='application/pdf,image/jpeg,image/png,image/webp';
      const file=await new Promise(resolve=>{
        input.onchange=()=>resolve(input.files?.[0]||null);
        input.oncancel=()=>resolve(null);
        input.click();
      });
      if(!file||signal.aborted)return;
      btn.disabled=true;statusEl.textContent='正在关联原谱…';
      try{
        if(file.size>MAX_FILE_BYTES)throw new Error('文件超过 80 MB，请先拆成较小文件再关联。');
        if(!/^(application\/pdf|image\/(png|jpeg|webp))$/.test(file.type)&&!/\.(pdf|png|jpe?g|webp)$/i.test(file.name))throw new Error('请选择 PDF、JPG、PNG 或 WebP 文件。');
        const canArchive=document.documentElement.dataset.browserToolbox!=='true';
        if(canArchive&&!scoreSource){
          if(byId('scoreInput')?.value.trim())await saveScoreArchive(false);
        }
        if(canArchive&&scoreSource?.id){
          const rec=await ScoreLibrary.getRecord(scoreSource.id);
          if(rec&&!rec.deleted){
            const linked=await linkFileToRecord(rec,file);
            if(!linked){statusEl.textContent='';return}
            const fresh=await ScoreLibrary.getRecord(scoreSource.id);
            if(fresh){
              const pages=scoreSource.rows.map(r=>r.page);
              bindScore(fresh,pages);
              original=recordOriginal(fresh,scoreSource.rows);
              persistScoreDraft();
            }
          }
        }else{
          original={file,page:1};
        }
        if(signal.aborted)return;
        if(host.classList.contains('src-image'))window.setScorePane?.('img');
        else{source=window.scoreOriginal();if(source)await load()}
      }catch(e){if(!signal.aborted)statusEl.textContent='关联失败：'+(e?.message||e)}
      finally{if(!signal.aborted)btn.disabled=false}
    }
    async function load(){
      if(!source){
        const box=document.createElement('div');box.className='src-original-empty';
        const iconWrap=document.createElement('span');iconWrap.className='src-original-icon';iconWrap.setAttribute('aria-hidden','true');
        iconWrap.innerHTML='<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M12 18v-6M9 15h6"/></svg>';
        const title=document.createElement('strong');title.textContent='这份曲谱还没有关联原谱';
        const hint=document.createElement('p');
        hint.textContent=scoreSource?'选择 PDF 或图片关联到当前存档，之后可随时对照原谱。':'选择 PDF 或图片立即对照查看，存档时也会一并保留。';
        const linkBtn=document.createElement('md-filled-tonal-button');linkBtn.type='button';linkBtn.textContent='关联 PDF / 图片';
        const statusEl=document.createElement('small');statusEl.className='subtle';statusEl.setAttribute('role','status');
        linkBtn.onclick=()=>linkOriginalFromScore(linkBtn,statusEl);
        box.append(iconWrap,title,hint,linkBtn,statusEl);
        host.replaceChildren(box);
        return;
      }
      host.textContent='正在读取原谱…';
      try{
        const stored=source.fileId?await ScoreLibrary.fetchFile(source):null;
        if(signal.aborted)return;
        const file=source.file||(stored&&new File([stored.blob],stored.name,{type:stored.type}));
        if(file&&isImage(file)){url=URL.createObjectURL(file);host.replaceChildren(image(url));return}
        if(file){
          const {createPdfTask}=await import('./pdf-source.mjs');
          if(signal.aborted)return;
          task=await createPdfTask(file);
          if(signal.aborted){await task.destroy();return}
          const doc=await SecurityLimits.timed(task.promise,()=>task.destroy());
          if(signal.aborted)return;
          if(doc.numPages>2000)throw new Error('PDF 超过 2000 页');
          await showPages(Array.from({length:doc.numPages},(_,i)=>i+1),async n=>{
            const page=await doc.getPage(n),canvas=document.createElement('canvas');
            canvas.setAttribute('aria-label','原谱第 '+n+' 页');
            try{await renderPage(page,canvas,2000,false);return canvas}finally{page.cleanup()}
          });
          return;
        }
        if(!source.previews?.length)throw new Error('原文件不在本机');
      }catch(e){if(signal.aborted)return;if(!source.previews?.length){host.textContent='无法打开原谱：'+e.message;return}}
      const previews=source.previews;
      await showPages(previews.map(r=>r.page),n=>image(previews.find(r=>r.page===n).url));
    }
    load().catch(e=>{if(!signal.aborted)host.textContent='无法打开原谱：'+e.message});
    return ()=>{controller.abort();task?.destroy().catch(()=>{});if(url)URL.revokeObjectURL(url)};
  };
  const compactSave=window.matchMedia?.('(max-width:419px)');
  function syncSaveLabel(){
    const button=byId('archiveScore');
    button.title=scoreSource?'保存到原存档':'存入谱库';
    button.textContent=compactSave?.matches?'保存':button.title;
  }
  compactSave?.addEventListener('change',()=>{if(!scoreSaving)syncSaveLabel()});
  function syncScoreSource(){
    syncSaveLabel();
    byId('archiveScoreAs').hidden=byId('archiveDetach').hidden=!scoreSource;
    byId('scoreArchiveSource').textContent=scoreSource?'当前关联：'+scoreSource.title+' · '+(scoreSource.rows.length===1?'第 '+scoreSource.rows[0].page+' 页':scoreSource.rows.length+' 页')+'；保存将更新这份存档。':'尚未关联存档，首次保存会新建。';
    byId('archiveScore').disabled=byId('archiveScoreAs').disabled=byId('archiveSaveOptions').disabled=scoreSaving;
  }
  function bindScore(record,pages){
    scoreSource=ArchiveWorkspace.bind(record,pages);
    scoreDraftArchive={id:record.id,updatedAt:record.updatedAt,pages:scoreSource.rows.map(row=>row.page)};
    window.ErhuDeveloper?.begin(record,pages);syncScoreSource();
  }
  async function restoreScoreArchive(){
    const saved=scoreDraftArchive;
    if(typeof saved?.id!=='string'||!Array.isArray(saved.pages)||!saved.pages.length)return;
    let record;
    try{record=await ScoreLibrary.getRecord(saved.id)}catch{return}
    if(scoreDraftArchive!==saved)return;
    if(!record||record.deleted||record.updatedAt!==saved.updatedAt||
      !saved.pages.every(page=>record.results.some(row=>row.page===page))){
      scoreDraftArchive=null;persistScoreDraft();return;
    }
    bindScore(record,saved.pages);
    original=recordOriginal(record,scoreSource.rows);
    if(byId('scorePanel').dataset.pane==='img')window.setScorePane?.('img');
  }
  window.detachScoreArchive=()=>{original=null;scoreSource=null;scoreDraftArchive=null;window.ErhuDeveloper?.begin(null);window.ErhuDeveloper?.endReview();syncScoreSource()};
  byId('archiveDetach').onclick=()=>{window.detachScoreArchive();persistScoreDraft();byId('copyStatus').textContent='已取消关联，当前文字保留；下次保存会新建存档。'};
  async function loadToScore(record,{fullscreen=false}={}){
    const fresh=await ScoreLibrary.getRecord(record.id);if(!fresh||fresh.deleted)throw new Error('这份存档已被删除。');
    const source=ArchiveWorkspace.bind(fresh),text=source.text;
    const input=byId('scoreInput');
    if(fullscreen){
      // Preview in full-screen viewer without overwriting or persisting over the user's Transcribe draft.
      const snap={text:input.value,settings:getSettings(),scoreSource,scoreDraftArchive,original};
      const restore=()=>{
        window._scorePreviewLock=false;
        input.value=snap.text;
        putSettings(snap.settings);
        scoreSource=snap.scoreSource;
        scoreDraftArchive=snap.scoreDraftArchive;
        original=snap.original;
        syncScoreSource();
      };
      window._scorePreviewLock=true;
      original=recordOriginal(fresh,source.rows);window.ErhuDeveloper?.endReview();
      scoreSource=ArchiveWorkspace.bind(fresh);
      input.value=text;putSettings(fresh.settings);
      if(typeof lastConverted!=='undefined'&&lastConverted!==null&&!lastConverted.hasMusic){restore();throw new Error('这份存档尚未读到可播放或可排版的音符。')}
      await window.openScoreViewer({onClose:restore});
      return;
    }
    if(input.value.trim()&&input.value.trim()!==text.trim()&&!await AppDialogs.confirm({title:'加载到转谱',message:'将「'+fresh.title+'」加载到转谱？当前文字会被替换；尚未保存的修改请先存档。',accept:'加载'}))return;
    original=recordOriginal(fresh,source.rows);window.ErhuDeveloper?.endReview();bindScore(fresh);input.value=text;putSettings(fresh.settings);setLibraryView(false);showTab('score');window.setScorePane?.('score');window.setScoreView?.('source');window.scrollTo({top:0,behavior:'smooth'});
  }
  async function saveScoreArchive(asNew=false,draft){
    if(scoreArchiveReady)await scoreArchiveReady;
    if(scoreSaving)return;
    const text=draft?.text??byId('scoreInput').value;if(!text.trim()){byId('copyStatus').textContent='请先输入简谱。';return}
    const source=scoreSource;
    scoreSaving=true;syncScoreSource();
    try{
      const settings={...getSettings(),...draft?.settings},converted=draft?.converted??(lastConverted?exportText():'');let title=null;
      if(asNew||!source){let named='';try{named=Jianpu.parse(text).meta.title?.value||''}catch{}
        title=await AppDialogs.askName(asNew&&source?source.title+' · 副本':named||'简谱 '+new Date().toLocaleString());
        if(title===null){byId('copyStatus').textContent='已取消存档。';return}
      }
      byId('archiveScore').ariaBusy='true';
      byId('archiveScore').textContent='保存中…';
      byId('copyStatus').textContent='正在保存到谱库…';
      const now=new Date().toISOString();let record;
      if(source&&!asNew){
        const fresh=await ScoreLibrary.getRecord(source.id);
        if(state.archiveId===source.id&&state.dirty&&source.rows.some(old=>{const local=state.results.find(r=>r.page===old.page);return local&&local.text!==old.text&&local.text!==text}))throw new Error('逐页校对里也有未保存的修改，请先保存那些修改再重新加载，或将当前内容另存为新存档。');
        record=checkedRecord(ArchiveWorkspace.merge(fresh,source,text,settings,converted,now));
      }else record=checkedRecord({id:newId(),title:title.trim()||'未命名简谱',sourceName:'简谱转换器',pageCount:1,createdAt:now,updatedAt:now,settings,results:[{page:1,text,preview:'',method:'手动 / 图片校对稿',reviewed:false,convertedText:converted}]});
      record=checkedRecord(window.ErhuDeveloper?.attach(record,text)||record);
      await ScoreLibrary.putRecord(record);
      // Update only the affected PDF pages; leave other unsaved page drafts in place.
      if(source&&!asNew&&state.archiveId===source.id){const ids=new Set(source.rows.map(r=>r.page));state.results=state.results.map(row=>ids.has(row.page)?{...record.results.find(r=>r.page===row.page)}:row);if(byId('pdfTitle').value===source.title)byId('pdfTitle').value=record.title;state.dirty=JSON.stringify(state.results)!==JSON.stringify(record.results)||byId('pdfTitle').value.trim()!==record.title;renderResults()}
      if(scoreSource===source){bindScore(record,source&&!asNew?source.rows.map(r=>r.page):[1]);persistScoreDraft()}
      byId('copyStatus').textContent=(source&&!asNew?'已更新原存档「':'已保存「')+record.title+'」。';await refreshArchives();return true;
    }catch(error){byId('copyStatus').textContent='保存失败：'+error.message}
    finally{byId('archiveScore').ariaBusy=null;scoreSaving=false;syncScoreSource()}
  }
  window.saveScoreArchive=saveScoreArchive;
  // Share-code import: a new archive holding the shared pages.
  async function importShared(data){
    const now=new Date().toISOString(),record=checkedRecord({id:newId(),title:data.title||'分享的乐谱',note:data.note,sourceName:'二维码分享',createdAt:now,updatedAt:now,settings:getSettings(),
      results:data.pages.map(p=>({page:p.page,text:p.text,preview:'',method:'二维码分享',reviewed:true}))});
    await ScoreLibrary.putRecord(record);await setLibraryView(true);report('pdfArchiveStatus',`已导入「${record.title}」（${record.results.length} 页）。`);
    return record;
  }
  let incomingShareUI=null;
  async function openIncomingShareCode(code){
    if(!code)return;
    let data;
    try{data=await ScoreShare.decode(code)}
    catch(e){AppDialogs.notice(e?.message||'链接中的曲谱分享码无效或已损坏。','无法导入分享乐谱');return}
    showTab('pdf');
    if(!incomingShareUI){
      const dlg=document.createElement('dialog');
      dlg.id='incomingShareDialog';dlg.className='sheet incoming-share-sheet';dlg.setAttribute('aria-label','导入分享乐谱');
      const body=document.createElement('div');body.className='sheet-body';
      const head=document.createElement('div');head.className='sheet-head';
      const title=document.createElement('h2');title.textContent='导入分享乐谱';
      const close=AppSheets.closeButton();close.onclick=()=>dlg.close();
      head.append(title,close);
      const summary=document.createElement('div');summary.className='incoming-file-card';
      const preview=document.createElement('div');preview.className='incoming-share-preview';
      const actions=document.createElement('div');actions.className='dialog-actions';
      const cancelBtn=document.createElement('md-text-button');cancelBtn.type='button';cancelBtn.textContent='取消';cancelBtn.onclick=()=>dlg.close();
      const saveOnlyBtn=document.createElement('md-filled-tonal-button');saveOnlyBtn.id='incomingShareSave';saveOnlyBtn.type='button';saveOnlyBtn.textContent='仅存入谱库';
      const openBtn=document.createElement('md-filled-button');openBtn.id='incomingShareOpen';openBtn.type='button';openBtn.textContent='导入并打开';
      actions.append(cancelBtn,saveOnlyBtn,openBtn);
      body.append(head,summary,preview,actions);dlg.append(body);document.body.append(dlg);
      dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close()});
      incomingShareUI={dlg,summary,preview,saveOnlyBtn,openBtn};
    }
    const ui=incomingShareUI;
    ui.summary.innerHTML='<span class="archive-icon type-text" aria-hidden="true">谱</span><div class="storage-info"><strong></strong><small></small></div>';
    ui.summary.querySelector('strong').textContent=data.title||'分享的乐谱';
    ui.summary.querySelector('small').textContent=`${data.pages.length} 页简谱`+(data.note?` · ${data.note}`:'');
    ui.preview.replaceChildren();
    const firstText=data.pages[0]?.text||'';
    if(firstText){
      const box=document.createElement('div');box.className='score score-preview jp-score';
      try{
        const parsed=Jianpu.parse(firstText);
        if(parsed.lines.some(l=>l.kind==='music'))Jianpu.render(box,parsed.lines.slice(0,8),{partNames:parsed.parts});
        else box.textContent=firstText.slice(0,400);
      }catch{box.textContent=firstText.slice(0,400)}
      ui.preview.append(box);ui.preview.hidden=false;
    }else ui.preview.hidden=true;
    ui.saveOnlyBtn.onclick=async()=>{
      ui.dlg.close();
      await importShared(data);
    };
    ui.openBtn.onclick=async()=>{
      ui.dlg.close();
      const rec=await importShared(data);
      if(rec)await loadToScore(rec,{fullscreen:true});
    };
    if(!ui.dlg.open)ui.dlg.showModal();
  }
  window.handleIncomingShareCode=openIncomingShareCode;
  byId('pdfScan').onclick=()=>ScoreShare.scan(importShared);
  // Edit an archive's name and note (the change time is updated so WebDAV sync carries it).
  function editArchive(record){
    const dlg=byId('archiveDialog');byId('archiveName').value=record.title;byId('archiveNote').value=record.note||'';
    byId('archiveEditInfo').textContent=`${record.fileName||record.sourceName||''} · 创建于 ${new Date(record.createdAt).toLocaleString()}`;
    byId('archiveSave').onclick=async e=>{e.preventDefault();const title=byId('archiveName').value.trim();if(!title){byId('archiveName').focus();return}
      try{const fresh=await ScoreLibrary.getRecord(record.id);if(!fresh||fresh.deleted)throw new Error('这份存档已被删除。');
        const updated=checkedRecord({...fresh,title,note:byId('archiveNote').value.trim(),updatedAt:new Date().toISOString()});await ScoreLibrary.putRecord(updated);
        if(state.archiveId===record.id)byId('pdfTitle').value=title;dlg.close();await refreshArchives();report('pdfArchiveStatus',`已更新「${title}」。`);}
      catch(error){report('pdfArchiveStatus',`保存失败：${error.message}`,true);dlg.close();}};
    dlg.showModal?dlg.showModal():dlg.setAttribute('open','');setTimeout(()=>byId('archiveName').select(),50);
  }
  const recoveryPanel=byId('recoveryPanel'), recoveryList=byId('recoveryList'), recoveryStatus=byId('recoveryStatus');
  const recoverySearch=byId('recoverySearch');
  const recoveryTabs=[byId('recoveryTrash'),byId('recoveryHistory')];
  let recoveryGroups=[[],[]], recoveryTab=0, recoveryRequest=0, recoveryHistoryKey=null;
  const restoredCopies=new Set(), pendingCopies=new Set();
  const previewDialog=byId('recoveryPreview'), previewScore=byId('recoveryPreviewScore'), previewOriginal=byId('recoveryPreviewOriginal');
  let disposeOriginal;
  function openRecoveryPreview(item){
    const record=item.record, rows=record.results||[], text=ArchiveWorkspace.textFor(rows.filter(r=>typeof r.text==='string'&&r.text.trim()));
    byId('recoveryPreviewTitle').textContent=record.title;
    byId('recoveryPreviewVersion').textContent=item.reason+' · '+new Date(item.at).toLocaleString();
    previewDialog.showModal();
    previewScore.hidden=!text;previewOriginal.hidden=!!text;
    if(text){
      const raw=()=>{const pre=document.createElement('pre');pre.textContent=text;previewScore.replaceChildren(pre)};
      try{
        const parsed=Jianpu.parse(text);
        if(parsed.lines.some(line=>line.kind==='music'))Jianpu.render(previewScore,parsed.lines,{partNames:parsed.parts});
        else raw();
      }catch{raw()}
    }else{
      const source=recordOriginal(record,rows);
      disposeOriginal=window.showScoreOriginal(previewOriginal,source.fileId||source.previews.length?source:null);
    }
  }
  byId('recoveryPreviewClose').onclick=()=>previewDialog.close();
  previewDialog.addEventListener('close',()=>{
    disposeOriginal?.();disposeOriginal=null;
    previewScore.replaceChildren();previewScore.classList.remove('jp-score','jp-full-score','jp-annotated');previewOriginal.replaceChildren();
  });
  function renderRecoveryRow(item){
    const row=document.createElement('div'), info=document.createElement('div');
    const title=document.createElement('strong'), meta=document.createElement('small'), restore=document.createElement('md-text-button');
    row.className='recovery-row';row.setAttribute('role','listitem');
    title.textContent=recoveryTab&&recoveryHistoryKey?new Date(item.at).toLocaleString():item.record.title;
    meta.textContent=recoveryTab&&recoveryHistoryKey?item.reason:[new Date(item.at).toLocaleString(),item.reason].join(' · ');
    restore.type='button';restore.className='small-btn';
    restore.textContent=restoredCopies.has(item.id)?'已恢复':pendingCopies.has(item.id)?'恢复中…':'恢复为副本';
    restore.disabled=restoredCopies.has(item.id)||pendingCopies.has(item.id);
    restore.setAttribute('aria-label',restore.textContent+' · '+item.record.title);
    restore.onclick=async()=>{
      if(pendingCopies.has(item.id)||restoredCopies.has(item.id))return;
      pendingCopies.add(item.id);restore.disabled=true;restore.textContent='恢复中…';
      let message;
      try{
        const copy=await ScoreLibrary.restoreRecovery(item.id);
        restoredCopies.add(item.id);await refreshArchives();
        message='已恢复「'+copy.title+'」，可在「我的存档」中打开。';
      }catch(error){message=error.message}
      finally{pendingCopies.delete(item.id)}
      renderRecovery();recoveryStatus.textContent=message;
    };
    const preview=document.createElement('md-outlined-button');preview.type='button';preview.textContent='预览';
    preview.setAttribute('aria-label','预览 · '+item.record.title);preview.onclick=()=>openRecoveryPreview(item);
    const actions=document.createElement('div');actions.className='recovery-row-actions';actions.append(preview,restore);
    info.append(title,meta);row.append(info,actions);
    return row;
  }
  function renderRecovery(motion=0){
    recoveryTabs.forEach((button,index)=>{
      button.selected=index===recoveryTab;
      button.setAttribute('aria-pressed',String(button.selected));
      button.setAttribute('label',(index?'历史版本':'回收站')+' '+recoveryGroups[index].length);
    });
    const animateList=()=>{
      if(!motion||!window.AppControls?.animate)return;
      const dx=motion>0?18:-18;
      window.AppControls.animate(recoveryList,[{opacity:0,transform:`translateX(${dx}px)`},{opacity:1,transform:'translateX(0)'}],210);
    };
    recoveryList.replaceChildren();
    const query=recoverySearch.value.trim().toLocaleLowerCase();
    const records=recoveryGroups[recoveryTab];
    const visible=query?records.filter(item=>(item.record.title||'').toLocaleLowerCase().includes(query)):records;
    recoveryStatus.textContent=visible.length?'':records.length?'没有匹配的曲谱。':recoveryTab?'暂无历史版本。':'回收站是空的。';
    byId('recoveryClear').hidden=!recoveryGroups.some(group=>group.length);
    if(!visible.length)return;
    if(recoveryTab===1){
      const bySong=new Map();
      for(const item of visible){
        const key=item.record.id||item.record.title||item.id;
        if(!bySong.has(key))bySong.set(key,{key,title:item.record.title||'未命名乐谱',items:[]});
        bySong.get(key).items.push(item);
      }
      if(recoveryHistoryKey&&!bySong.has(recoveryHistoryKey))recoveryHistoryKey=null;
      if(!recoveryHistoryKey){
        for(const group of bySong.values()){
          const row=document.createElement('button');
          row.type='button';row.className='recovery-group-row';row.setAttribute('role','listitem');
          const info=document.createElement('div');
          const head=document.createElement('div');head.className='recovery-group-head';
          const title=document.createElement('strong');title.textContent=group.title;
          const badge=document.createElement('span');badge.className='recovery-count-pill';badge.textContent=group.items.length+' 个版本';
          head.append(title,badge);
          const meta=document.createElement('small');meta.textContent='最近备份 · '+new Date(group.items[0].at).toLocaleString();
          info.append(head,meta);
          const chev=document.createElement('span');chev.className='recovery-group-chev';chev.setAttribute('aria-hidden','true');chev.textContent='›';
          row.append(info,chev);
          row.onclick=()=>{recoveryHistoryKey=group.key;renderRecovery(1);recoveryList.scrollTop=0};
          recoveryList.append(row);
        }
        animateList();
        return;
      }
      const chosen=bySong.get(recoveryHistoryKey);
      const backBar=document.createElement('div');backBar.className='recovery-back-bar';
      const backBtn=document.createElement('md-text-button');backBtn.type='button';backBtn.textContent='← 全部曲目';
      backBtn.onclick=()=>{recoveryHistoryKey=null;renderRecovery(-1);recoveryList.scrollTop=0};
      const label=document.createElement('strong');label.textContent=chosen.title;
      const count=document.createElement('span');count.className='recovery-count-pill';count.textContent=chosen.items.length+' 个版本';
      backBar.append(backBtn,label,count);
      recoveryList.append(backBar);
      for(const item of chosen.items)recoveryList.append(renderRecoveryRow(item));
      animateList();
      return;
    }
    for(const item of visible)recoveryList.append(renderRecoveryRow(item));
    animateList();
  }
  async function refreshRecovery(){
    const request=++recoveryRequest;
    byId('recoveryConfirm').hidden=true;byId('recoveryClear').hidden=true;
    recoverySearch.disabled=true;
    recoveryTabs.forEach(button=>{button.disabled=true});
    recoveryList.replaceChildren();recoveryStatus.textContent='正在读取…';
    try{
      const items=await ScoreLibrary.recovery();
      if(request!==recoveryRequest)return;
      recoveryGroups=[[],[]];
      for(const item of items)recoveryGroups[item.reason==='删除前版本'?0:1].push(item);
      recoveryTab=recoveryGroups[0].length||!recoveryGroups[1].length?0:1;
      renderRecovery();
    }catch(error){if(request===recoveryRequest){recoveryGroups=[[],[]];renderRecovery();recoveryStatus.textContent=error.message}}
    finally{if(request===recoveryRequest){recoverySearch.disabled=false;recoveryTabs.forEach(button=>{button.disabled=false})}}
  }
  recoveryPanel.addEventListener('sheetopen',()=>{restoredCopies.clear();recoveryHistoryKey=null;recoverySearch.value='';refreshRecovery()});
  recoverySearch.addEventListener('input',()=>{
    recoveryHistoryKey=null;byId('recoveryConfirm').hidden=true;renderRecovery();recoveryList.scrollTop=0;
  });
  recoveryTabs.forEach((button,index)=>{button.onclick=()=>{
    const dir=index===recoveryTab?0:(index>recoveryTab?1:-1);
    recoveryTab=index;recoveryHistoryKey=null;byId('recoveryConfirm').hidden=true;renderRecovery(dir);recoveryList.scrollTop=0;
  }});
  byId('recoveryClear').onclick=()=>{byId('recoveryConfirm').hidden=false;byId('recoveryCancel').focus()};
  byId('recoveryCancel').onclick=()=>{byId('recoveryConfirm').hidden=true;byId('recoveryClear').focus()};
  byId('recoveryDelete').onclick=async()=>{
    const button=byId('recoveryDelete');button.disabled=true;
    try{await ScoreLibrary.clearRecovery();await refreshRecovery();recoveryTabs[0].focus()}
    catch(error){recoveryStatus.textContent=error.message}
    finally{button.disabled=false}
  };
  let archiveBrowser=null,archivesRequest=0;
  const archiveOpen=new Set();
  function titleMonogram(title){
    const clean=String(title||'').replace(/^[\s《〈「『【（(\["'·—-]+/,'').trim();
    const ch=Array.from(clean)[0]||'谱';
    return /^[a-z]$/.test(ch)?ch.toUpperCase():ch;
  }
  function titleToneIndex(title){
    let h=2166136261;
    for(const ch of String(title||'')){h^=ch.codePointAt(0);h=Math.imul(h,16777619)}
    return (h>>>0)%8;
  }
  function archiveBadge(record){
    const kind=record.fileId?(/pdf/i.test(record.fileType)||/\.pdf$/i.test(record.fileName)?'pdf':/\.docx?$/i.test(record.fileName)||/word/i.test(record.fileType)?'word':'image'):'text';
    const badge=document.createElement('span');
    badge.className='archive-icon type-'+kind+(kind==='text'?' monogram tone-'+titleToneIndex(record.title):'');
    badge.textContent=kind==='text'?titleMonogram(record.title):{pdf:'PDF',word:'W',image:'图'}[kind];
    badge.ariaHidden='true';
    return badge;
  }
  // Links (or replaces) the original PDF / image of an archive, e.g. one received as a QR share. The app keeps its own
  // copy in the library; recognised text stays, and the previous version (with its old file) remains recoverable.
  async function relinkFile(record){
    const input=document.createElement('input');input.type='file';input.accept=byId('pdfFile').accept;input.hidden=true;document.body.append(input);
    const file=await new Promise(resolve=>{input.onchange=()=>resolve(input.files[0]||null);input.addEventListener('cancel',()=>resolve(null));input.click()}).finally(()=>input.remove());
    if(!file)return;
    await linkFileToRecord(record,file);
  }
  function archiveRow(record){
        const row=document.createElement('details');row.className='pdf-archive-row archive-entry';row.open=archiveOpen.has(record.id);
        row.addEventListener('toggle',()=>{if(!row.isConnected)return;if(row.open)archiveOpen.add(record.id);else archiveOpen.delete(record.id)});
        const text=document.createElement('div');text.className='grow';const title=document.createElement('strong');title.textContent=record.title;
        const badge=archiveBadge(record);
        const summary=document.createElement('summary'),date=document.createElement('span');date.className='archive-entry-date';date.textContent=new Date(record.updatedAt).toLocaleDateString();const head=document.createElement('span');head.className='archive-head';const sub=document.createElement('small');const done=record.results.filter(r=>r.reviewed).length,hasText=record.results.some(r=>r.text.trim());sub.textContent=record.results.length?`${record.results.length} 页 · ${done} 页已校对`:(record.fileId?record.fileName:'文字谱');head.append(title,sub);const status=document.createElement('span');const st=!hasText?'none':record.results.every(r=>r.text.trim()&&r.reviewed)?'ok':'part';status.className='archive-status st-'+st;if(!record.fileId)status.hidden=true;status.textContent={none:'未识别',ok:'已校对',part:'待校对'}[st];summary.append(badge,head,status,date);row.append(summary);row.archiveId=record.id;
        const body=document.createElement('div');body.className='archive-entry-body';
        const meta=document.createElement('dl');meta.className='archive-metadata';
        const fields=record.fileId ? [['原文件',record.fileName||'未命名文件'],['文件大小',sizeText(record.fileSize)]] : [['来源',record.sourceName||'文字谱']];
        const saved=new Date(record.updatedAt).toLocaleString();
        if(record.createdAt===record.updatedAt)fields.push(['创建并保存',saved]);
        else fields.push(['保存时间',saved],['创建时间',new Date(record.createdAt).toLocaleString()]);
        for(const [label,value] of fields){
          const term=document.createElement('dt'),description=document.createElement('dd');
          term.textContent=label;description.textContent=value;meta.append(term,description);
        }
        text.append(meta);
        if(record.note){const n=document.createElement('p');n.className='archive-note';n.textContent=record.note;text.append(n)}body.append(text);
        const hasScore=record.results.some(r=>r.text.trim());
        const editBtn=document.createElement('md-icon-button');editBtn.type='button';editBtn.className='archive-edit-btn';editBtn.title='编辑名称与备注';editBtn.setAttribute?.('aria-label','编辑名称与备注');
        editBtn.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16-1 5 5-1L21 7l-4-4zM14 6l4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        editBtn.onclick=()=>Promise.resolve().then(()=>editArchive(record)).catch(error=>report('pdfArchiveStatus',error.message,true));
        body.append(editBtn);
        const actions=[[hasScore?'打开':record.results.length?'预览':'识别',()=>hasScore?loadToScore(record,{fullscreen:true}):openArchive(record)]];
        if(hasScore&&record.fileId)actions.push(['校对识别',()=>openArchive(record)]);
        if(record.results.some(r=>r.text.trim()))actions.push(['加载到转谱',()=>loadToScore(record)]);
        if(record.fileId)actions.push(['原文件',()=>downloadOriginal(record)]);
        actions.push([record.fileId?'更换原文件':'关联 PDF / 图片',()=>relinkFile(record)]);
        if(record.results.length||record.fileId)actions.push(['导出 / 分享',()=>openTextExport(record)]);
        actions.push(['删除',async()=>{if(!await AppDialogs.confirm({message:`将「${record.title}」移至本机回收站？删除状态也会通过 WebDAV 同步，原文件暂保留供恢复。`}))return;await ScoreLibrary.removeRecord(record.id);if(state.archiveId===record.id){state.archiveId=null;state.createdAt=null;state.fileMeta=null;markDirty();}await refreshArchives();},'archive-delete']);
        for(const [label,action,style] of actions){
          const button=document.createElement(label===actions[0][0]||style==='archive-delete'?'md-filled-button':'md-outlined-button');button.type='button';button.textContent=label;if(style)button.classList.add(style,'destructive-action');button.onclick=()=>Promise.resolve().then(action).catch(error=>report('pdfArchiveStatus',error.message,true));body.append(button);
        }
    row.append(body);return row;
  }
  async function refreshArchives() {
    const request=++archivesRequest;byId('pdfRefresh').disabled=true;
    try {
      const raw=await allArchives();if(request!==archivesRequest)return;
      const records=[];let invalid=0;
      for(const r of raw){try{records.push(checkedRecord(r))}catch{invalid++}}
      const existing=new Set(records.map(r=>r.id));for(const id of archiveOpen)if(!existing.has(id))archiveOpen.delete(id);
      if(!archiveBrowser)archiveBrowser=ArchiveBrowser.create({byId,makeRow:archiveRow});
      archiveBrowser.setRecords(records);byId('pdfBackup').disabled=!records.length;
      if(invalid)report('pdfArchiveStatus',`${invalid} 份存档格式异常，未显示；原数据未改动，请先备份。`,true);
    }catch(error){if(request===archivesRequest)report('pdfArchiveStatus',`谱库无法读取：${error.message}。`,true)}
    finally{if(request===archivesRequest)byId('pdfRefresh').disabled=false}
  }
  async function importBackup(file) {
    if(!file)return;backupReport('正在读取备份…');
    try{
      if(/\.zip$/i.test(file.name)||/zip/.test(file.type)){
        const {records,files}=await ScoreLibrary.readBackupZip(file);
        const incoming=records.filter(r=>!r.deleted).map(r=>checkedRecord(r));
        if(!incoming.length)throw new Error('备份里没有存档。');
        if(!await AppDialogs.confirm({message:`从备份恢复 ${incoming.length} 份存档（含 ${files.size} 个原文件）？同一份存档以较新的为准。`})){backupReport('已取消恢复。');return;}
        let added=0;
        for(const record of incoming){
          const existing=await ScoreLibrary.getRecord(record.id);
          if(existing&&!existing.deleted&&existing.updatedAt>=record.updatedAt)continue;
          if(record.fileId&&files.has(record.fileId))await ScoreLibrary.putFile({id:record.fileId,blob:files.get(record.fileId),name:record.fileName,type:record.fileType,size:record.fileSize});
          await ScoreLibrary.putRecord(record);added++;
        }
        await refreshArchives();backupReport(`已恢复 ${added} 份存档${incoming.length>added?`，${incoming.length-added} 份本机已有较新版本，已跳过`:''}。`);
        return;
      }
      if(file.size>25*1024*1024)throw new Error('JSON 备份超过 25 MB。');
      const data=JSON.parse(await file.text());
      if(data.format!=='flute-key-lab-archives'||data.version!==1||!Array.isArray(data.records)||!data.records.length||data.records.length>200)throw new Error('请选择本工具导出的 zip 备份或旧版 JSON 备份。');
      const records=data.records.map(record=>checkedRecord(record,true));
      if(!await AppDialogs.confirm({message:`导入 ${records.length} 份旧版存档？会添加为副本，保留已有存档。`})){backupReport('已取消恢复。');return;}
      for(const record of records)await ScoreLibrary.putRecord(record);
      await refreshArchives();backupReport(`已导入 ${records.length} 份存档副本。`);
    }catch(error){backupReport(`导入失败：${error.message}`,true);}finally{byId('pdfImport').value='';}
  }
  // ---------- WebDAV ----------
  byId('davHelp').onclick=()=>AppDialogs.notice([
    '所有设备请使用同一 HTTPS 地址和远端文件夹。坚果云需在「安全选项」中生成第三方应用密码。',
    '同步保留较新的存档，覆盖前在本机保留历史版本，删除也会同步。原文件只在变化时传输。',
    '开启演出计划后，节目单、曲目显示设置、原谱和批注会随谱库一起同步。删除也会同步。两端都修改时会保留冲突副本，删除与修改冲突时保留修改。',
    'Android 和桌面使用系统凭据保护，网页版密码仅在本次会话保留。'
  ].join('\n\n'),'同步与凭据说明');
  function davForm(){return {...ScoreLibrary.davConfig(),concerts:byId('davConcerts').selected,url:byId('davUrl').value.trim(),user:byId('davUser').value.trim(),pass:byId('davPass').value||(byId('davPass').dataset.stored==='1'?SecureCredentials.TOKEN:''),folder:byId('davFolder').value.trim()||'笛调之间'};}
  function showDavConfig(){const c=ScoreLibrary.davConfig();byId('davConcerts').selected=c.concerts!==false;byId('davForget').hidden=!c.pass;byId('davUrl').value=c.url;byId('davUser').value=c.user;byId('davPass').dataset.stored=c.pass===SecureCredentials.TOKEN?'1':'0';byId('davPass').value=c.pass===SecureCredentials.TOKEN?'':c.pass;byId('davPass').placeholder=c.pass===SecureCredentials.TOKEN?'已安全保存；留空保持':'密码 / 应用密码';byId('davFolder').value=c.folder;byId('davConnection').open=!c.url||!c.pass;byId('davLast').textContent=c.lastSync?`上次同步：${new Date(c.lastSync).toLocaleString()}`:'尚未同步';}
  if(byId('davPreset'))byId('davPreset').onchange=()=>{if(byId('davPreset').value)byId('davUrl').value=byId('davPreset').value;report('davStatus','已填入地址，请填写账号和密码后保存。');};
  byId('davForget').onclick=async()=>{try{await SecureCredentials.removeAsync('webdav');if(!await ScoreLibrary.saveDavConfigAsync({...ScoreLibrary.davConfig(),pass:''}))throw new Error('清除设置失败');showDavConfig();report('davStatus','已清除保存的密码，需要重新填写后才能同步。')}catch(error){report('davStatus',error.message,true)}};
  byId('davSave').onclick=async()=>{const ok=await ScoreLibrary.saveDavConfigAsync(davForm());if(ok)showDavConfig();report('davStatus',ok?'已安全保存':'保存失败：修改服务地址或账号后请重新填写密码。',!ok)};
  byId('davTest').onclick=()=>withNetworkProgress(byId('davTest'),async()=>{byId('davTest').disabled=true;report('davStatus','正在连接…');try{await ScoreLibrary.testDav(davForm());report('davStatus','连接成功，远端文件夹已就绪。记得点「保存设置」。');}catch(error){report('davStatus',`连接失败：${error.message}`,true);}finally{byId('davTest').disabled=false;}});
  byId('davConcerts').onchange=()=>{
    const config=ScoreLibrary.davConfig();
    if(!ScoreLibrary.saveDavConfig({...config,concerts:byId('davConcerts').selected})){
      byId('davConcerts').selected=config.concerts!==false;
      report('davStatus','同步范围保存失败，请重试。',true);
    }
  };
  byId('davSync').onclick=async()=>{
    if(state.dirty&&!await AppDialogs.confirm({message:'当前识别结果还没保存，同步不会包含它们。继续同步吗？'}))return;
    return withNetworkProgress(byId('davSync'),async()=>{
    const controls=['davSync','davConcerts','davSave','davForget'].map(id=>byId(id));
    for(const control of controls)control.disabled=true;
    try{
      if(!await ScoreLibrary.saveDavConfigAsync(davForm()))throw new Error('凭据保存失败，修改地址或账号后请重新填写密码');
      const r=await ScoreLibrary.sync(step=>report('davStatus',step+'…'));
      const stats=(name,result)=>name+'上传 '+result.up+'、下载 '+result.down+'、删除 '+result.removed+'。';
      const plans=r.concerts;
      const message=stats('谱库',r)+(plans?stats('演出计划',plans):'')+
        (plans?.conflicts?'已保留 '+plans.conflicts+' 场冲突中的修改，请在演出计划中核对。':'');
      report('davStatus','同步完成：'+message);showDavConfig();
    }catch(error){report('davStatus','同步失败：'+error.message,true)}
    finally{for(const control of controls)control.disabled=false;await refreshArchives()}

    });
  };
  showDavConfig();
  const LIBRARY_VIEW_KEY='flute.library.view.v1';
  function setLibraryView(library,remember=false) {
    byId('pdfImportView').hidden=library;byId('pdfLibraryView').hidden=!library;
    byId('pdfImportTab').setAttribute('aria-pressed',String(!library));byId('pdfLibraryTab').setAttribute('aria-pressed',String(library));
    byId('pdfLibraryTab').selected=library;byId('pdfImportTab').selected=!library;
    if(remember){try{localStorage.setItem(LIBRARY_VIEW_KEY,library?'library':'import')}catch{}}
    if(library)return refreshArchives();
  }
  byId('pdfImportTab').onclick=()=>setLibraryView(false,true);
  byId('pdfLibraryTab').onclick=()=>setLibraryView(true,true);
  async function startBlankScore(){
    if(scoreSaving)return;
    const input=byId('scoreInput');
    if(!await AppDialogs.confirm({
      title:'新建乐谱？',message:'新建乐谱会清空当前转谱工作台，尚未保存的内容可能丢失。已存入谱库的乐谱会保留。',accept:'确认新建'
    }))return;
    ScorePlayer.stop();
    window.detachScoreArchive();
    if(selectedImage)byId('imageClear').click();
    input.value='';
    putSettings({key:'5',octave:'4',shift:'0',spelling:'auto'});
    showTab('score');
    window.setScoreView('source');
    window.setScorePane('text');
    input.focus();
  }
  byId('libNewScore').onclick=startBlankScore;
  byId('archiveNewScore').onclick=()=>{window.AppControls.closeMenu(true);return startBlankScore()};
  byId('pdfOpenLibrary').onclick=()=>{setLibraryView(true);window.scrollTo(0,0);};
  let fullHeight=window.innerHeight;
  function keyboardLayout(){const focused=document.activeElement;const typing=focused&&(focused.tagName==='TEXTAREA'||focused.localName==='md-filled-text-field'||(focused.tagName==='INPUT'&&['text','number','password'].includes(focused.type)));if(!typing)fullHeight=Math.max(fullHeight,window.innerHeight);document.body.classList.toggle('keyboard-open',!!typing&&window.innerHeight<fullHeight-150);}
  window.addEventListener('resize',keyboardLayout);document.addEventListener('focusout',()=>setTimeout(keyboardLayout,0));
  // Clears the picked file (and what was opened from it) after the usual unsaved-changes check.
  function resetPicker(){byId('pdfFile').value='';byId('pdfPickTitle').textContent='选择 PDF、图片或 Word';byId('pdfPickHint').textContent='PDF / 图片 / Word · 最多 80 MB';byId('pdfClear').hidden=true;}
  byId('pdfClear').onclick=async()=>{if(state.busy||!await canReplace())return;await closeDocument();state.image?.close?.();state.image=null;state.word=null;state.file=null;state.results=[];state.activePage=null;state.archiveId=null;state.createdAt=null;state.fileMeta=null;state.dirty=false;resetPicker();byId('pdfControls').hidden=true;renderResults();report('pdfStatus','已取消选择。');syncControls();};
  byId('pdfFile').onchange=()=>{const f=byId('pdfFile').files[0];byId('pdfClear').hidden=!f;byId('pdfPickTitle').textContent=f?f.name:'选择 PDF、图片或 Word';byId('pdfPickHint').textContent=f?`${f.size>=1048576?(f.size/1048576).toFixed(1)+' MB':Math.max(1,Math.round(f.size/1024))+' KB'} · 点此更换文件`:'PDF / 图片 / Word · 最多 80 MB';openFile(f);};
  byId('pdfReload').onclick=async()=>{if(await canReplace())openFile(state.file,true);};
  byId('pdfPrev').onclick=()=>previewPage(state.page-1);byId('pdfNext').onclick=()=>previewPage(state.page+1);byId('pdfGo').onclick=()=>previewPage(Number(byId('pdfPage').value));
  byId('pdfPage').onkeydown=event=>{if(event.key==='Enter')previewPage(Number(event.target.value));};
  byId('pdfUseCurrent').onclick=()=>{byId('pdfPages').value=state.page;};
  byId('pdfRun').onclick=runRecognition;
  byId('pdfCancel').onclick=()=>{state.cancelled=true;if(state.renderTask)state.renderTask.cancel();if(state.worker){state.worker.terminate().catch(()=>{});state.worker=null;}report('pdfBatchStatus','正在停止，保留已完成的页面…');};
  byId('pdfResultPage').onchange=()=>{state.activePage=Number(byId('pdfResultPage').value);showResult();};
  byId('pdfDraft').oninput=()=>{renderDraftPreview();const row=currentResult();if(!row)return;row.text=byId('pdfDraft').value;row.reviewed=false;row.convertedText='';byId('pdfReviewed').checked=false;const option=byId('pdfResultPage').selectedOptions[0];if(option)option.textContent=`第 ${row.page} 页 · ${row.method} · 待校对`;markDirty();};
  byId('pdfReviewed').onchange=()=>{const row=currentResult();if(!row)return;row.reviewed=byId('pdfReviewed').checked;markDirty();const option=byId('pdfResultPage').selectedOptions[0];if(option)option.textContent=`第 ${row.page} 页 · ${row.method} · ${row.reviewed?'已校对':'待校对'}`;};
  byId('pdfTitle').oninput=()=>{if(state.results.length)markDirty();};
  byId('pdfSave').onclick=saveArchive;
  byId('pdfPrintPage').onclick=()=>{const row=currentResult();if(!row)return;try{printScoreSheet(Jianpu.parse(row.text).lines,`${byId('pdfTitle').value||'谱面'} · 第 ${row.page} 页`,`来源：${state.sourceName}`)}catch(error){report('pdfResultStatus','本页草稿有格式错误，修正后再导出：'+error.message,true)}};
  byId('pdfCopyPrompt').onclick=async()=>{report('pdfResultStatus',await copyPlain(ScoreOCR.promptFor(ScoreOCR.loadConfig().kind,ScoreOCR.loadConfig().extraPrompt,ScoreOCR.loadConfig().scope))?'提示词已复制。把它和「保存本页图片」得到的图片一起发给 AI，再把结果粘贴到本页草稿。':'无法复制，请到转谱页的识别区域查看提示词全文。');};
  byId('pdfSavePage').onclick=async()=>{
    const row=currentResult();if(!row)return;let blob;
    try{
      const wp=state.word?.pages[row.page-1];
      if(wp?.kind==='text')throw new Error('这一页是文档文字，没有图片。');
      if(state.doc||state.image||wp){const canvas=document.createElement('canvas');if(state.doc){const page=await state.doc.getPage(row.page);await renderPage(page,canvas,2000);page.cleanup();}else if(wp)drawBitmap(canvas,wp.bitmap,2000);else drawImage(canvas,2000);blob=await new Promise(r=>canvas.toBlob(r,'image/png'));}
      else if(row.preview)blob=await (await fetch(row.preview)).blob();
      if(!blob)throw new Error('这一页没有可保存的图片。');
      await ScoreLibrary.saveBlob(blob,`${byId('pdfTitle').value||'谱面'}-第${row.page}页.${blob.type==='image/png'?'png':'jpg'}`,blob.type);
    }catch(error){report('pdfResultStatus',error.message,true);}
  };
  byId('pdfExportText').onclick=()=>{try{openTextExport(makeRecord());}catch(error){report('pdfResultStatus',error.message,true);}};
  byId('pdfToScore').onclick=async()=>{const row=currentResult();if(!row?.reviewed)return;
    try{const record=state.archiveId?await ScoreLibrary.getRecord(state.archiveId):null;if(record&&!record.deleted&&record.results.some(r=>r.page===row.page))bindScore(record,[row.page]);else window.detachScoreArchive();original=recordOriginal(record||{},[row]);if(state.file&&(isImage(state.file)||state.doc))original.file=state.file;byId('scoreInput').value=row.text;updateScore();showTab('score');window.setScorePane?.('text');byId('scoreInput').focus()}catch(error){report('pdfResultStatus',error.message,true)}
  };
  byId('pdfRefresh').onclick=refreshArchives;
  byId('pdfBackup').onclick=async()=>{byId('pdfBackup').disabled=true;backupReport('正在打包…');try{const zip=await ScoreLibrary.exportZip();await ScoreLibrary.saveBlob(zip,`笛调之间-谱库备份-${new Date().toISOString().slice(0,10)}.zip`,'application/zip');backupReport(`备份已打包（${sizeText(zip.size)}），请选择保存位置。`);}catch(error){backupReport(error.message,true);}finally{byId('pdfBackup').disabled=false;}};
  byId('pdfImport').onchange=()=>{const file=byId('pdfImport').files[0],name=byId('pdfImportName');if(name)name.textContent=file?.name||'尚未选择文件';return importBackup(file)};
  window.saveDrillArchive=()=>saveScoreArchive();
  byId('archiveScore').onclick=()=>saveScoreArchive();
  byId('archiveScoreAs').onclick=()=>saveScoreArchive(true);
  syncScoreSource();
  window.pdfWorkbenchCanLeave=()=>{if(state.busy){alert('正在识别，请先停止或等待完成，再退出。');return false;}return !state.dirty||confirm('还有未存档的识别结果，仍要退出吗？');};
  // Pure functions exposed for deterministic regression tests, without document contents.
  function safePathSeg(name,fallback='未命名'){
    const cleaned=String(name||'').replace(/[\\/:*?"<>|\u0000-\u001F]/g,'_').replace(/^\.+/, '').trim().slice(0,100);
    return cleaned||fallback;
  }
  function buildOriginalExportPlan(records,{kind='all',perSongFolder=false}={}){
    const used=new Set(),plan=[];
    const uniquePath=raw=>{
      const dot=raw.lastIndexOf('.'),slash=raw.lastIndexOf('/');
      const hasExt=dot>slash+1;
      const stem=hasExt?raw.slice(0,dot):raw,ext=hasExt?raw.slice(dot):'';
      let cand=raw,n=2;
      while(used.has(cand.toLocaleLowerCase())){cand=`${stem} (${n++})${ext}`}
      used.add(cand.toLocaleLowerCase());
      return cand;
    };
    for(const rec of records){
      if(!rec?.fileId||rec.deleted)continue;
      const pdf=isPdfMeta(rec);
      const img=/^image\//i.test(rec.fileType||'')||/\.(png|jpe?g|webp)$/i.test(rec.fileName||'');
      if(kind==='pdf'&&!pdf)continue;
      if(kind==='image'&&!img)continue;
      const ext=ScoreLibrary.extOf(rec.fileName||'',rec.fileType||'');
      const folder=safePathSeg(rec.title,'曲谱');
      const rawName=rec.fileName?safePathSeg(rec.fileName,`${folder}.${ext}`):`${folder}.${ext}`;
      const baseName=perSongFolder?rawName:(rawName.toLocaleLowerCase().startsWith(folder.toLocaleLowerCase())?rawName:`${folder} - ${rawName}`);
      const relPath=uniquePath(perSongFolder?`${folder}/${baseName}`:baseName);
      plan.push({record:rec,relPath,isPdf:pdf,isImage:img,size:rec.fileSize||0});
    }
    return plan;
  }
  let exportOriginalsUI=null;
  async function openExportOriginals(){
    if(!exportOriginalsUI){
      const dlg=document.createElement('dialog');
      dlg.id='exportOriginalsDialog';dlg.className='sheet export-originals-sheet';dlg.setAttribute('aria-label','导出全部原文件');
      const body=document.createElement('div');body.className='sheet-body';
      const head=document.createElement('div');head.className='sheet-head';
      const title=document.createElement('h2');title.textContent='导出全部原文件';
      const close=AppSheets.closeButton();close.onclick=()=>dlg.close();
      head.append(title,close);
      const kindRow=document.createElement('div');kindRow.className='export-orig-row';
      const kindLabel=document.createElement('span');kindLabel.textContent='文件类型';
      const kindSet=document.createElement('md-outlined-segmented-button-set');kindSet.className='material-tabs';kindSet.setAttribute('aria-label','导出文件类型');
      const kindBtns={};
      for(const [id,label] of [['all','全部'],['pdf','仅 PDF'],['image','仅图片']]){
        const b=document.createElement('md-outlined-segmented-button');b.setAttribute('no-checkmark','');b.setAttribute('label',label);b.dataset.kind=id;
        kindSet.append(b);kindBtns[id]=b;
      }
      kindRow.append(kindLabel,kindSet);
      const folderRow=document.createElement('label');folderRow.className='storage-pref';
      const folderText=document.createElement('span');
      const folderTitle=document.createElement('strong');folderTitle.textContent='为每首曲子建单独文件夹';
      const folderHint=document.createElement('small');folderHint.className='subtle';folderHint.style.display='block';
      folderText.append(folderTitle,folderHint);
      const folderSw=document.createElement('md-switch');folderSw.setAttribute('aria-label','为每首曲子建单独文件夹');
      folderRow.append(folderText,folderSw);
      const summary=document.createElement('p');summary.className='subtle export-orig-summary';
      const status=document.createElement('p');status.className='storage-status';status.setAttribute('role','status');
      const foot=document.createElement('div');foot.className='text-export-foot';
      const cancelBtn=document.createElement('md-text-button');cancelBtn.type='button';cancelBtn.textContent='关闭';cancelBtn.onclick=()=>dlg.close();
      const runBtn=document.createElement('md-filled-button');runBtn.type='button';
      const actions=document.createElement('div');actions.className='text-export-actions';actions.append(cancelBtn,runBtn);
      foot.append(status,actions);
      body.append(head,kindRow,folderRow,summary,foot);dlg.append(body);document.body.append(dlg);
      dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close()});
      exportOriginalsUI={dlg,kindBtns,folderSw,folderHint,summary,status,runBtn,records:[],kind:'all',perSongFolder:false,busy:false};
    }
    const ui=exportOriginalsUI;
    const canPickDir=typeof Platform.exportToDirectory==='function'||typeof window.showDirectoryPicker==='function';
    const sync=()=>{
      for(const [id,b] of Object.entries(ui.kindBtns)){b.selected=ui.kind===id;b.setAttribute('aria-pressed',String(ui.kind===id))}
      ui.folderSw.selected=ui.perSongFolder;
      const plan=buildOriginalExportPlan(ui.records,{kind:ui.kind,perSongFolder:ui.perSongFolder});
      const sample=plan[0]?.relPath||(ui.perSongFolder?'晴雯曲/晴雯曲.pdf':'晴雯曲.pdf');
      ui.folderHint.textContent='示例：'+sample;
      const pdfs=plan.filter(x=>x.isPdf).length,imgs=plan.filter(x=>x.isImage).length,others=plan.length-pdfs-imgs;
      const totalBytes=plan.reduce((s,x)=>s+(x.size||0),0);
      if(!plan.length){
        ui.summary.textContent='当前筛选下没有已关联的原文件。';
      }else{
        const parts=[];
        if(pdfs)parts.push(`${pdfs} 份 PDF`);
        if(imgs)parts.push(`${imgs} 张图片`);
        if(others)parts.push(`${others} 份其他文件`);
        ui.summary.textContent=`将导出 ${plan.length} 份原文件（${parts.join(' · ')}，约 ${sizeText(totalBytes)}）。`;
      }
      ui.runBtn.disabled=ui.busy||!plan.length;
      ui.runBtn.textContent=canPickDir?'选择目录并导出':'打包导出 ZIP';
    };
    for(const [id,b] of Object.entries(ui.kindBtns))b.onclick=()=>{if(!ui.busy){ui.kind=id;ui.status.textContent='';sync()}};
    ui.folderSw.onchange=()=>{if(!ui.busy){ui.perSongFolder=ui.folderSw.selected;sync()}};
    ui.runBtn.onclick=async()=>{
      if(ui.busy)return;
      const plan=buildOriginalExportPlan(ui.records,{kind:ui.kind,perSongFolder:ui.perSongFolder});
      if(!plan.length)return;
      ui.busy=true;sync();
      try{
        const ready=[];let missing=0;
        for(let i=0;i<plan.length;i++){
          const item=plan[i];
          ui.status.textContent=`正在读取原文件 (${i+1}/${plan.length})：${item.record.title}…`;
          const stored=await ScoreLibrary.fetchFile(item.record);
          if(!stored?.blob){missing++;continue}
          ready.push({relPath:item.relPath,blob:stored.blob});
        }
        if(!ready.length)throw new Error('未能读取到任何可用原文件（若原文件仅在云端，请先连接 WebDAV）。');
        if(typeof Platform.exportToDirectory==='function'){
          const res=await Platform.exportToDirectory(ready,(i,n,rel)=>{ui.status.textContent=`正在写入 (${i}/${n})：${rel}`});
          if(!res){ui.status.textContent='已取消导出。';return}
          ui.status.textContent=`已导出 ${res.count} 份原文件到「${res.dirName}」${missing?`（另有 ${missing} 份无法读取已跳过）`:''}。`;
        }else if(typeof window.showDirectoryPicker==='function'){
          let dirHandle;
          try{dirHandle=await window.showDirectoryPicker({mode:'readwrite'})}catch(e){if(e?.name==='AbortError'){ui.status.textContent='已取消导出。';return}throw e}
          for(let i=0;i<ready.length;i++){
            const {relPath,blob}=ready[i];
            ui.status.textContent=`正在写入 (${i+1}/${ready.length})：${relPath}`;
            const segs=relPath.split('/');
            let dir=dirHandle;
            if(segs.length===2)dir=await dirHandle.getDirectoryHandle(segs[0],{create:true});
            const fh=await dir.getFileHandle(segs[segs.length-1],{create:true});
            const w=await fh.createWritable();
            await w.write(blob);await w.close();
          }
          ui.status.textContent=`已导出 ${ready.length} 份原文件到「${dirHandle.name}」${missing?`（另有 ${missing} 份无法读取已跳过）`:''}。`;
        }else{
          ui.status.textContent=`正在打包 ${ready.length} 份原文件…`;
          const zip=await ScoreLibrary.makeZip(ready.map(x=>({name:x.relPath,blob:x.blob})));
          const saved=await ScoreLibrary.saveBlob(zip,`笛调之间-原文件-${new Date().toISOString().slice(0,10)}.zip`,'application/zip');
          ui.status.textContent=saved===false?'已取消导出。':`已导出 ${ready.length} 份原文件压缩包${missing?`（另有 ${missing} 份无法读取已跳过）`:''}。`;
        }
      }catch(error){ui.status.textContent='导出失败：'+(error?.message||error)}
      finally{ui.busy=false;sync()}
    };
    ui.status.textContent='';
    ui.records=await allArchives().catch(()=>[]);
    sync();
    if(!ui.dlg.open)ui.dlg.showModal();
  }
  if(byId('libExportOriginals'))byId('libExportOriginals').onclick=openExportOriginals;
  window.PdfWorkbenchCore={parsePages,joinText,usableText,checkedRecord,refreshArchives,optimizePdfLossless,buildOriginalExportPlan};
  if(byId('pdfCompressImage')){byId('pdfCompressImage').checked=shouldCompressImages();byId('pdfCompressImage').onchange=()=>setCompressImages(byId('pdfCompressImage').checked)}
  if(byId('libStorage'))byId('libStorage').onclick=openStorageManager;
  if(byId('settingsStorage'))byId('settingsStorage').onclick=openStorageManager;
  Platform.onIncomingFile?.(file=>openIncomingFile(file));
  Promise.resolve(Platform.takeIncomingFile?.()).then(file=>{if(file)openIncomingFile(file)}).catch(()=>{});
  Platform.onIncomingShare?.(code=>openIncomingShareCode(code));
  Promise.resolve(Platform.takeIncomingShare?.()).then(code=>{if(code)openIncomingShareCode(code)}).catch(()=>{});
  ScoreShare.handleWebShareHash?.({
    onImportNative:code=>openIncomingShareCode(code),
    onOpenInWeb:data=>{
      const text=data.pages.map(p=>p.text).join('\n\n');
      if(byId('scoreInput')){
        byId('scoreInput').value=text;
        window.detachScoreArchive?.();
        window.showTab?.('score');
        window.setScorePane?.('score');
        window.updateScore?.();
      }
    }
  });
  syncControls();
  (async()=>{
    let saved='';
    try{saved=localStorage.getItem(LIBRARY_VIEW_KEY)||''}catch{}
    if(saved==='import'||saved==='library'){await setLibraryView(saved==='library');return}
    const list=await allArchives().catch(()=>[]);
    await setLibraryView(list.length>0);
  })();
  scoreArchiveReady=restoreScoreArchive();
})();
// Modified by AI on 2026-12-29 09:54:00
