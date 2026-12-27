import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {readFile} from 'node:fs/promises';
import {chromium,webkit} from 'playwright-core';
import {PDFDocument} from 'pdf-lib';

const server=spawn(process.execPath,['scripts/serve.mjs','--port','0'],{stdio:['ignore','pipe','inherit']});
let browser;
try{
 let url;
 for await(const line of createInterface({input:server.stdout})){
  if(line.startsWith('Preview: ')){url=line.slice(9);break}
 }
 assert.ok(url);
 browser=process.env.BROWSER==='webkit'?await webkit.launch():await chromium.launch({channel:'chrome'});
 const page=await browser.newPage({viewport:{width:1280,height:800}});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.setDefaultTimeout(7500);
 const $=selector=>page.locator(selector);
 const click=selector=>$(selector).last().click();
 const action=name=>$('.cp-dialog:visible,#concertPanel').getByText(name,{exact:true}).last().click();
 const field=(label,value)=>$('.cp-dialog md-filled-text-field[data-aria-label="'+label+'"] input').fill(value);
 await page.goto(url+'#concert');
 const original=await $('#scoreInput').inputValue();
 await action('新建计划');await field('计划名称','演出测试');
 await $('.cp-dates input').first().fill('2027-01-12T19:30');
 await field('地点','音乐厅');await action('保存');
 await action('添加环节');await field('环节名称','开场');
 await $('.cp-input').fill('## 主持人\n请将手机调至**静音**。');
 await action('保存');
 const example='@title 排练\n@time 4/4\n1 2 3 4 |\n5 - - - |\n6 - - - |';
 const library=text=>page.evaluate(async text=>{
  await ScoreLibrary.putRecord(PdfWorkbenchCore.checkedRecord({id:'score-demo',title:'分谱',results:[{page:1,text}]}));
 },text);
 await library(example);
 await action('从谱库导入');await click('.cp-pick md-checkbox');await action('加入 1 曲');
 await click('[title="编辑曲目"]');
 await $('.cp-input').fill(example.replace('1 2','2 2'));
 const pdf=await PDFDocument.create();
 for(const width of [424,536])pdf.addPage([width,640]).drawText('Page '+width,{x:40,y:560});
 const files=[{name:'原谱.pdf',mimeType:'application/pdf',buffer:Buffer.from(await pdf.save())}];
 for(const color of ['green','red']){
  const png=await page.evaluate(color=>{
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
   ctx.fillStyle=color;ctx.fillRect(0,0,canvas.width,canvas.height);return canvas.toDataURL().split(',')[1];
  },color);
  files.push({name:color+'.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
 }
 await $('.cp-edit input[type=file]').setInputFiles(files);
 await $('.cp-edit .cp-page canvas').first().waitFor();
 await action('保存');await $('.cp-edit').waitFor({state:'detached'});
 await page.reload();
 await $('.cp-entry').nth(1).waitFor();
 assert.equal(await page.evaluate(async()=>(await ScoreLibrary.getRecord('score-demo')).results[0].text),example);
 await library(example.replace('6 -','7 -'));
 await click('.cp-entry [title="更多操作"]');await action('与谱库同步');await action('合并到排练副本');
 assert.equal(await $('.cp-merge textarea').inputValue(),example.replace('1 2','2 2').replace('6 -','7 -'));
 await action('保存合并结果');
 await action('排序');await click('.cp-entry [title="上移"]');await action('完成');
 assert.match(await $('.cp-entry').first().textContent(),/分谱/);
 for(const width of [900,390,320]){
  await page.setViewportSize({width,height:780});
  assert.ok(await page.evaluate(()=>[...document.querySelectorAll('body,.cp-main,.cp-items,.cp-hero')].every(el=>el.scrollWidth<=el.clientWidth+1)));
 }
 await action('演奏');await $('.cp-stage .cp-page canvas').first().waitFor();
 await click('.cp-tabs [title="red.png"]');await $('.cp-stage img').waitFor();
 await action('下一曲');await $('.cp-markdown strong').waitFor();
 await page.keyboard.press('ArrowLeft');await $('.cp-stage img').waitFor();
 await click('[title="显示设置"]');await $('.cp-toggles md-switch').first().click();await action('应用到本曲');
 await $('.cp-stage .staff-score svg').first().waitFor();
 await click('.cp-stage [title="关闭"]');
 assert.equal(await $('#scoreInput').inputValue(),original);
 await click('[title="导出整场 PDF"]');
 await $('.cp-export md-checkbox').nth(2).click();
 const download=page.waitForEvent('download',{timeout:20000});
 await click('.cp-export md-filled-button');
 const bytes=await readFile(await (await download).path());
 const result=await PDFDocument.load(bytes);
 assert.deepEqual(result.getPages().map(p=>Math.round(p.getWidth())),[595,424,536,842,595]);
 // Page count alone missed a blank off-screen capture. Decode the output and check actual ink.
 const samples=await page.evaluate(async base64=>{
  const {createPdfTask}=await import('./pdf-source.mjs');
  const task=await createPdfTask(new Blob([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))]));
  try{
   const pdf=await task.promise,results=[];
   for(let i=1;i<=pdf.numPages;i++){
    const page=await pdf.getPage(i),viewport=page.getViewport({scale:.75});
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    canvas.width=viewport.width;canvas.height=viewport.height;
    await page.render({canvasContext:ctx,viewport}).promise;
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
    let dark=0,red=0;
    for(let j=0;j<pixels.length;j+=4){
     if(pixels[j]<160)dark++;
     if(pixels[j]>220&&pixels[j+1]<50)red++;
    }
    results.push({dark,red});
   }
   return results;
  }finally{await task.destroy()}
 },bytes.toString('base64'));
 assert.ok(samples.every((s,i)=>i===3?s.red>1000:s.dark>40),JSON.stringify(samples));
 assert.deepEqual(errors,[]);
 console.log('PASS: independent rehearsal edits, merge, persistence, ordering, responsive navigation and mixed PDF page contents.');
}finally{await browser?.close();server.kill()}
// Modified by AI on 2026-12-27 19:08:23
