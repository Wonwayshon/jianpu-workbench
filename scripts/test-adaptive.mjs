import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {chromium, webkit} from 'playwright-core';

const preview = spawn(process.execPath, ['scripts/serve.mjs', '--port', '0'], {stdio:['ignore', 'pipe', 'inherit']});
let browser;
try {
  let url;
  for await (const line of createInterface({input:preview.stdout})) {
    url = line.match(/^Preview: (http:\/\/\S+)/)?.[1];
    if (url) break;
  }
  assert.ok(url, 'Preview server failed to start');
  const engine = process.env.BROWSER === 'webkit' ? webkit : chromium;
  const executablePath = process.env.BROWSER_EXECUTABLE_PATH;
  browser = await engine.launch(executablePath ? {executablePath} : engine === chromium ? {channel:'chrome'} : {});
  const page = await browser.newPage({viewport:{width:1366,height:820}, hasTouch:true});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url + '/#score');
  await page.locator('#playScore').waitFor();
  // Browser starts in toolbox mode until WebDAV is configured.
  assert.equal(await page.evaluate(() => document.body.classList.contains('browser-toolbox')), true, 'browser without WebDAV starts in toolbox mode');
  assert.equal(await page.locator('#pdfTab').isVisible(), false, 'library tab hidden in browser toolbox mode');
  assert.equal(await page.locator('#concertTab').isVisible(), false, 'concert tab hidden in browser toolbox mode');
  assert.equal(await page.locator('#archiveScore').isVisible(), false, 'save-to-archive hidden in browser toolbox mode');
  await page.evaluate(() => {
    localStorage.setItem('flute.webdav.v1', JSON.stringify({url: 'https://dav.invalid/', user: 'demo'}));
    window.dispatchEvent(new Event('flute-dav-changed'));
  });
  assert.equal(await page.locator('#pdfTab').isVisible(), true, 'library tab unlocks after WebDAV config');
  assert.equal(await page.locator('#concertTab').isVisible(), true, 'concert tab unlocks after WebDAV config');
  const checkIndicator = async selector => {
    await page.waitForFunction(selector => {
      const group=document.querySelector(selector);
      const selected=Array.from(group.children).filter(b=>b.selected);
      if(selected.length!==1||!selected[0].offsetWidth)return false;
      const active=selected[0],thumb=getComputedStyle(group,'::before');
      if(thumb.content==='none'||thumb.transform==='none')return false;
      const x=new DOMMatrix(thumb.transform).m41;
      return Math.abs(x-active.offsetLeft)<1 && Math.abs(parseFloat(thumb.width)-active.offsetWidth)<1
        && x>=group.scrollLeft-1 && x+active.offsetWidth<=group.scrollLeft+group.clientWidth+1;
    },selector,{timeout:3000});
  };
  await checkIndicator('#scoreNotationTabs');
  await page.locator('#notationStaff').click();
  await checkIndicator('#scoreNotationTabs');
  await page.locator('#notationStaff button').press('Home');
  await page.waitForFunction(()=>document.querySelector('#notationJp').selected);
  await checkIndicator('#scoreNotationTabs');
  await page.locator('#editView').click();
  const originalTab=page.locator('#editOriginalTab'),textTab=page.locator('#editTextTab');
  await originalTab.waitFor();
  assert.ok(await originalTab.locator('button').isDisabled(),'original score requires an attached source');
  const outline=tab=>tab.evaluate(el=>getComputedStyle(el.shadowRoot.querySelector('.md3-segmented-button__outline')).borderColor);
  for(const scheme of ['dark','light']){
    await page.emulateMedia({colorScheme:scheme});
    await page.waitForFunction(mode=>document.documentElement.dataset.theme===mode,scheme);
    assert.equal(await outline(originalTab),await outline(textTab),'disabled and enabled segment borders in '+scheme);
    await checkIndicator('.edit-source-tabs');
    const expected=scheme==='dark'?'primary-container':'surface-container-lowest';
    assert.ok(await textTab.evaluate((el,role)=>{
      const set=el.parentElement;
      const probe=document.createElement('span');
      probe.style.color='var(--md-sys-color-'+role+')';
      document.body.append(probe);
      const match=getComputedStyle(probe).color===getComputedStyle(set,'::before').backgroundColor;
      probe.remove();
      return match;
    },expected),'thumb follows the '+scheme+' Material scheme');
  }
  await page.locator('#viewerClose').click();

  const resize = async (width, height) => {
    await page.setViewportSize({width,height});
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  for (const [width,height] of [[320,700],[390,844],[599,780],[600,780],[740,320],[839,730],[840,730],[900,700],[1199,800],[1200,800],[1280,500],[1366,820]]) {
    await resize(width,height);
    const drawer = width >= 1200 && height >= 600;
    assert.equal(await page.locator('#mainDrawer').isVisible(), drawer, 'drawer at '+width+'×'+height);
    const layout = await page.evaluate(() => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      const nav = rect('nav[aria-label="工具"]'), player = rect('#scorePanel .play-bar');
      const play = rect('#playScore'), end = rect('#fullView'), seek = rect('#playSeek');
      return {navBottom:nav.top > innerHeight/2, overflow:document.documentElement.scrollWidth-innerWidth,
        controlsFit:play.left >= player.left && end.right <= player.right+1 && play.top < end.bottom && end.top < play.bottom,
        seek:seek.width, aboveNav:player.bottom <= nav.top+1};
    });
    assert.equal(layout.navBottom,width < 600, 'navigation position at '+width);
    assert.ok(layout.overflow <= 1 && layout.controlsFit && layout.seek >= 32, width+'×'+height+' '+JSON.stringify(layout));
    if (width < 600) assert.ok(layout.aboveNav);
    if (height === 320) {
      const score = await page.locator('#scorePreview').boundingBox();
      const bar = await page.locator('#scorePanel .play-bar').boundingBox();
      assert.ok(score.height >= 80 && score.y + score.height <= bar.y + 1, 'landscape score remains readable');
    }
    if (width === 390 || width === 840) {
      if (width === 390) {
        await page.locator('#scoreMoreBtn').click();
        await page.locator('#scoreMoreMenu [data-score-action="printScore"]').click({trial:true});
        await page.keyboard.press('Escape');
        const previewTop = (await page.locator('#scorePreview').boundingBox()).y;
        assert.ok(previewTop < 185, 'phone score preview starts compactly near top: ' + previewTop);
        await page.locator('#openImport').click();
        await page.locator('#importDialog[open]').waitFor();
        const segVert = await page.locator('#importDialog md-outlined-segmented-button-set').evaluateAll(els => els.map(el => ({y: getComputedStyle(el).overflowY, sh: el.scrollHeight, ch: el.clientHeight})));
        assert.ok(segVert.length >= 3 && segVert.every(s => s.y === 'hidden' && s.sh <= s.ch + 1), 'segmented controls must not scroll vertically: ' + JSON.stringify(segVert));
        await page.locator('#importClose').click();
      } else {
        await page.locator('#exportBtn').click();
        await page.locator('#printScore').click({trial:true});
        await page.keyboard.press('Escape');
      }
      const title = await page.locator('.ws-title').boundingBox();
      const actions = await page.locator('.ws-actions').boundingBox();
      assert.ok(actions.y < title.y + title.height, 'header title and actions stay on one row at ' + width);
    }
  }
  await page.locator('#navCollapse').click();
  const rail = page.locator('#compactNavigation');
  const railTabsFit = await rail.evaluate(el => Array.from(el.children).every(tab => tab.getBoundingClientRect().width <= 72));
  assert.ok(railTabsFit, 'collapsed rail tabs must fit the 72px rail width');
  const topInset = () => rail.evaluate(el => parseFloat(getComputedStyle(el).paddingTop));
  assert.equal(await topInset(),0,'menu row already provides the top inset');
  await resize(700,800);
  assert.ok(await topInset() > 0,'fixed rail keeps its top inset');
  await resize(1366,820);
  assert.equal(await topInset(),0,'returning to a collapsible rail clears the inset');
  assert.equal(await page.locator('#mainDrawer').isVisible(), false);
  await page.locator('#navCollapse').click();
  await page.locator('#scorePanel .play-bar').evaluate(el => el.style.width='360px');
  assert.ok(await page.locator('#playSettingsPhone').isVisible());
  await page.locator('#scorePanel .play-bar').evaluate(el => el.style.removeProperty('width'));
  assert.ok(await page.locator('#playSettings').isVisible());

  // Comments, blanks and inline metadata create text blocks taller than the score.
  await page.evaluate(()=>{
    scoreInput.value='@title 对照练习\n@time 4/4\n@tempo rit.\n'+('% 练习\n(1 2) 3 4 |\n\n').repeat(32);
    updateScore();window.setScoreView('source');
  });
  await page.locator('#editView').click();
  await page.locator('.edit-left .jp-line').first().waitFor();
  const aligned=()=>page.evaluate(()=>{
    const blocks=[...viewerBody.querySelectorAll('.edit-block')];
    const rows=[...viewerBody.querySelector('.edit-left').children].filter(el=>el._src);
    return rows.length===blocks.length&&rows.length>50&&
      rows.every((row,i)=>Math.abs(row.getBoundingClientRect().top-blocks[i].getBoundingClientRect().top)<=1)&&
      [...viewerBody.querySelectorAll('.edit-line')].map(input=>input.value).join('\n')===scoreInput.value&&
      !!viewerBody.querySelector('svg.jp-slurs path');
  });
  assert.ok(await aligned(),'source lines stay aligned with the score and slurs are drawn');
  const target=page.locator('.edit-line[data-i="49"]');
  await target.evaluate(input=>{input.scrollIntoView({block:'center'});input.focus();input.setSelectionRange(1,2)});
  const initialY=(await target.boundingBox()).y;
  await target.press('5');
  await page.waitForFunction(()=>scoreInput.value.split('\n')[49].startsWith('(5 '));
  assert.ok(await aligned());
  assert.ok(await target.evaluate(input=>input===document.activeElement&&input.selectionStart===2));
  assert.ok(Math.abs((await target.boundingBox()).y-initialY)<=1);
  const checkViewerBar=async()=>{
    const fits=await page.locator('.viewer-bar').evaluate(bar=>{
      const fields=[...bar.querySelectorAll('md-icon-button,md-filled-icon-button,md-filled-tonal-button,md-outlined-button,app-option-select,.material-tabs,#viewerPage')].filter(el=>el.offsetWidth);
      const rects=fields.map(el=>el.getBoundingClientRect());
      return fields.every(el=>!el.matches('.material-tabs')||el.scrollWidth<=el.clientWidth+1)&&rects.every((a,i)=>
        a.left>=0&&a.right<=innerWidth&&rects.slice(i+1).every(b=>a.right<=b.left+1||b.right<=a.left+1||a.bottom<=b.top+1||b.bottom<=a.top+1));
    });
    assert.ok(fits,'viewer controls fit without overlap at '+page.viewportSize().width);
  };
  await resize(320,780);
  await checkViewerBar();
  await page.locator('#viewerClose').click();
  await page.locator('#fullView').click();
  await page.locator('#viewerPage').waitFor();
  await checkViewerBar();
  await page.locator('#viewerDispBtn').click();
  await page.locator('#scoreDisplayDialog #viewerKey').waitFor();
  await page.locator('#closeScoreDisplay').click();
  await page.locator('#viewerPlaySettings').click();
  await page.locator('#playDialog').waitFor();
  await page.locator('#playDialog').evaluate(el=>el.close());
  await resize(1024,780);
  await checkViewerBar();
  await page.locator('#viewerClose').click();
  await resize(1366,820);

  // Reflow splits one legato into opening, full-row and ending fragments.
  await page.evaluate(()=>{
    scoreInput.value="@title 弧线检查\n@key 1=D\n@part 琴 · 钢琴上谱表声部一\n[琴] ("+"1'/2'/ 3/4/ 5 6 | ".repeat(9)+"1') 0 0 0 |";
    updateScore();window.setScoreView('source');
  });
  await page.locator('#fullView').click();
  await page.locator('#viewerBody .jp-slurs path').nth(2).waitFor();
  assert.ok(await page.evaluate(()=>[...viewerBody.querySelectorAll('.jp-slurs path')].every(path=>{
    const label=path.closest('.jp-line').querySelector('.jp-part-label');
    return label.offsetWidth&&path.getBoundingClientRect().left>=label.getBoundingClientRect().right;
  })),'continued slurs clear the part label on every row');
  await page.locator('#viewerClose').click();

  // Toggling the navigation row must not change which spread contains the anchor.
  await page.evaluate(()=>{
    scoreInput.value='@title 排练\n@time 4/4\n'+('1 2 3 4 | 5 6 7 1 |\n').repeat(200);
    updateScore();window.setScoreView('source');
  });
  await page.locator('#fullView').click();
  await page.locator('#viewerNext:not([disabled])').click();
  await page.waitForFunction(()=>viewerPage.textContent.startsWith('3–4'));
  const spreadLabel=await page.locator('#viewerPage').textContent();
  // A saved spread is temporarily single-page in portrait. Round trips must
  // preserve the note, even when an earlier row now fits on that page.
  const setLayout=value=>page.evaluate(value=>{
    viewerLayout.value=value;viewerLayout.dispatchEvent(new Event('change'));
  },value);
  await setLayout('two');
  const anchor=await page.evaluateHandle(()=>viewerBody.querySelector('.jp-n')._token);
  await resize(1024,1496);
  await page.waitForFunction(()=>viewerBody.matches('.layout-page')&&viewerBody.firstChild.clientWidth>990);
  assert.ok(await page.evaluate(token=>viewerBody.contains(token._cell),anchor));
  assert.equal(await page.evaluate(()=>localStorage.getItem('flute.viewerLayout.v2')),'two');
  assert.equal(await page.locator('#viewerLayout + .chips-seg [data-value="two"]').count(),0);
  await resize(1366,820);
  await page.waitForFunction(()=>viewerBody.matches('.layout-two')&&viewerLayout.value==='two');
  assert.equal(await page.locator('#viewerPage').textContent(),spreadLabel);
  await anchor.dispose();
  assert.ok(await page.evaluate(()=>prefPageTurner.selected&&!document.getElementById('viewerPageTurner')));
  // A held pedal must not turn twice or activate the focused playback button.
  await page.locator('#viewerPlay').focus();
  await page.keyboard.down('Space');
  await page.keyboard.down('Space');
  await page.keyboard.up('Space');
  assert.match(await page.locator('#viewerPage').textContent(),/^5–6/);
  assert.equal(await page.evaluate(()=>ScorePlayer.isPlaying()),false);
  for(const key of ['Backspace','ArrowRight','ArrowLeft','Enter','ArrowUp','PageDown','PageUp'])await page.keyboard.press(key);
  assert.equal(await page.locator('#viewerPage').textContent(),spreadLabel);
  await page.locator('.viewer-bar .reader-mode [label="滚动"]').click();
  await page.waitForFunction(()=>viewerFoot.hidden&&viewerBody.scrollTop>0);
  await page.locator('.viewer-bar .reader-mode [label="双页"]').click();
  await page.waitForFunction(()=>!viewerFoot.hidden&&viewerPage.textContent);
  assert.equal(await page.locator('#viewerPage').textContent(),spreadLabel);
  await page.locator('#viewerDispBtn').click();
  await page.keyboard.press('PageUp');
  assert.equal(await page.locator('#viewerPage').textContent(),spreadLabel);
  await page.locator('#closeScoreDisplay').click();
  await setLayout('width');
  await page.waitForFunction(()=>viewerFoot.hidden&&viewerBody.scrollTop>0);
  const scrollStart=await page.locator('#viewerBody').evaluate(el=>el.scrollTop);
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(y=>Math.abs(viewerBody.scrollTop-y-viewerBody.clientHeight*.9)<2,scrollStart);
  await setLayout('two');
  await page.locator('#viewerClose').click();
  await resize(1024,1496);
  await page.evaluate(()=>{
    scoreInput.value='@title 竖屏练习\n@time 4/4\n@part 胡 · 二胡\n[胡] '+'1 2 3 4 | '.repeat(40);
    updateScore();
  });
  await page.locator('#fullView').click();
  await page.waitForFunction(()=>viewerPage.textContent==='1 / 1'&&viewerBody.querySelector('.viewer-page'));
  assert.ok(await page.locator('.viewer-page').evaluate(el=>el.clientWidth>990&&el.scrollWidth<=el.clientWidth+1&&
    el.scrollHeight<=el.clientHeight+1&&el.firstChild.offsetHeight>el.clientHeight*.4));
  await setLayout('auto');
  await page.locator('#viewerClose').click();
  await resize(1366,820);

  // A dense written line can extend past abcjs's own SVG width on a two-page spread.
  await page.evaluate(()=>{
    const row='(1/) 2/ 3 4 5 | '+('1//2//3//4// '.repeat(4)+'| ').repeat(4);
    scoreInput.value='@time 4/4\n'+(row+'\n').repeat(12);
    updateScore();
    window.setScoreView('staff');
  });
  await page.locator('#staffOutput svg').first().waitFor();
  await page.locator('#fullView').click();
  await page.waitForFunction(()=>viewerRenderProgress.hidden&&viewerBody.querySelectorAll('.viewer-page svg').length===2);
  const spread=await page.locator('.viewer-page').evaluateAll(pages=>pages.map(page=>{
    const svg=page.querySelector('svg'),frame=page.getBoundingClientRect(),viewport=svg.getBoundingClientRect();
    const notes=[...svg.querySelectorAll('.abcjs-note,.abcjs-bar')];
    return notes.length>0&&!svg.querySelector('.abcjs-start-edge.abcjs-end-edge')&&notes.every(note=>{
      const r=note.getBoundingClientRect();
      return r.left>=Math.max(frame.left,viewport.left)&&r.right<=Math.min(frame.right,viewport.right)&&
        r.top>=Math.max(frame.top,viewport.top)&&r.bottom<=Math.min(frame.bottom,viewport.bottom);
    });
  }));
  assert.deepEqual(spread,[true,true],'both pages show the complete music without spurious long slurs');
  await page.locator('#viewerClose').click();
  await page.evaluate(() => {
    window.setScoreView('source');
    scoreInput.value='@title 自适应练习\n@time 4/4\n@tempo 80\n'+('1 2 3 4 | ').repeat(12);
    updateScore();
  });
  await page.locator('#fullView').click();
  await page.locator('#viewerPerform').click();
  for (const width of [1366,390,320]) {
    await resize(width,820);
    assert.ok(await page.locator('#viewerPlay').isVisible());
    assert.equal(await page.locator('#viewerDispBtn').isVisible(),false);
    await page.locator('#viewerPlaySettings').click();
    assert.ok(await page.locator('#playDialog').isVisible());
    assert.ok(await page.locator('#playTempo').isVisible());
    await page.locator('#playDialog').evaluate(el=>el.close());
  }
  await page.locator('#performExit').click();
  assert.ok(await page.locator('#viewerPerform').isVisible());
  await page.locator('#viewerClose').click();
  await resize(390,820);
  const compactReflow=await page.evaluate(()=>{
    const edition=document.querySelector('.score-appearance app-option-select');
    const wrap=document.querySelector('md-switch[data-field="autoWrap"]');
    const selectEdition=value=>{edition.value=value;edition.dispatchEvent(new Event('change'))};
    const setWrap=selected=>{wrap.selected=selected;wrap.dispatchEvent(new Event('change'))};
    const source=scoreInput.value;
    scoreInput.value='@key D\n@time 4/4\n(1 2 3 4) |\n'+('1 2 3 4 | '.repeat(3)+'\n').repeat(5);
    updateScore();selectEdition('compact');setWrap(true);
    const rows=[...scorePreview.querySelectorAll('.jp-line')];
    const result={font:getComputedStyle(scorePreview).fontSize,gap:getComputedStyle(scorePreview).getPropertyValue('--system-gap'),
      heights:rows.map(row=>row.getBoundingClientRect().height),decorated:rows.map(row=>row.classList.contains('jp-decorated'))};
    selectEdition('classic');setWrap(true);scoreInput.value=source;updateScore();
    return result;
  });
  assert.equal(compactReflow.font,'20px');
  assert.equal(compactReflow.gap,'2px');
  assert.ok(compactReflow.heights.length>1);
  assert.deepEqual(compactReflow.decorated,[true,...Array(compactReflow.heights.length-1).fill(false)]);
  assert.ok(compactReflow.heights.slice(1).every(height=>height<compactReflow.heights[0]));
  await resize(1366,820);
  await page.locator('#playScore').click();
  await page.waitForFunction(() => window.ScorePlayer.position()?.elapsed > 0.1);
  const elapsed = await page.evaluate(() => ScorePlayer.position().elapsed);
  const heights = [];
  for (const width of [600,680,743,744,780]) {
    await resize(width,820);
    heights.push((await page.locator('#scorePanel .play-bar').boundingBox()).height);
  }
  assert.ok(Math.max(...heights)-Math.min(...heights)<1,'stable height between phone and full toolbar');
  for (const width of [320,390,599]) {
    await resize(width,844);
    const scoreBar = await page.locator('#scorePanel .play-bar').boundingBox();
    const playKey = await page.locator('#playScore').boundingBox();
    await page.evaluate(() => showTab('erhu'));
    assert.deepEqual(await page.locator('#floatPlayer').boundingBox(), scoreBar, 'same floating bar bounds at '+width);
    assert.deepEqual(await page.locator('#floatStop').boundingBox(), playKey, 'play key stays anchored');
    await page.locator('#floatPlayer #playSeek').waitFor();
    if (width === 390) {
      await page.locator('#floatStop').click();
      const seek = page.locator('#floatPlayer #playSeek');
      const track = await seek.boundingBox();
      await seek.click({position:{x:Math.floor(track.width*0.5),y:Math.floor(track.height/2)}});
      const target = await seek.evaluate(el=>el.value);
      assert.ok(target>3);
      await page.evaluate(() => showTab('pdf'));
      await page.locator('#floatStop').click();
      await page.waitForFunction(t=>ScorePlayer.position()?.elapsed>=t,target);
    }
    await page.evaluate(() => showTab('score'));
    await page.locator('#playSeek').click({trial:true});
  }
  for (const width of [1024,760,390,840,1366]) await resize(width,800);
  await page.waitForFunction(start => window.ScorePlayer.position()?.elapsed > start+0.5,elapsed);
  await page.locator('#playScore').click();

  await page.evaluate(async () => {
    for (const title of ['转谱测试甲','转谱测试乙']) {
      const now=new Date().toISOString();
      await ScoreLibrary.putRecord({id:title,title,updatedAt:now,createdAt:now,results:[],pageCount:0,settings:{}});
    }
    showTab('pdf');
  });
  await page.locator('#pdfLibraryTab').click();
  await page.locator('#pdfRefresh').click();
  const library = page.locator('#pdfLibraryView'), details = page.locator('#archiveDetail');
  const entries = page.locator('#pdfArchiveList details.archive-entry');
  await entries.nth(1).waitFor();
  const constrain = width => library.evaluate((el,w) => el.style.width=w+'px', width);
  await constrain(799);
  await details.waitFor({state:'hidden'});
  for (const row of await entries.all()) {
    if (!await row.evaluate(el=>el.open)) await row.locator('summary').click();
  }
  const last = entries.last(), title = await last.locator('.archive-head strong').innerText();
  await constrain(800);
  await details.locator('.archive-entry-body').waitFor();
  assert.equal(await details.locator('.archive-head strong').innerText(),title);
  await constrain(799);
  await last.locator('.archive-entry-body').waitFor();
  assert.equal(await last.evaluate(el=>el.open),true);
  await library.evaluate(el=>el.style.removeProperty('width'));
  for (const width of [390,840,1020,1099,1100,1366]) {
    await resize(width,800);
    const geometry = await page.evaluate(() => {
      const bottom = selector => document.querySelector(selector).getBoundingClientRect().bottom;
      return {outer:document.scrollingElement.scrollHeight-innerHeight, foot:bottom('.archive-split-list'),
        free:innerHeight-bottom('.archive-split-list'),detail:bottom('#archiveDetail')};
    });
    assert.ok(geometry.outer<=1 && geometry.free>=0 && geometry.free<160,'library fills window at '+width+' '+JSON.stringify(geometry));
    if (geometry.detail) assert.ok(Math.abs(geometry.foot-geometry.detail)<=1);
    if (width === 390) {
      const libHead = await page.evaluate(() => {
        const h1 = document.querySelector('#pdfPanel .library-head h1').getBoundingClientRect();
        const acts = document.querySelector('#pdfPanel .library-actions').getBoundingClientRect();
        const tabs = document.querySelector('#pdfPanel .library-head .material-tabs').getBoundingClientRect();
        return { sameRow: acts.top < h1.bottom && h1.top < acts.bottom, fullTabs: tabs.width > innerWidth - 48, below: tabs.top >= Math.max(h1.bottom, acts.bottom) - 1 };
      });
      assert.ok(libHead.sameRow && libHead.fullTabs && libHead.below, 'compact mobile library header: ' + JSON.stringify(libHead));
    }
  }
  await resize(390,800);
  await page.locator('#floatClose').click();
  await page.evaluate(() => showTab('erhu'));
  assert.equal(await page.locator('#floatPlayer').isVisible(),false);
  const destinations = ['instrument','score','practice','fingering','metronome','tuner','scoreSend','erhu','imagePdf','pdf','settings'];
  for (const width of [320,390,600,840,1199,1200,1366]) {
    await resize(width,820);
    for (const name of destinations) {
      await page.evaluate(name => showTab(name),name);
      const panel = page.locator('#'+name+'Panel');
      assert.ok(await panel.isVisible(),name+' at '+width);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1),name+' overflows at '+width);
    }
  }
  await resize(390,844);
  const category = page.locator('.settings-index [href="#settings/setPlay"]');
  await category.click();
  await page.locator('#category-setPlay').waitFor();
  assert.equal(await page.locator('.settings-index').isVisible(),false);
  await resize(1366,820);
  assert.ok(await category.isVisible());
  await page.reload();
  await page.locator('#category-setPlay').waitFor();
  await resize(390,844);
  await page.locator('#settingsBack').click();
  await category.waitFor();
  await page.evaluate(() => showTab('instrument'));
  await page.locator('#chooseTool').click();
  const directory = page.locator('#toolDirectory');
  assert.equal(await directory.locator('md-list-item').count(),8);
  await directory.locator('[data-tool=practice]').focus();
  await page.keyboard.press('Enter');
  await page.locator('#practicePanel').waitFor();
  await page.locator('#practiceOptionsOpen').click();
  await page.locator('#practiceOptionsDone').click();
  await page.locator('#practiceNext').click();
  assert.ok(await page.locator('#practiceStaff svg').count());
  assert.ok(await page.locator('#practiceCompact').isVisible());
  await page.emulateMedia({reducedMotion:'reduce'});
  const octaves=page.locator('.compact-octs');
  await octaves.locator('md-outlined-segmented-button').first().locator('button').press('End');
  await page.waitForFunction(()=>document.querySelector('.compact-octs').lastElementChild.selected);
  await checkIndicator('.compact-octs');
  assert.equal(await octaves.evaluate(el=>getComputedStyle(el,'::before').transitionDuration),'0s');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.evaluate(() => showTab('fingering'));
  const row = page.locator('.chart-fingering:visible').first();
  await row.click();
  await page.locator('dialog.fingering-sheet[open]').waitFor();
  await resize(1366,820);
  await page.locator('.finger-split > #fingerDetail').waitFor();
  assert.equal(await page.locator('.fingering-sheet[open]').count(),0);
  await resize(320,760);
  for(const instrument of ['dizi','whistle','ocarina','flute']){
    await page.locator('#'+instrument+'ChartTab').click();
    const view=page.locator('#'+instrument+'ChartView');
    const pattern=view.locator('.chart-pattern:visible,.dizi-fingering:visible').first();
    await pattern.waitFor();
    assert.ok(await view.evaluate(el=>el.scrollWidth<=el.clientWidth+1),instrument+' fits a small phone');
    // A click must open details synchronously, without waiting for another tap.
    assert.ok(await pattern.evaluate(button=>{
      button.dispatchEvent(new MouseEvent('click',{detail:1,bubbles:true}));
      return !!document.querySelector('dialog.fingering-sheet[open]');
    }),instrument+' opens immediately');
    const sheet=page.locator('dialog.fingering-sheet[open]');
    await sheet.locator('.chart-play').waitFor();
    assert.ok(await sheet.evaluate(el=>el.scrollWidth<=el.clientWidth+1),instrument+' detail fits');
    await sheet.locator('.fingering-detail-close').click();
    await page.locator('#chartGuide').click();
    if(instrument==='flute'){
      const keys=view.locator('#fluteLegendKeys .key-hand svg');
      assert.equal(await keys.count(),3);
      assert.ok(await keys.evaluateAll(list=>list.every(svg=>svg.getBoundingClientRect().width>=130)));
    }
    await view.locator('.chart-settings[open] .sheet-close').click();
  }
  await page.reload();
  await page.locator('#fluteChartView').waitFor();
  assert.ok(await page.locator('#fluteChartTab').evaluate(el=>el.selected),'remember the instrument after reload');
  const basic=page.locator('#fluteBasicView');
  async function checkClef(container){
    const gap=await container.locator('.flute-staff-clef').first().evaluate(clef=>{
      const box=clef.getBBox(),view=clef.ownerSVGElement.viewBox.baseVal;
      return view.y+view.height-box.y-box.height-parseFloat(getComputedStyle(clef).strokeWidth)/2;
    });
    assert.ok(gap>=2,'treble clef tail needs clearance below its stroke');
  }
  const reader=page.locator('#fluteReader');
  await page.locator('#fluteBrowse').click();
  await reader.waitFor();
  const atPitch=async midi=>page.waitForFunction(m=>Number(document.querySelector('#fluteListen').dataset.auditionMidi)===m,midi,{timeout:4000});
  await atPitch(59);
  await checkClef(reader);
  const strip=page.locator('#fluteStrip');
  const box=await strip.boundingBox(),step=await strip.locator('[aria-current=true]').evaluate(el=>el.getBoundingClientRect().width);
  const start=box.x+box.width*.90,y=box.y+box.height/2;
  await page.mouse.move(start,y);
  await page.mouse.down();
  await page.mouse.move(start-step*2.2,y,{steps:8});
  await atPitch(61);
  await page.mouse.move(start-step*4.3,y,{steps:8});
  await atPitch(63);
  await page.mouse.move(start-step*1.1,y,{steps:8});
  await atPitch(60);
  await page.mouse.up();
  await page.locator('#fluteBack').click();
  await atPitch(59);
  assert.ok(await page.locator('#fluteBack button').isDisabled());
  await page.locator('#fluteForward').click();
  await atPitch(60);
  await page.locator('#fluteStrip [aria-label="查看 C♯4"]').click();
  await atPitch(61);
  await page.locator('#fluteSpelling md-outlined-segmented-button').last().click();
  assert.match(await page.locator('#fluteAnnouncement').innerText(),/^D♭4/);
  await page.locator('#fluteListen .chart-play').click();
  await page.locator('#fluteListen.chart-audition-on').waitFor({timeout:3000});
  await page.keyboard.press('End');
  await atPitch(96);
  assert.ok(await page.locator('#fluteForward button').isDisabled());
  assert.equal(await page.locator('#fluteListen.chart-audition-on').count(),0);
  assert.ok(await reader.evaluate(b=>b.scrollWidth<=b.clientWidth+1));
  await page.keyboard.press('Escape');
  await basic.locator('[data-audition-midi="96"] .chart-pattern[aria-pressed=true]').waitFor();
  await basic.locator('.chart-registers md-outlined-segmented-button').first().click();
  await basic.locator('[data-audition-midi="70"] .chart-pattern').nth(1).press('Enter');
  await checkClef(page.locator('dialog.fingering-sheet[open]'));
  await page.locator('dialog[open] .flute-detail-browse').click();
  await atPitch(70);
  assert.equal(await page.locator('#fluteVariants').evaluate(el=>el.selectedIndex),1);
  await choose('#fluteVariants','2');
  await reader.locator('.sheet-close').click();
  await basic.locator('[data-audition-midi="70"] .chart-pattern[aria-pressed=true] [data-flute-key=BbL].pressed').waitFor();

  await basic.locator('.chart-registers md-outlined-segmented-button').last().click();
  await basic.locator('.chart-pattern:visible').first().press('Enter');
  await page.locator('dialog[open] .key-hand').first().waitFor();
  await resize(1140,800);
  await basic.locator(':scope > .chart-preview').waitFor();
  await checkClef(basic.locator('.flute-row:visible').first());
  await checkClef(basic.locator('.chart-preview'));
  const pitch=basic.locator('.flute-note:visible').first();
  await pitch.click({clickCount:4});
  assert.equal(await basic.locator('.chart-audition-on').count(),0);
  const play=basic.locator('.flute-row:visible .chart-play').first();
  await play.click();
  await basic.locator('.flute-row.chart-audition-on').waitFor({timeout:3000});
  await play.click();
  assert.equal(await basic.locator('.chart-audition-on').count(),0);
  assert.match(await basic.locator('.chart-preview-title strong').innerText(),/^D6/);
  await page.locator('#fluteOptions').click();
  await page.locator('#fluteFoot').click();
  await page.locator('#fluteFoot md-select-option[value=c]').click();
  await page.locator('#fluteGizmoOption').waitFor({state:'hidden'});
  assert.equal(await page.locator('#fluteChartView :is([data-flute-key=B],[data-flute-key=Gz])').count(),0);
  await page.locator('#fluteConfig .sheet-close').click();
  await page.locator('#fluteTrillTab').click();
  await choose('#fluteTrillFrom','62');
  await page.waitForFunction(()=>document.querySelectorAll('#fluteTrillList .flute-trill-card:not([hidden])').length===1);
  assert.equal(await page.locator('.flute-trill-card:visible').getAttribute('data-low'),'62');
  assert.ok(await page.locator('#fluteTrills .key-hand .trill').count()>0);
  await page.locator('#fluteBrowse').click();
  await atPitch(62);
  await page.keyboard.press('ArrowRight');
  await atPitch(63);
  await page.keyboard.press('Escape');
  await page.locator('#fluteTrills [data-low="63"] .chart-pattern[aria-pressed=true]').waitFor();
  await page.locator('#shinoChartTab').click();
  await resize(1366,820);
  await page.evaluate(() => showTab('imagePdf'));
  await page.locator('#imagePdfCreate').click();
  await page.locator('#imagePdfNew').click();
  await page.locator('#imagePdfWork').waitFor();
  await page.locator('#imagePdfAddPage').click();
  for (const width of [600,1024,390]) {
    await resize(width,800);
    assert.ok(await page.locator('#imagePdfPageCount').isVisible());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1),'PDF editor at '+width);
  }
  await resize(1366,820);
  await page.evaluate(() => showTab('score'));
  await page.locator('#exportBtn').click();
  await resize(1365,820);
  assert.ok(await page.locator('#printScore').isVisible(),'open menu follows its anchor when resized');
  await page.keyboard.press('Escape');
  await page.emulateMedia({colorScheme:'dark'});
  await page.evaluate(() => showTab('erhu'));
  assert.ok(await page.locator('.erhu-tone').first().isVisible());
  const markedDegrees = card => card.locator('.erhu-string-degree[data-octave="low"]').allTextContents();
  const erhuCard = key => page.locator(`#erhuCommon [data-key="${key}"]`);
  for (const [key, expected] of [['D',[]], ['G',['5']], ['F',['6']], ['B♭',['3','7']], ['C',[]], ['A',['4']], ['erquan',[]]]) {
    assert.deepEqual(await markedDegrees(erhuCard(key)),expected,`${key} string tuning shows the correct low octaves`);
  }
  await erhuCard('B♭').click();
  assert.deepEqual(await markedDegrees(page.locator('#erhuCurStr')),['3','7']);
  await erhuCard('erquan').click();
  assert.equal(await page.locator('#erhuCurStr').textContent(),'二泉调 · 15弦');
  assert.match(await page.locator('#erhuInnerHz').textContent(),/^G3 /);
  assert.match(await page.locator('#erhuOuterHz').textContent(),/^D4 /);
  await page.locator('#erhuKeyGroup md-outlined-segmented-button').last().click();
  await page.locator('#erhuOther [data-key="F♯"]').click();
  assert.equal(await page.locator('#erhuCurKey').textContent(),'1 = F♯');
  assert.match(await page.locator('#erhuInnerHz').textContent(),/^D4 /);
  await page.locator('#erhuKeyGroup md-outlined-segmented-button').first().click();
  await erhuCard('D').click();
  // Packaged Tauri pages nonce their style elements. A runtime <style> would be ignored.
  await page.route('**/index.html',async route => {
    const response = await route.fetch();
    await route.fulfill({response,
      headers:{...response.headers(),'content-security-policy':"style-src 'self' 'nonce-dGVzdA=='"},
      body:(await response.text()).replaceAll('<style>','<style nonce="dGVzdA==">')});
  });
  await page.goto(url+'/index.html#metronome');
  async function checkTrigger(selector) {
    const host = page.locator(selector);
    const trigger = host.locator('md-outlined-select');
    await trigger.waitFor();
    const outer = await host.boundingBox(), inner = await trigger.boundingBox();
    assert.ok(Math.abs(inner.x-outer.x)<1 && Math.abs(inner.width-outer.width)<1,selector+' must fit its allocated width');
  }
  async function choose(selector,value) {
    const host = page.locator(selector);
    await host.locator('md-outlined-select').click();
    const label = await host.evaluate((el,val)=>Array.from(el.options).find(option=>option.value===val)?.label,value);
    assert.ok(label);
    await host.locator('md-select-option').getByText(label,{exact:true}).click();
    assert.equal(await host.evaluate(el=>el.value),value);
  }
  for (const width of [1323,840,390,320]) {
    await resize(width,820);
    for (const field of ['time','sound']) await checkTrigger('#metronomeOptions [data-field='+field+']');
  }
  await choose('#metronomeOptions [data-field=time]','6/8');
  await choose('#metronomeOptions [data-field=sound]','wood');
  await resize(1323,820);
  await page.evaluate(() => showTab('imagePdf'));
  await page.locator('#imagePdfCreate').click();
  await page.locator('#imagePdfNew').click();
  await checkTrigger('#imagePdfSize');
  const paper = page.locator('#imagePdfSize');
  await choose('#imagePdfSize',await paper.evaluate(el=>el.options[1].value));
  await page.locator('#imagePdfWatermark').click();
  await page.locator('#imagePdfWatermarkPanel').waitFor();
  await page.locator('#imagePdfDeletePage').click({trial:true});
  for (const name of ['imagePdf','pdf','score']) {
    await page.evaluate(n => showTab(n),name);
    assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).overflowY),'hidden',name+' uses inner scrolling');
  }
  await page.evaluate(()=>showTab('pdf'));
  const manage = page.locator('#libraryMenuButton');
  for (const [entry,panel] of [['libDav','davPanel'],['libBackup','backupPanel']]) {
    await manage.focus();
    await page.keyboard.press('ArrowDown');
    const action = page.locator('#libraryManageMenu md-list-item#'+entry);
    await action.click();
    await page.locator('dialog[open] #'+panel).waitFor();
    assert.equal(await page.locator('#libraryManageMenu').isVisible(),false);
    await page.keyboard.press('Escape');
  }
  await page.locator('#pdfLibraryTab').click();
  await page.locator('#libraryAddButton').click();
  assert.ok((await page.locator('#libImport').textContent()).includes('从文件导入'));
  await page.locator('#libImport').click();
  assert.equal(await page.locator('#libraryAddMenu').isVisible(),false);
  assert.ok(await page.locator('#pdfImportView').isVisible());

  const scan = page.locator('#scanDialog');
  for (const entry of ['paste-text','paste-image','drop-image','select-image']) {
    await page.locator('#libraryAddButton').click();
    await page.locator('#pdfScan').click();
    assert.equal(await scan.locator('.scan-view').isVisible(),false,'image and clipboard flows open without camera permission');
    const title = `扫码回归 ${entry}`;
    const imageBytes=await page.evaluate(async ({entry,title})=>{
      const code=await ScoreShare.encode({title,results:[{page:1,text:'1 2 3 4 |'}]});
      const data=new DataTransfer();
      if(entry==='paste-text')data.setData('text/plain',code);
      else{
        const qr=qrcode(0,'M');qr.addData(code,'Alphanumeric');qr.make();
        const count=qr.getModuleCount(),scale=8,canvas=document.createElement('canvas');
        canvas.width=canvas.height=(count+8)*scale;
        const context=canvas.getContext('2d');
        context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
        context.fillStyle='#000';
        for(let row=0;row<count;row++)for(let col=0;col<count;col++)if(qr.isDark(row,col))context.fillRect((col+4)*scale,(row+4)*scale,scale,scale);
        const png=await new Promise(resolve=>canvas.toBlob(resolve));
        if(entry==='select-image')return Array.from(new Uint8Array(await png.arrayBuffer()));
        data.items.add(new File([png],'score.png',{type:'image/png'}));
      }
      if(entry==='drop-image'){
        const target=document.querySelector('#scanDrop');
        target.dispatchEvent(new DragEvent('dragenter',{bubbles:true,cancelable:true,dataTransfer:data}));
        if(!target.hasAttribute('data-dragging'))throw Error('missing drop feedback');
        target.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:data}));
      }else document.querySelector('#scanChoosePhoto').dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
    },{entry,title});
    if(imageBytes)await page.locator('#scanPhoto').setInputFiles({name:'score.png',mimeType:'image/png',buffer:Buffer.from(imageBytes)});
    await scan.waitFor({state:'hidden'});
    assert.ok(await page.locator('#pdfLibraryView').isVisible());
    assert.ok((await page.locator('#pdfArchiveStatus').textContent()).includes(title));
  }
  await resize(320,700);
  await page.locator('#libraryAddButton').click();
  await page.locator('#pdfScan').click();
  assert.ok((await scan.boundingBox()).width<=320);
  await page.locator('#scanPhoto').setInputFiles({name:'invalid.png',mimeType:'image/png',buffer:Buffer.from('invalid')});
  await page.getByText('无法读取图片，请换用 PNG、JPEG 或 WebP 图片。',{exact:true}).waitFor();
  assert.ok(await page.locator('#scanChoosePhoto').isEnabled());
  await page.keyboard.press('Escape');
  await resize(1323,820);
  await page.evaluate(()=>{
    showTab('score');window.setScorePane('score');window.setScoreView('source');window.detachScoreArchive();
    scoreInput.value='@key 1=F\n@part A\n@part B\n[A] 1 |\n[B] 3 |\n@page 2\n@key 1=F\n[A] 2 |\n[B] 4 |\n@key 1=G\n[A] 1 |\n[B] 3 |';
    updateScore();
  });
  assert.deepEqual(await page.locator('#scorePreview .jp-key').allTextContents(),['1=F','1=G']);
  assert.equal(await page.locator('#scorePreview .jp-page').count(),0);
  assert.equal(await page.locator('#scorePreview .jp-system').count(),2);
  await page.locator('#keyBtn').click();
  await page.locator('#keyMenu [data-key="trans"]').click();
  assert.ok(await page.locator('#transSectionField').isVisible());
  const ranges=await page.locator('#transSection').evaluate(el=>Array.from(el.options,option=>option.text));
  assert.deepEqual(ranges,['整首','第 1 段 · 1=F · 第 1–2 小节','第 2 段 · 1=G · 第 3 小节']);
  await page.evaluate(()=>{
    for(const [id,value] of [['transKey','9'],['transMode','move'],['transSection','1']]){
      const control=document.getElementById(id);
      control.value=value;control.dispatchEvent(new Event('change'));
    }
  });
  assert.ok(await page.locator('#keyMenu').isVisible());
  assert.deepEqual(await page.locator('#transOutput .jp-key').allTextContents(),['1=F','1=A']);
  assert.ok((await page.locator('#scoreInput').inputValue()).includes('@key 1=G'),'preview leaves the source unchanged');
  await page.locator('#saveTransposedScore').click();
  const naming=page.locator('md-dialog.name-sheet');
  await naming.locator('input').fill('分段转调回归');
  await naming.getByRole('button',{name:'保存',exact:true}).click();
  await page.waitForFunction(()=>scoreInput.value.includes('@key 1=A')&&copyStatus.textContent.includes('分段转调回归'));
  const stored=await page.evaluate(async()=>{
    const score=(await ScoreLibrary.records()).find(record=>record.title==='分段转调回归');
    return {key:score.settings.key,text:score.results[0].text};
  });
  assert.equal(stored.key,'5');
  assert.match(stored.text,/@page 2[\s\S]*@key 1=A/);
  await page.locator('#dispBtn').click();
  const display=page.locator('#scoreDisplayDialog');
  const columns=()=>display.locator('#dispMenu').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
  assert.equal(await columns(),2);
  await resize(375,812);
  assert.equal(await columns(),1);
  assert.equal(await display.locator('#partDisplayChoices').count(),0);
  await page.locator('#closeScoreDisplay').click();
  await page.locator('#partsBtn').click();
  assert.ok(await page.locator('#scorePartsDialog #partDisplayChoices').isVisible());
  await page.locator('#closeScoreParts').click();
  const draft=(await page.locator('#scoreInput').inputValue())+'\n% 未保存的修改';
  await page.locator('#scoreInput').evaluate((field,text)=>{field.value=text;field.dispatchEvent(new Event('input'))},draft);
  const openNew=async()=>{
    await page.locator('#scoreMoreBtn').click();
    assert.ok(await page.locator('#scoreMoreMenu [data-score-action="archiveScoreAs"]').isVisible());
    await page.locator('#scoreMoreMenu [data-score-action="archiveNewScore"]').click();
    await page.locator('.confirm-sheet .confirm-message').waitFor();
  };
  await openNew();
  await page.locator('.confirm-sheet md-text-button').click();
  await page.locator('.confirm-sheet').waitFor({state:'detached'});
  assert.equal(await page.locator('#scoreInput').inputValue(),draft);
  await openNew();
  await page.locator('.confirm-sheet md-filled-button').click();
  await page.waitForFunction(()=>scoreInput.value===''&&document.activeElement===scoreInput);
  const afterNew=await page.evaluate(async()=>{
    const saved=(await ScoreLibrary.records()).find(record=>record.title==='分段转调回归');
    return [saved.results[0].text,JSON.parse(localStorage.getItem('flute.scoreDraft')).archive];
  });
  assert.deepEqual(afterNew,[stored.text,null]);
  await page.locator('#scoreMoreBtn').click();
  assert.ok(await page.locator('#scoreMoreMenu [data-score-action="archiveNewScore"]').isVisible());
  assert.ok(await page.locator('#scoreMoreMenu [data-score-action="archiveScoreAs"]').isHidden());
  await page.keyboard.press('Escape');
  await resize(1323,820);
  await page.evaluate(()=>window.setScorePane('score'));
  await page.evaluate(()=>{
    window.setScoreView('source');
    scoreInput.value='@key 1=F\n@part A\n@part B\n'+('[A] '+('1 2 3 4 | '.repeat(5))+'\n[B] '+('1 2 3 4 | '.repeat(5))+'\n\n').repeat(11);
    updateScore();
  });
  await page.locator('#scoreRenderProgress').waitFor({state:'hidden'});
  const sourceNote=await page.locator('#scorePreview .jp-n').first().elementHandle();
  await page.evaluate(()=>{
    window.scoreSwitchRenders=[];
    const numbered=Jianpu.render,staff=Staff.render;
    Jianpu.render=(host,...args)=>{window.scoreSwitchRenders.push(host.id);return numbered(host,...args)};
    Staff.render=(host,...args)=>{window.scoreSwitchRenders.push(host.id);return staff(host,...args)};
    window.setScoreView('staff');
  });
  assert.ok(await page.locator('#scoreRenderProgress').isVisible());
  await page.locator('#staffOutput svg').first().waitFor();
  await page.locator('#scoreRenderProgress').waitFor({state:'hidden'});
  await page.evaluate(()=>window.setScoreView('source'));
  assert.equal(await sourceNote.evaluate(node=>node===document.querySelector('#scorePreview .jp-n')),true,'returning to a cached view keeps the engraved notes');
  assert.deepEqual(await page.evaluate(()=>window.scoreSwitchRenders),['staffOutput'],'only the visible notation is engraved');
  for(const width of [1323,390]){
    await resize(width,760);
    await page.locator(width<600?'#playSettingsPhone':'#playSettings').click();
    const playback=page.locator('#playDialog'),row=playback.locator('.part-row').last();
    await row.locator('app-option-select').first().scrollIntoViewIfNeeded();
    const layout=await playback.evaluate(el=>{
      const width=selector=>el.querySelector(selector).getBoundingClientRect().width;
      return {mixer:width('#partMixer'),settings:width('.sheet-cols'),titleTop:el.querySelector('.sheet-head').getBoundingClientRect().top,top:el.getBoundingClientRect().top};
    });
    assert.ok(Math.abs(layout.mixer-layout.settings)<2&&Math.abs(layout.titleTop-layout.top)<22,'full-width mixer and pinned close button');
    await row.locator('app-option-select').first().click();
    await page.waitForFunction(()=>{
      const picker=document.querySelector('#partMixer .part-row:last-child app-option-select');
      const menu=picker.shadowRoot.querySelector('md-outlined-select').shadowRoot.querySelector('md-menu');
      const items=menu.shadowRoot.querySelector('.items'),rect=items.getBoundingClientRect();
      return menu.open&&rect.height>0&&rect.height<=288&&rect.top>=0&&rect.bottom<=innerHeight&&items.scrollHeight>rect.height;
    });
    await page.keyboard.press('Escape');
    await row.locator('.add-part-voice').click();
    await row.locator('md-menu-item').filter({hasText:'二胡'}).first().click();
    assert.equal(await row.locator('app-option-select').count(),2);
    await row.getByRole('button',{name:/移除二胡/}).click();
    await playback.getByRole('button',{name:'关闭',exact:true}).click();
  }
  await resize(1323,820);
  await page.evaluate(()=>showTab('fingering'));
  assert.ok(await page.evaluate(()=>{window.scrollTo(0,document.documentElement.scrollHeight);return window.scrollY>0}),'long fingering table remains scrollable');
  await testScorePreferences(browser,url,errors);
  await testScorePrintLayout(browser,url,errors);
  await testScoreAgent(browser,url,errors);
  assert.deepEqual(errors,[]);
  console.log('All destinations, adaptive workspaces, score playback and library list/detail passed.');
} finally {
  await browser?.close();
  preview.kill();
}

