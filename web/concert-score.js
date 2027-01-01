import {fileBlob} from './concert-data.js';

export function sources(item){
 if(item.kind==='cue')return [{id:'cue',name:'环节文稿'}];
 const files=item.files.slice();
 if(item.text.trim())files.unshift({id:'text',name:item.display.staff?'五线谱':'简谱'});
 return files;
}

// Never take key, octave, display or rendering state from the separate editor.
export function scoreFor(item){
 const {settings:s,display:d}=item;
 const key=Number(s.key||0),spelling=s.spelling||'auto';
 const flat=spelling==='flat'||(spelling==='auto'&&[1,3,5,8,10].includes(key));
 const data=convertScore(item.text,key,Number(s.octave||4),Number(s.shift||0),flat,spelling);
 if(!data.hasMusic)throw Error('尚未读到音符，请检查谱文。');
 const edition=d.edition||'classic',parts=data.source.parts;
 const hidden=new Set(d.hidden);
 const full=d.staff?data.lines:data.source.lines;
 const lines=full.filter(l=>l.kind!=='music'||!hidden.has(l.part));
 if(!lines.some(l=>l.kind==='music'))throw Error('请在显示中至少选择一个声部。');
 const options={partNames:parts.filter(p=>!hidden.has(p.id)),reflowPreview:d.flow!==false,
  engraving:{...Jianpu.editions[edition],edition,names:d.names!==false,rules:d.rules!==false},
  measureEvery:d.numbers?Math.max(1,Math.min(100,Math.floor(Number(d.interval)||4))):0,mergeRests:!!d.rests,openingTempos:new Set()};
 const layout=d.concertLayout;
 if(layout){
  const e=options.engraving;
  options.reflowFont=layout.size*(e.jianpuScale||1)+'px';
  e.ruleStyle=layout.ruleStyle;
  e.systemSep+=layout.gap-e.gap;e.gap=layout.gap;
  e.staffScale*=layout.size/24;
  e.stroke+=(layout.weights.size-100)/100;
  e.typography=layout;
 }
 for(const line of lines){
  if(line.kind==='music')break;
  if(line.name==='tempo')options.openingTempos.add(line);
 }
 if(Array.isArray(d.highlights)&&d.highlights.length){
  const activeSet=new Set(d.highlights),colors=new Map();
  parts.forEach((part,idx)=>{
   if(!hidden.has(part.id)&&activeSet.has(part.id)){
    const role=window.AppTheme?.partHighlight?AppTheme.partHighlight(idx):{surface:`hsl(${((210+idx*137.508)%360).toFixed(2)} 42% 52%)`};
    colors.set(part.id,role.surface);
   }
  });
  if(colors.size){options.partHighlights=colors;options.highlightOnly=!!d.highlightOnly}
 }
 if(d.repeats)options.repeatMarks=Jianpu.repeatHighlights(full);
 if(d.rests||d.numbers)options.measureNumbers=Jianpu.numberMeasures(lines);
 if(d.beats&&!d.staff)options.beatGuides=Jianpu.beatGuides(lines);
 if(d.tuning||d.fingers){
  const key=lines.find(l=>l.kind==='music').keyPc??0;
  const customTuning=typeof d.erhuTuning==='string'&&d.erhuTuning&&d.erhuTuning!=='auto'?d.erhuTuning.split(',').map(Number):null;
  const tuning=customTuning?.length===2&&customTuning.every(Number.isFinite)?customTuning:ErhuFingering.autoTuning(key);
  if(d.tuning)options.erhuKey=pc=>'（'+ErhuFingering.stringDegrees(tuning,pc).join('，')+'）';
  if(d.fingers&&!d.staff){
   const map=new Map();
   const erhu=Array.isArray(d.erhuParts)&&d.erhuParts.length?d.erhuParts:parts.filter(p=>/二胡/.test(p.name)).map(p=>p.id);
   for(const id of new Set(lines.filter(l=>l.kind==='music').map(l=>l.part))){
    if(erhu.length&&!erhu.includes(id))continue;
    const part=lines.filter(l=>l.kind!=='music'||l.part===id);
    const res=ErhuFingering.annotate(part,{tuning,keyOf:t=>t.keyPc??key,respectManual:true});
    for(const [token,hint] of res.map)map.set(token,hint);
   }
   options.annotations=ErhuFingering.applyOverrides(lines,map);options.label=ErhuFingering.label;
  }
 }
 return {lines,options,parts,kind:d.staff?'staff':'jianpu',keyLabel:data.keyLabel};
}

