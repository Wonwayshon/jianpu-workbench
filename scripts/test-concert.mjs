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
 await page.addInitScript(()=>{if(!localStorage.getItem('flute.webdav.v1'))localStorage.setItem('flute.webdav.v1',JSON.stringify({url:'https://dav.test/',user:'demo'}))});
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
 await field('地点','音乐厅');
 await field('新标签','民乐');await click('[title="添加标签"]');
 await field('新标签','春季');await action('保存');
 await action('添加环节');await field('环节名称','开场');await action('创建并编辑');
 const script=$('.cp-cue-editor textarea'),tabs=$('.cp-cue-tabs'),doc=$('.cp-markdown');
 const selectScript=part=>script.evaluate((el,part)=>{
  el.focus();const index=el.value.indexOf(part);el.setSelectionRange(index,index+part.length);
 },part);
 const format=label=>$('.cp-format [title="'+label+'"]').click();
 await tabs.locator('[label=对照]').click();
 await script.fill('主持人\n请将手机调至静音。\n灯光渐亮\n主持人上场');
 await selectScript('主持人');
 await $('.cp-type').click();
 await $('.cp-style-menu [data-style=h2]').click();
 await doc.locator('h2').waitFor();
 await page.waitForFunction(()=>document.activeElement===document.querySelector('.cp-cue-editor textarea'));
 await selectScript('静音');await format('加粗');
 assert.equal(await doc.locator('strong').textContent(),'静音');
 await selectScript('灯光渐亮\n主持人上场');
 await format('项目符号');await doc.locator('ul li').last().waitFor();
 assert.equal(await doc.locator('ul li').count(),2);
 await format('编号列表');
 assert.match(await script.inputValue(),/1\. 灯光渐亮\n2\. 主持人上场$/);
 await script.press('ArrowRight');await script.press('Enter');
 assert.ok((await script.inputValue()).endsWith('\n3. '));
 await script.press('Enter');
 assert.ok((await script.inputValue()).endsWith('主持人上场\n'));
 assert.ok(await tabs.isVisible());
 for(const width of [320,820]){
  await page.setViewportSize({width,height:740});
  await selectScript('灯光渐亮');
  await tabs.locator('[label="预览"]').click();
  assert.equal(await script.isVisible(),false);
  assert.ok(await doc.isVisible());
  assert.equal(await doc.locator('ol li').count(),2);
  await tabs.locator('[label="编辑"]').click();
  assert.equal(await doc.isVisible(),false);
  assert.equal(await script.evaluate(el=>el.value.slice(el.selectionStart,el.selectionEnd)),'灯光渐亮');
 }
 await page.setViewportSize({width:1280,height:800});
 await tabs.locator('[label=对照]').click();
 assert.ok(await script.isVisible()&&await doc.isVisible());
 const menu=$('.cp-insert-menu');
 await script.evaluate(el=>{el.focus();el.setSelectionRange(el.value.length,el.value.length)});
 await script.press('/');
 await menu.getByText('待办清单').click();
 await page.keyboard.insertText('话筒确认');
 await doc.locator('md-checkbox').click();
 assert.match(await script.inputValue(),/- \[x\] 话筒确认/);
 await script.evaluate(el=>{el.focus();el.setSelectionRange(el.value.length,el.value.length)});
 await $('.cp-add-block').click();await menu.getByText('表格').click();
 await $('dialog[aria-label=插入表格] md-filled-button').click();
 await doc.locator('table').waitFor();
 assert.equal(await doc.locator('th').count(),3);
 await script.evaluate(el=>el.setSelectionRange(el.value.length,el.value.length));
 const png=await page.evaluate(()=>{
  const c=document.createElement('canvas'),ctx=c.getContext('2d');
  c.width=128;c.height=40;ctx.fillStyle='red';ctx.fillRect(0,0,c.width,c.height);
  return c.toDataURL().split(',')[1];
 });
 await $('.cp-writing input[type=file]').setInputFiles({name:'走位.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
 await doc.locator('img').waitFor();
 await $('.cp-add-block').click();await menu.getByText('高亮提示').click();
 await $('.cp-notice-picker').getByText('重要',{exact:true}).click();
 await page.keyboard.insertText('等舞监手势');
 await doc.locator('[data-notice=IMPORTANT]').getByText('等舞监手势').waitFor();
 assert.ok(await doc.locator('.cp-notice').evaluate(block=>{
  const center=el=>{const rect=el.getBoundingClientRect();return rect.top+rect.height/2};
  const line=center(block.querySelector('p'));
  return [...block.querySelectorAll('.cp-notice-title,svg')].every(el=>Math.abs(center(el)-line)<1);
 }),'notice icon, title and text align');
 await action('保存');
 const example='@title 排练\n@time 4/4\n1 2 3 4 |\n5 - - - |\n6 - - - |';
 const library=text=>page.evaluate(async text=>{
  await ScoreLibrary.putRecord(PdfWorkbenchCore.checkedRecord({id:'score-demo',title:'分谱',results:[{page:1,text}]}));
 },text);
 await library(example);
 await action('添加曲目');await action('从谱库选择');
 const songSearch=$('.cp-dialog md-filled-text-field input');
 await songSearch.focus();
 const nav=$('nav[aria-label="工具"]');
 for(const width of [1120,600,390]){
  await page.setViewportSize({width,height:410});
  await page.waitForFunction(()=>document.body.classList.contains('keyboard-open'));
  assert.equal(await nav.isVisible(),width>=600,'navigation with keyboard at '+width);
 }
 await page.setViewportSize({width:1280,height:800});
 await page.waitForFunction(()=>!document.body.classList.contains('keyboard-open'));
 await click('.cp-pick md-checkbox');await action('加入 1 曲');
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
 for(const width of [900,390,371,320]){
  await page.setViewportSize({width,height:780});
  await page.waitForFunction(()=>{
   const bar=document.querySelector('.cp-setlist-bar'),title=bar?.querySelector('strong'),tools=bar?.querySelector('.cp-tools');
   const noOverlap=!title||!tools||title.getBoundingClientRect().bottom<=tools.getBoundingClientRect().top+1||title.getBoundingClientRect().right<=tools.getBoundingClientRect().left+1;
   return noOverlap&&[...document.querySelectorAll('body,.cp-main,.cp-items,.cp-hero,.cp-setlist-bar')].every(el=>el.scrollWidth<=el.clientWidth+1);
  });
 }
 await action('开始演出');await $('.cp-stage .cp-page canvas').first().waitFor();
 const closeStage=async()=>{await click('.cp-stage [title="关闭"]');await $('md-dialog[open] md-filled-button').click()};
 const mode=label=>click('.cp-stage .reader-mode [label="'+label+'"]');
 await mode('翻页');
 const pedal=enabled=>page.evaluate(enabled=>{
  prefPageTurner.selected=enabled;prefPageTurner.dispatchEvent(new Event('change'));
 },enabled);
 await pedal(true);
 await page.keyboard.press('ArrowRight');
 await $('.cp-stage [data-page="2"] canvas').waitFor();
 await page.keyboard.press('ArrowRight');
 assert.equal(await $('.cp-stage .viewer-nav small').textContent(),'2 / 2','pedals stop at the last PDF page');
 await page.keyboard.press('ArrowLeft');
 await $('.cp-stage [data-page="1"] canvas').waitFor();
 await page.keyboard.press('Space');
 await $('.cp-stage [data-page="2"] canvas').waitFor();
 await pedal(false);
 assert.equal(await $('.cp-stage .cp-page:visible').count(),1);
 // Switch to next song and back: page 2 position is preserved within this stage session.
 await action('下一曲');await $('.cp-markdown strong').waitFor();
 await action('上一曲');await $('.cp-stage [data-page="2"] canvas').waitFor();
 assert.equal(await $('.cp-stage .viewer-nav small').textContent(),'2 / 2');
 // Cancelling exit confirmation keeps stage open and retains current page.
 await click('.cp-stage [title="关闭"]');
 await $('md-dialog[open] md-text-button').click();
 assert.equal(await $('.cp-stage .viewer-nav small').textContent(),'2 / 2');
 // Landscape two-page spread shows both PDF pages side by side.
 await page.setViewportSize({width:1280,height:800});
 await mode('双页');
 await $('.cp-stage .cp-files.cp-spread').waitFor();
 assert.equal(await $('.cp-stage .cp-page:visible').count(),2);
 assert.equal(await $('.cp-stage .viewer-nav small').textContent(),'1–2 / 2');
 await page.setViewportSize({width:320,height:780});
 await mode('滚动');await $('.cp-stage [data-page="1"]').waitFor();
 await mode('翻页');
 const imageReady=async (name,number)=>{
  await $('.cp-stage img[alt="'+name+'.png"]').waitFor();
  await page.waitForFunction(n=>document.querySelector('.cp-stage .viewer-nav small').textContent===n+' / 2',number);
 };
 const selectSource=async (label,current)=>{
  const trigger=$('.cp-stage .cp-source-btn');
  assert.ok(await trigger.evaluate(el=>el.offsetWidth>=64&&el.getBoundingClientRect().right<=innerWidth));
  await trigger.click();
  const menu=$('.cp-source-menu');
  assert.equal(await menu.locator('.cp-listing').count(),4);
  assert.ok((await menu.locator('.cp-current-source').textContent()).includes(current));
  await menu.getByText(label,{exact:true}).click();
  await menu.waitFor({state:'detached'});
 };
 await selectSource('谱文 · 简谱','原谱.pdf');
 await $('.cp-stage .jp-score').waitFor();
 await selectSource('red.png','谱文 · 简谱');await imageReady('red',2);
 await pedal(true);
 await page.keyboard.press('ArrowLeft');await imageReady('green',1);
 await page.keyboard.press('ArrowRight');await imageReady('red',2);
 await pedal(false);
 await click('.cp-stage [title="上一页"]');await imageReady('green',1);
 await selectSource('原谱.pdf','green.png');
 await $('.cp-stage .cp-page canvas').first().waitFor();
 await mode('滚动');
 await selectSource('green.png','原谱.pdf');
 await $('.cp-stage img[alt="green.png"]').waitFor();
 await action('下一曲');await $('.cp-markdown strong').waitFor();
 await doc.locator('img').waitFor();
 assert.equal(await doc.locator('md-checkbox').evaluate(el=>el.checked),true);
 assert.equal(await doc.locator('tbody tr').count(),2);
 assert.equal(await doc.locator('.cp-notice-title').textContent(),'重要');
 await page.keyboard.press('ArrowLeft');await $('.cp-stage img').waitFor();
 await click('[title="显示设置"]');await $('.cp-toggles md-switch').first().click();await action('应用到本曲');
 await $('.cp-stage .staff-score svg').first().waitFor();
 await closeStage();
 assert.equal(await $('#scoreInput').inputValue(),original);
 await click('[title="导出整场 PDF"]');
 const openPrint=async i=>{
  await $('.cp-export [aria-label^="排版 · "]').nth(i).click();
  await $('.score-print-dialog [data-save]:not([disabled])').waitFor();
 };
 const setGap=async value=>{
  await $('.score-print-dialog .print-flow md-slider').evaluate((el,value)=>{
   el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));
  },value);
  await click('.score-print-dialog [data-save]');
  await $('.score-print-dialog').waitFor({state:'detached'});
 };
 await openPrint(0);await setGap(26);
 await openPrint(0);
 const readGap=()=>$('.score-print-dialog .print-flow md-slider').evaluate(el=>el.value);
 assert.equal(await readGap(),26);
 await click('.score-print-dialog [data-close]');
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
 assert.ok(samples.at(-1).red>100,'cue image missing from exported PDF');
 assert.deepEqual(errors,[]);
 console.log('PASS: independent rehearsal edits, merge, persistence, ordering, responsive navigation and mixed PDF page contents.');
 // Two isolated browser profiles share one in-memory DAV server, never a user's account.
 const remote=new Map(),calls=[];
 let seq=0,corrupt=false,stale=false;
 const second=await browser.newPage({viewport:{width:360,height:780},colorScheme:'dark'});
 await second.addInitScript(()=>{if(!localStorage.getItem('flute.webdav.v1'))localStorage.setItem('flute.webdav.v1',JSON.stringify({url:'https://dav.test/',user:'demo'}))});
 second.setDefaultTimeout(7500);
 second.on('pageerror',e=>errors.push(e.message));
 await second.goto(url+'#concert');
 await second.locator('#concertPanel .cp-empty').waitFor();
 for(const device of [page,second]){
  // WebKit's request inspector omits Blob bodies. Expose the identical bytes to the test route.
  if(process.env.BROWSER==='webkit')await device.evaluate(()=>{
   const send=window.fetch;
   window.fetch=async (url,options)=>send(url,String(url).startsWith('https://dav.test/')&&options?.body instanceof Blob?
    {...options,body:await options.body.arrayBuffer()}:options);
  });
  await device.route('https://dav.test/**',async route=>{
   const req=route.request(),path=new URL(req.url()).pathname,method=req.method();
   const headers={'access-control-allow-origin':'*','access-control-expose-headers':'etag',
    'access-control-allow-headers':'authorization, content-type, if-match, if-none-match',
    'access-control-allow-methods':'GET, PUT, DELETE, MKCOL'};
   const reply=(status,body='')=>route.fulfill({status,headers,body});
   if(method==='OPTIONS')return reply(200);
   calls.push(method+' '+path);
   const old=remote.get(path);
   if(method==='MKCOL')return reply(201);
   if(method==='GET'){
    if(!old)return reply(404);
    headers.etag=old.etag;
    return reply(200,corrupt&&path.endsWith('.bin')&&--corrupt===0?'damaged':old.data);
   }
   if(method==='DELETE'){remote.delete(path);return reply(200)}
   if(method==='PUT'){
    const match=req.headers()['if-match'];
    if(match&&match!==old?.etag||old&&req.headers()['if-none-match']==='*'||
     stale&&path.endsWith('/concerts/manifest.json'))return reply(412);
    remote.set(path,{etag:'"'+(++seq)+'"',data:req.postDataBuffer()});
    return reply(201);
   }
   return reply(400);
  });
  await device.evaluate(async()=>{
   await ScoreLibrary.saveDavConfigAsync({url:'https://dav.test/',user:'demo',pass:'test-only',folder:'shared'});
  });
 }
 const sync=device=>device.evaluate(async()=>(await ScoreLibrary.sync()).concerts);
 const readPlans=device=>device.evaluate(async()=>{
  const {plans,fileBlob,filesOf}=await import('./concert-data.js');
  return Promise.all((await plans()).map(async p=>({
   name:p.title,notes:p.notes,tags:p.tags,start:p.start,place:p.place,items:p.items.map(({files,...item})=>item),
   files:await Promise.all(filesOf(p).map(async f=>[f.name,(await fileBlob(f)).size]))
  })));
 });
 const edit=(device,notes)=>device.evaluate(async notes=>{
  const {plans,savePlan}=await import('./concert-data.js');
  const [p]=await plans();
  await savePlan({...p,notes});
 },notes);
 await page.evaluate(async()=>{
  const {plans,savePlan,attachment}=await import('./concert-data.js');
  const [plan]=await plans(),files=plan.items[0].files;
  files[0]={...attachment(new File(['ink'],'批注.pdf',{type:'application/pdf'})),id:files[0].id,original:files[0]};
  await savePlan(plan);
 });
 assert.equal((await sync(page)).up,1);
 const originalPlan=await readPlans(page);
 assert.equal(originalPlan[0].files.length,5);
 assert.deepEqual(originalPlan[0].tags,['民乐','春季']);
 assert.equal(originalPlan[0].items[0].print.layout.gap,26);
 assert.equal(originalPlan[0].items[0].display.gap,undefined);
 corrupt=3;
 await assert.rejects(sync(second),/校验失败/);
 assert.deepEqual(await readPlans(second),[]);
 const fileCount=device=>device.evaluate(()=>new Promise((resolve,reject)=>{
  const open=indexedDB.open('flute-concerts');
  open.onsuccess=()=>{
   const count=open.result.transaction('files').objectStore('files').count();
   count.onsuccess=()=>{open.result.close();resolve(count.result)};
   count.onerror=()=>reject(count.error);
  };
 }));
 assert.equal(await fileCount(second),0,'failed downloads must discard staged files');
 corrupt=false;
 assert.equal((await sync(second)).down,1);
 await second.locator('.cp-plans').getByText('演出测试',{exact:true}).click();
 await second.locator('.cp-entry').nth(1).waitFor();
 assert.deepEqual(await readPlans(second),originalPlan);
 calls.length=0;
 await edit(second,'新版备注');
 stale=true;
 await assert.rejects(sync(second),/重新同步/);
 stale=false;
 assert.equal((await sync(second)).up,1);
 assert.equal((await sync(page)).down,1);
 assert.equal((await readPlans(page))[0].notes,'新版备注');
 assert.ok(!calls.some(path=>path.endsWith('.bin')),'metadata-only edits must not transfer attachments');
 await edit(page,'甲');await edit(second,'乙');
 await sync(page);
 assert.equal((await sync(second)).conflicts,1);
 await sync(page);
 for(const device of [page,second]){
  const list=await readPlans(device);
  assert.deepEqual(list.map(p=>p.notes).sort(),['乙','甲']);
  assert.ok(list.some(p=>p.name.endsWith('冲突副本')));
  for(const p of list)assert.deepEqual(p.files,originalPlan[0].files);
 }
 await second.evaluate(async()=>{
  const {plans,savePlan}=await import('./concert-data.js');
  await savePlan((await plans()).find(p=>p.notes==='乙'),true);
 });
 assert.equal((await sync(second)).removed,1);
 assert.equal((await sync(page)).removed,1);
 const remaining=await readPlans(page);
 assert.equal(remaining.length,1);
 assert.deepEqual(remaining[0].files,originalPlan[0].files);
 assert.equal(await fileCount(page),5);
 await edit(second,'另一端已修改');
 await page.evaluate(async()=>{
  const {plans,savePlan}=await import('./concert-data.js');
  await savePlan((await plans())[0],true);
 });
 await sync(page);
 assert.equal((await sync(second)).conflicts,1);
 await sync(page);
 assert.equal((await readPlans(page))[0].notes,'另一端已修改');
 calls.length=0;
 await second.evaluate(()=>document.getElementById('settingsDav').click());
 await second.locator('#davConcerts').click();
 assert.equal(await second.evaluate(()=>ScoreLibrary.davConfig().concerts),false);
 assert.equal(await sync(second),undefined);
 assert.ok(!calls.some(path=>path.includes('concerts/')));
 await second.locator('#davConcerts').click();
 await second.evaluate(()=>{
  for(const [id,value] of Object.entries({davUrl:'https://dav.test/',davUser:'demo',davPass:'test-only',davFolder:'shared'})){
   document.getElementById(id).value=value;
  }
 });
 await second.locator('#davSync').click();
 await second.locator('#davStatus').filter({hasText:'同步完成'}).waitFor();
 assert.match(await second.locator('#davStatus').textContent(),/演出计划上传 0、下载 0、删除 0/);
 assert.ok(await second.locator('#davPanel').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 assert.deepEqual(errors,[]);
 await page.reload();
 await $('.cp-results .cp-listing').first().waitFor();
 const search=$('#concertSearch input');
 await search.fill('音乐厅 分谱');
 assert.equal(await $('.cp-results .cp-listing').count(),1);
 assert.equal(await page.evaluate(()=>document.activeElement.id),'concertSearch');
 await search.fill('不存在');await action('清空筛选');
 await click('[title="按演出时间筛选"]');
 await $('.cp-time-dialog').getByText('时间待定',{exact:true}).click();
 assert.equal(await $('.cp-results .cp-listing').count(),0);
 await click('[title="按演出时间筛选"]');
 const dates=$('.cp-time-dialog input[type=date]');
 await dates.first().fill('2027-01-13');await dates.last().fill('2027-01-12');
 await action('应用日期');await $('.cp-time-dialog .error').waitFor();
 await dates.first().fill('2027-01-12');await action('应用日期');
 await click('.cp-results .cp-listing');
 await action('添加曲目');await action('新建曲目');await field('曲名','长谱');
 await $('.cp-input').fill('@title 长谱\n'+('1 2 3 4 | 5 6 7 1 |\n').repeat(65));
 await action('保存');await $('.cp-edit').waitFor({state:'detached'});
 await click('.cp-entry .cp-listing');
 await mode('翻页');await click('.cp-stage [title="下一页"]');
 await mode('滚动');
 assert.ok(await $('.cp-stage .cp-view').evaluate(el=>el.scrollTop>0),'remember numbered page');
 await closeStage();
 await click('[title="导出整场 PDF"]');
 await openPrint(1);assert.notEqual(await readGap(),26);await setGap(8);
 await openPrint(0);assert.equal(await readGap(),26);
 await click('.score-print-dialog [data-close]');await click('.cp-export [title="关闭"]');
 await click('[title="全部计划"]');await click('[title="清除时间筛选"]');
 await action('新建计划');await field('计划名称','另一场');
 await $('.cp-tag-editor md-filter-chip').first().click();await action('保存');
 await click('[title="全部计划"]');
 const filters=$('.cp-tag-filter md-filter-chip');
 await filters.first().click();assert.equal(await $('.cp-results .cp-listing').count(),2);
 await filters.last().click();assert.equal(await $('.cp-results .cp-listing').count(),1);
 const touch=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:390,height:720}});
 await touch.addInitScript(()=>{if(!localStorage.getItem('flute.webdav.v1'))localStorage.setItem('flute.webdav.v1',JSON.stringify({url:'https://dav.test/',user:'demo'}))});
 touch.setDefaultTimeout(6000);
 touch.on('pageerror',e=>errors.push(e.message));
 await touch.goto(url+'#concert');
 await touch.evaluate(async()=>{
  const {editItem}=await import('./concert-stage.js');
  editItem({kind:'cue',title:'演练',text:'开场',files:[],settings:{},display:{}},()=>{});
 });
 const body=touch.locator('textarea.cp-input');
 await body.tap();
 await touch.locator('.cp-type').tap();
 await touch.locator('.cp-style-menu [data-style=h3]').tap();
 assert.equal(await body.inputValue(),'### 开场');
 for(const width of [320,1180,390]){
  await touch.setViewportSize({width,height:430});
  await touch.waitForFunction(width=>{
   const segments=document.querySelector('.cp-cue-tabs');
   return segments.childElementCount===(width>900?3:2)&&parseFloat(getComputedStyle(segments.lastElementChild).borderTopRightRadius)>=20;
  },width);
  const bounds=await touch.locator('.cp-cue-tools').boundingBox();
  assert.ok(bounds.height<=58&&bounds.y+bounds.height<=431,'single-row touch toolbar at '+width);
 }
 await touch.locator('.cp-cue-tools [title=插入内容]').tap();
 await touch.locator('.cp-insert-menu').getByText('环节模板').tap();
 await touch.getByText('换场检查',{exact:true}).tap();
 assert.match(await body.inputValue(),/调整座椅/);
 await touch.close();

 // Multi-instrument view profiles: independent per-song display & print overrides, shared setlist, stage switcher & export.
 const vp=await browser.newPage({viewport:{width:1280,height:800}});
 await vp.addInitScript(()=>{if(!localStorage.getItem('flute.webdav.v1'))localStorage.setItem('flute.webdav.v1',JSON.stringify({url:'https://dav.test/',user:'demo'}))});
 vp.setDefaultTimeout(7500);
 vp.on('pageerror',e=>errors.push(e.message));
 await vp.goto(url+'#concert');
 await vp.locator('#concertPanel').getByText('新建计划',{exact:true}).last().click();
 await vp.locator('.cp-dialog md-filled-text-field[data-aria-label="计划名称"] input').fill('合奏视角测试');
 await vp.locator('.cp-dialog').getByText('保存',{exact:true}).last().click();
 await vp.locator('#concertPanel').getByText('添加曲目',{exact:true}).last().click();
 await vp.locator('.cp-dialog').getByText('新建曲目',{exact:true}).last().click();
 await vp.locator('.cp-dialog md-filled-text-field[data-aria-label="曲名"] input').fill('合奏曲');
 await vp.locator('.cp-dialog textarea.cp-input').fill('@title 合奏曲\n@key 1=F\n@time 4/4\n@part 笛 · 竹笛\n@part 胡 · 二胡\n@part 琵 · 琵琶\n[笛] 1 2 3 5 |\n[胡] 6, 1 2 3 |\n[琵] 1 0 5 0 |');
 await vp.locator('.cp-dialog').getByText('保存',{exact:true}).last().click();
 await vp.locator('.cp-edit').waitFor({state:'detached'});
 // Create 二胡 view: show 笛+胡, highlight 胡
 await vp.locator('.cp-add-view').click();
 await vp.locator('.cp-dialog md-filled-text-field[data-aria-label="视角名称"] input').fill('二胡');
 await vp.locator('.cp-dialog').getByText('保存',{exact:true}).last().click();
 await vp.locator('.cp-entry [title="显示设置"]').first().click();
 await vp.locator('.cp-part-item',{hasText:'琵'}).click();
 await vp.locator('.cp-hl-grid md-filter-chip',{hasText:'胡'}).click();
 await vp.locator('.cp-dialog').getByText('应用到本曲',{exact:true}).last().click();
 // Create 竹笛 view (fresh): show 笛+琵, highlight 笛
 await vp.locator('.cp-add-view').click();
 await vp.locator('.cp-dialog md-filled-text-field[data-aria-label="视角名称"] input').fill('竹笛');
 await vp.locator('.cp-view-source').evaluate(el=>{el.value='__none__';el.dispatchEvent(new Event('change',{bubbles:true}))});
 await vp.locator('.cp-dialog').getByText('保存',{exact:true}).last().click();
 await vp.locator('.cp-entry [title="显示设置"]').first().click();
 await vp.locator('.cp-part-item',{hasText:'胡'}).click();
 await vp.locator('.cp-hl-grid md-filter-chip',{hasText:'笛'}).click();
 await vp.locator('.cp-dialog').getByText('应用到本曲',{exact:true}).last().click();
 // Verify stage renders 竹笛 (竹笛+琵琶) and switches live to 二胡 (竹笛+二胡)
 await vp.locator('#concertPanel').getByText('开始演出',{exact:true}).last().click();
 await vp.locator('.cp-stage .jp-score').waitFor();
 const diziText=await vp.locator('.cp-stage .jp-score').textContent();
 assert.ok(diziText.includes('竹笛')&&diziText.includes('琵琶')&&!diziText.includes('二胡'),'竹笛 view hides 二胡');
 await vp.locator('.cp-stage-view').evaluate(el=>{el.value=el.options[1].value;el.dispatchEvent(new Event('change',{bubbles:true}))});
 await vp.waitForFunction(()=>document.querySelector('.cp-stage .jp-score')?.textContent?.includes('二胡'));
 const erhuText=await vp.locator('.cp-stage .jp-score').textContent();
 assert.ok(erhuText.includes('竹笛')&&erhuText.includes('二胡')&&!erhuText.includes('琵琶'),'二胡 view hides 琵琶');
 await vp.locator('.cp-stage [title="关闭"]').click();
 await vp.locator('md-dialog[open] md-filled-button, md-dialog[open] md-filled-tonal-button').first().click();
 // Verify export dialog exposes view chips and 导出全部视角
 await vp.locator('#concertPanel').getByText('导出 PDF',{exact:true}).last().click();
 assert.equal(await vp.locator('.cp-export-views md-filter-chip').count(),3);
 assert.equal(await vp.locator('.cp-export').getByText('导出全部视角',{exact:true}).count(),1);
 await vp.locator('.cp-export [title="关闭"]').click();
 // Simulate unexpected app close during stage -> reload -> quick recovery prompt restores stage & view
 await vp.locator('#concertPanel').getByText('开始演出',{exact:true}).last().click();
 await vp.locator('.cp-stage .jp-score').waitFor();
 await vp.reload();
 await vp.locator('md-dialog[open]').getByText('恢复上次演出？').waitFor();
 await vp.locator('md-dialog[open] md-filled-button, md-dialog[open] md-filled-tonal-button').first().click();
 await vp.locator('.cp-stage .jp-score').waitFor();
 await vp.locator('.cp-stage [title="关闭"]').click();
 await vp.locator('md-dialog[open] md-filled-button, md-dialog[open] md-filled-tonal-button').first().click();
 await vp.locator('.cp-stage').waitFor({state:'hidden'});
 // After explicit exit, reloading must NOT prompt again
 await vp.reload();
 await vp.waitForTimeout(450);
 assert.equal(await vp.locator('md-dialog[open]').count(),0);
 await vp.close();

 assert.deepEqual(errors,[]);
 console.log('PASS: tags, dates, score creation, reading modes, multi-instrument views and independent PDF presets.');
 console.log('PASS: WebDAV device restore, original and annotated files, malformed bytes, retry, incremental transfer, conflicts, deletion, scope switch.');
}finally{await browser?.close();server.kill()}
// Modified by AI on 2026-12-31 21:59:03