async function testScorePreferences(browser,url,errors){
  const page=await browser.newPage({viewport:{width:320,height:760},hasTouch:true});
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(url+'/#settings');
  await page.locator('.settings-index [href="#settings/setScore"]').click();
  assert.ok(await page.evaluate(()=>prefPageTurner.selected));
  for(const reversed of [false,true]){
    if(reversed)await page.locator('#reversePageTurner').click();
    await page.locator('#testPageTurner').click();
    await page.keyboard.press('PageDown');
    assert.equal(await page.locator('#pedalResult').textContent(),reversed?'PageDown · 上一页':'PageDown · 下一页');
    await page.keyboard.press('Escape');
  }
  await page.locator('#reversePageTurner').click();
  await page.locator('#prefLayout app-option-select').click();
  await page.getByRole('option',{name:'紧凑合奏'}).click();
  for(const id of ['prefBeatGuide','prefMeasureNumbers','prefMeasureMore','prefErhuKey'])await page.locator('#'+id).click();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&prefMeasureMore.getBoundingClientRect().right<=innerWidth));
  await page.setViewportSize({width:1150,height:800});
  await page.evaluate(async()=>{
    const {song}=await import('./concert-data.js');
    window.firstSong=song();
    showTab('score');
    setScoreView('source');
    scoreInput.value='@time 4/4\n1 2 3 4 | 5 4 3 2 |';
    updateScore();
  });
  await page.locator('#scorePreview .jp-beat-guide').first().waitFor();
  await page.locator('#dispBtn').click();
  assert.deepEqual(await page.evaluate(()=>[scoreBeatGuide.selected,viewerBeatGuide.selected,viewerErhuKey.selected,
    Number(scoreMeasureEvery.value),document.querySelector('#dispMenu app-option-select').value]),[true,true,true,5,'compact']);
  await page.locator('#scoreBeatGuide').click();
  await page.locator('#scoreMergeRests').click();
  await page.locator('#closeScoreDisplay').click();
  assert.deepEqual(await page.evaluate(async()=>{
    const {song}=await import('./concert-data.js');
    return [firstSong.display.beats,firstSong.display.rests,song().display.beats,song().display.rests];
  }),[true,false,false,true]);
  await page.reload();
  await page.locator('#dispBtn').waitFor();
  assert.deepEqual(await page.evaluate(()=>[prefBeatGuide.selected,prefMergeRests.selected,viewerBeatGuide.selected,
    scoreMergeRests.selected,Number(viewerMeasureEvery.value),document.querySelector('#prefLayout app-option-select').value]),
    [false,true,false,true,5,'compact']);
  await page.close();
}