export function styleScore(host,{engraving},kind){
 const layout=engraving.typography;
 if(!layout)return;
 host.classList.add('cp-typography');
 if(kind==='jianpu')host.style.fontSize=layout.size*(engraving.jianpuScale||1)+'px';
 host.dataset.edition=engraving.edition;
 host.dataset.ruleStyle=engraving.rules?layout.ruleStyle:'none';
 applyScoreTypography(host,kind,{...layout,edition:engraving.edition});
}

export async function drawScore(host,item){
 const score=scoreFor(item);
 styleScore(host,score.options,score.kind);
 if(score.kind==='staff')await Staff.render(host,score.lines,{...score.options,keyLabel:score.keyLabel,shouldRender:()=>host.isConnected});
 else Jianpu.render(host,score.lines,score.options);
}

// Render only nearby pages. Long source PDFs should not allocate a full-resolution canvas per page.
export async function showFile(host,file,signal){
 const blob=await fileBlob(file);
 if(signal.aborted)return;
 if(!file.pdf){
  const img=new Image(),url=URL.createObjectURL(blob);
  signal.addEventListener('abort',()=>URL.revokeObjectURL(url),{once:true});
  img.alt=file.name;img.src=url;host.append(img);
  await img.decode();return;
 }
 const {createPdfTask}=await import('./pdf-source.mjs');
 const task=await createPdfTask(blob);
 if(signal.aborted){await task.destroy();return}
 let observer;
 signal.addEventListener('abort',()=>{observer?.disconnect();task.destroy().catch(()=>{})},{once:true});
 const pdf=await SecurityLimits.timed(task.promise);
 if(signal.aborted)return;
 const first=await pdf.getPage(1),size=first.getViewport({scale:1});
 if(signal.aborted)return;
 const jobs=new Map();
 observer=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries){
   if(!isIntersecting){
    jobs.get(target)?.cancel?.();jobs.delete(target);target.replaceChildren();continue;
   }
   if(jobs.has(target))continue;
   const job={};jobs.set(target,job);
   const active=()=>!signal.aborted&&jobs.get(target)===job;
   (async()=>{
    const page=await pdf.getPage(Number(target.dataset.page));
    if(!active())return;
    const {width,height}=page.getViewport({scale:1});
    target.style.setProperty("--ratio",width/height);
    target.style.aspectRatio=width+' / '+height;
    const scale=Math.min(3,Math.sqrt(6000000/(width*height)),4096/Math.max(width,height),Math.max(1200,target.clientWidth*2)/width);
    const viewport=page.getViewport({scale}),canvas=document.createElement('canvas');
    canvas.width=viewport.width;canvas.height=viewport.height;
    const work=page.render({canvasContext:canvas.getContext('2d'),viewport});
    job.cancel=()=>work.cancel();
    await work.promise;
    if(active())target.replaceChildren(canvas);
   })().catch(e=>{if(active())target.textContent='第 '+target.dataset.page+' 页无法显示 · '+e.message});
  }
 },{root:host.parentElement,rootMargin:'100% 0px'});
 for(let i=1;i<=pdf.numPages;i++){
  const page=document.createElement('div');page.dataset.page=i;page.style.aspectRatio=size.width+' / '+size.height;
  page.style.setProperty('--ratio',size.width/size.height);
  page.className='cp-page';page.setAttribute('aria-label','第 '+i+' 页');host.append(page);observer.observe(page);
 }
}
// Modified by AI on 2027-01-01 11:55:21
