import {renderCue} from './concert-markdown.js';
import {scoreFor} from './concert-score.js';
import {filename,fileBlob} from './concert-data.js';
import {group,node,choice} from './concert-ui.js';

// Preview and capture use the same private notation, parts and print settings.
function printScore(item,marks){
 if(!marks)return scoreFor(item);
 const {staff,numbers,rests,beats,tuning,fingers}=marks;
 const score=scoreFor({...item,display:{...item.display,staff,numbers,rests,beats,tuning,fingers,hidden:[]}});
 if(marks.continuous)score.lines=Jianpu.continuousLines(score.lines);
 return score;
}
export function songPrintDialog(item,apply){
 const preset=item.print,initial=preset?.layout||item.display;
 const marks={};
 for(const key of ['staff','numbers','rests','beats','tuning','fingers','continuous']){
  marks[key]=!!(preset?.marks||item.display)[key];
 }
 const panel=group('print-score-options'),basics=group('print-basics'),flow=group('print-flow'),symbols=group('print-marks');
 panel.append(basics,flow,symbols);
 const notation=choice('记谱法',marks.staff?'staff':'jp',[['jp','简谱'],['staff','五线谱']],v=>{
  marks.staff=v==='staff';sync();
 });
 const label=node('label','pdf-field');label.append('记谱法',notation);basics.append(label);
 const controls={};
 for(const [key,title] of [['continuous','连续分页'],['rests','合并空小节'],['numbers','小节号'],['beats','节拍线'],['tuning','二胡定调'],['fingers','二胡弓指法']]){
  const wrap=node('label','pdf-switch',title),control=node('md-switch');
  controls[key]=control;control.selected=marks[key];
  if(key==='numbers')control.id='pdfMeasures';
  control.onchange=()=>marks[key]=control.selected;
  wrap.append(control);(['continuous','rests'].includes(key)?flow:symbols).append(wrap);
 }
 function sync(){
  for(const control of [controls.beats,controls.fingers])control.parentElement.hidden=control.disabled=marks.staff;
 }
 sync();
 const score=printScore(item,marks);
 const ids=preset?.ids??[...new Set(score.lines.filter(l=>l.kind==='music'&&!item.display.hidden?.includes(l.part)).map(l=>l.part||''))];
 openScorePrintPreview(()=>printScore(item,marks),panel,ids,initial,{
  title:item.title,apply:settings=>apply({...settings,marks:{...marks}})
 });
}


async function photo(blob){
 const url=URL.createObjectURL(blob),img=new Image(),canvas=document.createElement('canvas');
 try{
  img.src=url;await img.decode();
  const scale=Math.min(1,3508/Math.max(img.naturalWidth,img.naturalHeight));
  canvas.width=img.naturalWidth*scale;canvas.height=img.naturalHeight*scale;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  return await ImagePdf.jpeg(canvas,.97);
 }finally{URL.revokeObjectURL(url);canvas.width=canvas.height=0}
}

// Paginate the rendered document on line boundaries, including long paragraphs and lists.
async function cuePages(item,append){
 const {toCanvas}=await import('./vendor/score-export/capture.mjs');
 const page=document.createElement('div'),body=document.createElement('article'),title=document.createElement('h1');
 const wrap=document.createElement('div');
 wrap.style.cssText='position:fixed;left:-20000px;top:0;pointer-events:none';
 page.style.cssText='position:relative;width:794px;height:1123px;background:white;color:#151515;color-scheme:light;overflow:hidden';
 body.style.cssText='position:absolute;top:64px;left:64px;width:666px;font:21px/1.75 sans-serif;overflow-wrap:anywhere';
 const life=new AbortController();
 body.className='cp-cue-print';
 title.textContent=item.title;
 page.append(body);wrap.append(page);document.body.append(wrap);
 try{
  await renderCue(body,item,life.signal);
  body.prepend(title);
  const base=body.getBoundingClientRect().top,range=document.createRange();
  range.selectNodeContents(body);
  const rows=Array.from(range.getClientRects()).filter(r=>r.height>0&&r.height<90);
  const blocks=Array.from(body.querySelectorAll('img,tr,blockquote'),el=>el.getBoundingClientRect()).filter(r=>r.height<=990);
  let y=0;
  while(y<body.scrollHeight){
   let end=Math.min(body.scrollHeight,y+995);
   for(const r of blocks){
    const start=Math.floor(r.top-base);
    if(start>y&&start<end&&r.bottom-base>end)end=start;
   }
   const over=rows.filter(r=>r.top-base<end&&r.bottom-base>end&&r.top-base>y+850);
   if(over.length)end=Math.floor(Math.min(...over.map(r=>r.top-base)));
   body.style.top=64-y+'px';
   body.style.clipPath='inset('+y+'px 0 '+Math.max(0,body.scrollHeight-end)+'px 0)';
   const canvas=await toCanvas(page,{pixelRatio:2,skipFonts:true,backgroundColor:'#fff',style:{margin:'0'}});
   try{await append(await ImagePdf.jpeg(canvas,.97))}finally{canvas.width=canvas.height=0}
   y=end;
  }
 }finally{life.abort();wrap.remove()}
}

export async function exportPlan(plan,selected,progress,signal,viewName=''){
 const {PDFDocument}=await import('./vendor/concert/pdf.mjs');
 const pdf=await PDFDocument.create();
 const docTitle=viewName?`${plan.title} · ${viewName}`:plan.title;
 pdf.setTitle(docTitle);pdf.setCreator('笛调之间');
 function check(){if(signal.aborted)throw Error('已取消导出')}
 async function append(blob,fit=false){
  check();
  const image=await pdf.embedJpg(await blob.arrayBuffer());
  const wide=fit&&image.width>image.height;
  const page=pdf.addPage(wide?[841.89,595.28]:[595.28,841.89]);
  const {width:w,height:h}=page.getSize(),pad=fit?18:0;
  const {width,height}=image.scaleToFit(w-pad*2,h-pad*2);
  page.drawImage(image,{x:(w-width)/2,y:(h-height)/2,width,height});
 }
 for(const [i,{item,source}] of selected.entries()){
  check();progress((i+1)+' / '+selected.length+'　'+item.title+' · '+source.name);
  try{
   if(source.id==='text')await renderScorePrintPages(printScore(item,item.print?.marks),append,item.print);
   else if(source.id==='cue')await cuePages(item,append);
   else if(source.pdf){
    const original=await PDFDocument.load(await (await fileBlob(source)).arrayBuffer());
    if(!original.getPageCount())throw Error('空 PDF');
    const pages=await pdf.copyPages(original,original.getPageIndices());
    for(const page of pages)pdf.addPage(page);
   }else await append(await photo(await fileBlob(source)),true);
  }catch(e){throw Error(item.title+' · '+source.name+'：'+e.message)}
 }
 check();progress('正在合并 '+pdf.getPageCount()+' 页…');
 const bytes=await pdf.save();
 check();
 const outName=filename(viewName?`${plan.title} - ${viewName}`:plan.title)+'.pdf';
 const result=await Platform.saveBlob(new Blob([bytes],{type:'application/pdf'}),outName,'application/pdf');
 return result===false?0:pdf.getPageCount();
}
// Modified by AI on 2026-12-28 15:28:51