async function testScorePrintLayout(browser,url,errors){
  const page=await browser.newPage({viewport:{width:1280,height:940}});
  page.on('pageerror',error=>errors.push(error.message));
  const source=`@title 红豆曲
@time 4/4
@key 1=G
@octave 4
@part 独 · 独唱
@part 提 · 小提琴Ⅰ
@page 1
@key 1=G
@octave 4
[独] 0 - - - | 0 - - - |
[提] (6. 5/) (3. 5/) | (6. 5/ 6) (6,/5,/) |

[独] 0/ 3/ 3/2/ 1 (7,/6,/) | 0/ 1/ 7,/.2// 2/.3// 2 |
[提] 6,!accent - - - | 6, 6,/6,/ 6, - |
@page 2
@time 2/4
[独] 1 2 |
[提] 3 4 |`;
  await page.goto(url+'/#score');
  await page.locator('#scoreInput').evaluate((field,text)=>{field.value=text;field.dispatchEvent(new Event('input'))},source);
  await page.locator('#printScore').evaluate(button=>button.click());
  const pages=page.locator('.score-print-page'),first=pages.first();
  await first.locator('.jp-system').first().waitFor();
  const widths=()=>first.locator('.jp-line').evaluateAll(rows=>rows.map(row=>row.querySelectorAll('.jp-measure').length));
  assert.equal(await pages.count(),2);
  assert.deepEqual(await widths(),[4,4],'pack adjacent short systems together on A4');
  assert.equal(await first.locator('.jp-key').count(),1);
  assert.match(await pages.last().innerText(),/2\/4/);
  await page.locator('.print-font-options md-slider').first().evaluate(slider=>{
    slider.value=32;slider.dispatchEvent(new Event('input'));
  });
  await first.locator('.jp-system').nth(1).waitFor();
  const wrapped=await widths();
  assert.equal(wrapped.reduce((total,count)=>total+count,0),8);
  assert.ok(wrapped.every((count,index)=>count===wrapped[index^1]),'voices wrap at the same bars');
  await page.locator('#pdfReflow').evaluate(toggle=>toggle.click());
  await page.waitForFunction(()=>document.querySelectorAll('.score-print-page').length===1);
  assert.equal(await first.locator('.jp-key').count(),1);
  assert.match(await first.innerText(),/2\/4/);
  assert.equal(await first.locator('.jp-measure').count(),10);
  assert.equal(await first.locator('.print-sheet').evaluate(sheet=>sheet.style.getPropertyValue('--print-size')),'32px');
  await page.locator('[data-group="parts"]>summary').click();
  await page.getByRole('button',{name:'仅导出独唱'}).click();
  await page.waitForFunction(()=>document.querySelectorAll('.score-print-page .jp-measure').length===5);
  await page.locator('.score-print-dialog [data-close]').click();

  const example='@title 晴雯曲\n\n@time 4/4\n\n@tempo 120\n% 说明\n@key 1=G\n\n@octave 4\n@page 1\n|: 1 2 3 4 | [1. 3 2 1 - :|\n@page 2\n@tempo 96\n@time 2/4\n[2. 1 - ||';
  await page.evaluate(text=>{
    scoreInput.value=text;updateScore();setScorePane('score');setScoreView('source');
  },example);
  const meta=page.locator('#scorePreview .jp-meta').first();
  await page.locator('#scorePreview .jp-volta').last().waitFor();
  assert.deepEqual(await meta.locator('.jp-meta-item').allTextContents(),['1=G','4/4']);
  assert.equal(await page.locator('#scorePreview .jp-volta').count(),2);
  const repeats=await page.locator('#scorePreview .jp-repeat').evaluateAll(halves=>halves.map(half=>{
    const bar=half.getBoundingClientRect(),[a,b]=Array.from(half.querySelectorAll('.jp-repeat-dots i'),el=>el.getBoundingClientRect());
    const heavy=half.querySelector('.jp-repeat-heavy').getBoundingClientRect(),thin=half.querySelector('.jp-repeat-thin').getBoundingClientRect();
    return {opens:a.left>thin.left&&thin.left>heavy.left,closes:a.left<thin.left&&thin.left<heavy.left,
      clear:heavy.width>thin.width&&a.bottom<b.top&&Math.abs(a.top+b.bottom-bar.top-bar.bottom)<1};
  }));
  assert.deepEqual(repeats,[{opens:true,closes:false,clear:true},{opens:false,closes:true,clear:true}]);
  assert.ok(await page.locator('#scorePreview .jp-volta').evaluateAll(marks=>marks.every(mark=>{
    const box=mark.getBoundingClientRect(),row=mark.closest('.jp-line');
    return box.top>=row.getBoundingClientRect().top-1&&box.bottom<row.querySelector('.jp-digit').getBoundingClientRect().top;
  })),'endings clear the notes and stay inside the row');
  await page.locator('#printScore').evaluate(button=>button.click());
  await first.locator('.jp-volta').first().waitFor();
  await page.locator('#pdfReflow').evaluate(toggle=>{if(toggle.selected)toggle.click()});
  await page.waitForFunction(()=>document.querySelectorAll('.score-print-page').length===2);
  assert.doesNotMatch(await first.innerText(),/120|中音/);
  assert.match(await pages.last().innerText(),/♩=96/);
  assert.match(await pages.last().innerText(),/2\/4/);
  await page.setViewportSize({width:1280,height:720});
  await page.locator('[data-group="marks"]>summary').click();
  await page.waitForFunction(()=>{
    const s=document.querySelector('.print-settings');
    if(!s||getComputedStyle(s).overflowY!=='auto'||s.scrollHeight<=s.clientHeight)return false;
    s.scrollTop=s.scrollHeight;
    return s.scrollTop>0&&document.querySelector('[data-group="fonts"]>summary').getBoundingClientRect().bottom<=s.getBoundingClientRect().bottom+1;
  });
  await page.setViewportSize({width:375,height:780});
  await page.locator('.print-settings>summary').click();
  for(const key of ['flow','marks','fonts']){
    const section=page.locator('[data-group="'+key+'"]');
    await section.locator('summary').click();
    await page.waitForFunction(key=>{
      const group=document.querySelector('.print-group[open]'),panel=document.querySelector('.score-print-controls');
      return group?.dataset.group===key&&document.querySelectorAll('.print-group[open]').length===1&&
       group.getBoundingClientRect().top>=panel.getBoundingClientRect().top-1&&panel.scrollWidth<=panel.clientWidth+1;
    },key);
  }
  await page.locator('.score-print-dialog [data-save]').click({trial:true});
  await page.locator('.score-print-dialog [data-close]').click();

  // Dense labelled five-line staff in compact & dense print previews must keep every barline inside its SVG viewBox.
  await page.setViewportSize({width:1280,height:940});
  const denseStaff="@title 晴雯曲\n@key 1=G\n@time 4/4\n@part 胡 · 二胡\n"+
    ('[胡] 6/5/ 3/2/ 1 - | 5/6/ 5/3/ 2/3/ 5/6/ | 3//2//1//2// 3/5/ 6.5/ | 0//0//0//0// 5/6/ 1\'/6/ 5/3/ |\n').repeat(8);
  await page.evaluate(text=>{scoreInput.value=text;updateScore();setScoreView('staff')},denseStaff);
  await page.locator('#staffOutput svg').first().waitFor();
  await page.locator('#printScore').evaluate(button=>button.click());
  await first.locator('svg .abcjs-bar').first().waitFor();
  await page.locator('#pdfMeasures').evaluate(toggle=>{if(!toggle.selected)toggle.click()});
  const rowsByEdition={};
  for(const ed of ['compact','dense']){
    await page.locator('.print-edition app-option-select').evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('change'))},ed);
    await page.waitForFunction(v=>document.querySelector('.score-print-page .print-sheet')?.dataset.edition===v&&document.querySelectorAll('.score-print-page .staff-measure-number').length>0,ed);
    const check=await page.locator('.score-print-page .print-row').evaluateAll(frames=>{
      const svgs=frames.map(f=>f.querySelector('svg')).filter(Boolean);
      return {
        rows:svgs.filter(s=>s.querySelector('.abcjs-bar')).length,
        clipped:svgs.filter(svg=>{
          const ink=svg.getBBox(),vb=svg.viewBox.baseVal;
          return ink.width>0&&(ink.x<vb.x-1||ink.x+ink.width>vb.x+vb.width+1||ink.y<vb.y-1||ink.y+ink.height>vb.y+vb.height+1);
        }).length,
        rowClipped:frames.filter(frame=>{
          const row=frame.firstElementChild,svg=row?.querySelector('svg');
          if(!svg)return false;
          const sh=svg.getBoundingClientRect().height;
          return row.getBoundingClientRect().height<sh-1||frame.getBoundingClientRect().height<sh-1;
        }).length
      };
    });
    assert.equal(check.clipped,0,`printed staff SVGs (${ed}) must not clip notes, barlines, or measure numbers`);
    assert.equal(check.rowClipped,0,`printed staff containers (${ed}) must not vertically clip their SVG`);
    rowsByEdition[ed]=check.rows;
  }
  assert.ok(rowsByEdition.dense<rowsByEdition.compact,'dense edition packs more bars per line than compact: '+JSON.stringify(rowsByEdition));
  await page.close();
}

async function testScoreAgent(browser,url,errors){
  const page=await browser.newPage({viewport:{width:375,height:780},hasTouch:true});
  page.on('pageerror',error=>errors.push(error.message));
  const source="@title 晴雯曲\n@key 1=G\n@part 胡 · 二胡\n[胡] |: 1' - 7/6/ 3/5/ |\n[胡] 6 - - - :|";
  const input=page.locator('#scoreInput'),draft=page.locator('#agentDraft textarea');
  const open=page.locator('#editAgent'),apply=page.locator('#agentApply'),generate=page.locator('#agentGenerate');
  const requests=[],release=Promise.withResolvers();
  await page.route('https://model.invalid/**',async route=>{
    requests.push(route.request().postDataJSON());
    if(requests.length===2)await release.promise;
    await route.fulfill({json:{choices:[{message:{content:'```text\n5 -\n```'}}]}});
  });
  await page.goto(url+'/#score');
  await input.evaluate((field,text)=>{field.value=text;field.dispatchEvent(new Event('input'))},source);
  await page.locator('#editView').click();
  await page.locator('.edit-line[data-i="3"]').evaluate(line=>{line.focus();line.setSelectionRange(7,11)});
  await open.click();
  assert.equal(await page.locator('#agentOriginal').textContent(),"1' -");
  assert.ok(await generate.locator('button').isDisabled());
  await page.keyboard.press('Escape');
  await page.evaluate(()=>ScoreOCR.saveConfig({active:'test',profiles:[{id:'test',model:'Mock',apiKey:'test-key',baseUrl:'https://model.invalid/v1'}]}));
  await open.click();
  await page.locator('#agentInstruction textarea').fill('首音改成5');
  await generate.click();
  await page.waitForFunction(()=>document.getElementById('agentDraft').value==='5 -');
  assert.ok(requests[0].messages[0].content.includes('乐谱文本格式 v1'));
  const context=JSON.parse(requests[0].messages[1].content);
  assert.equal(context.完整谱文,source);
  assert.equal(context.选区原文,"1' -");
  assert.equal(await input.inputValue(),source);
  await apply.click();
  const edited=source.replace("1' -",'5 -');
  assert.equal(await input.inputValue(),edited);
  await open.click();
  await page.locator('#agentInstruction textarea').fill('升高八度');
  const pending=page.waitForRequest('https://model.invalid/**');
  await generate.click();
  await pending;
  await generate.click();
  release.resolve();
  await page.waitForFunction(()=>document.getElementById('agentGenerate').textContent==='生成改稿');
  assert.equal(await draft.inputValue(),'');
  await page.locator('#agentRange').click();
  await page.locator('#agentLast input').fill('5');
  await page.locator('#agentSet').click();
  assert.equal(await page.locator('#agentOriginal').textContent(),edited.split('\n').slice(3).join('\n'));
  await draft.fill('不是谱文');
  assert.ok(await apply.locator('button').isDisabled());
  await draft.fill('[胡] |: 3 - - - |\n[胡] 2 - - - :|');
  await page.locator('.edit-line[data-i="3"]').evaluate(line=>{line.value+=' 0'});
  await apply.click();
  assert.match(await page.locator('#agentStatus').textContent(),/谱文已变化/);
  assert.equal(await input.inputValue(),edited);
  await page.keyboard.press('Escape');
  await page.locator('#viewerClose').click();
  await page.evaluate(()=>window.setScorePane('text'));
  await input.evaluate((field,text)=>{
    field.value=text;
    field.dispatchEvent(new Event('input'));
    field.focus();
    field.setSelectionRange(text.indexOf("1' -"),text.indexOf(' :|'));
  },source);
  await page.locator('#textAgent').click();
  await draft.fill('3 - - - |\n[胡] 2 - - -');
  await apply.click();
  assert.equal(await input.inputValue(),source.slice(0,source.indexOf("1' -"))+'3 - - - |\n[胡] 2 - - - :|');
  await page.close();
}
// Modified by AI on 2027-01-01 00:52:32
