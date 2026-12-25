'use strict';
// Workbench chrome: notation × key controls over the four legacy view buttons, pop-over menus, import dialog, symbol bar.
(() => {
const $ = (id) => document.getElementById(id);
const pressed = (id) => $(id) && $(id).getAttribute('aria-pressed') === 'true';
const panel = $('scorePanel');
let keySel = 'orig';
const keyMenu=$('keyMenu'),saveTransposed=$('saveTransposedScore');
const notationTabs=$('scoreNotationTabs');

// ---------- pop-over menus ----------
const closeMenus = window.AppControls.closeMenu;
for (const [trigger, panel] of [['exportBtn','exportMenu'], ['keyBtn','keyMenu']]) {
  window.AppControls.bindMenu($(trigger), $(panel));
}
const displayDialog=$('scoreDisplayDialog');
$('closeScoreDisplay').onclick=()=>displayDialog.close();
function displaySection(title,...controls){
 const section=document.createElement('section'),heading=document.createElement('h3');
 heading.textContent=title;
 section.append(heading,...controls);
 return section;
}
function bindDisplay(trigger,fields,prefix){
 const body=displayDialog.querySelector('.score-display-body');
 const viewer=prefix==='viewer',control=name=>$(prefix+name);
 const layout=document.createElement('div'),marks=document.createElement('div');
 const merge=control('MergeRests').closest('label');
 const appearance=merge.parentElement.querySelector('.score-appearance');
 const format=displaySection('谱面排版',appearance,merge);
 if(viewer)appearance.prepend($('viewerLayout').closest('.viewer-layout-controls'));
 else format.append($('fluteBar'));
 layout.append(format);
 marks.append(displaySection('读谱标记',control('MeasureNumbers').closest('.measure-controls'),
  control('BeatWrap'),control('RepeatHighlight').closest('label')));
 const erhu=displaySection('二胡辅助',control('ErhuKey').closest('label'));
 if(viewer)erhu.append($('viewerErhuWrap'),$('viewerErhuParts'));
 else erhu.append($('erhuTuning'),$('erhuBar'));
 marks.append(erhu);
 fields.append(layout,marks);
 fields.className='score-display-fields';body.append(fields);
 trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-controls',displayDialog.id);
 trigger.onclick=()=>{
  closeMenus();
  fields.hidden=false;layout.append($('displayPartsSection'));
  trigger.setAttribute('aria-expanded','true');
  displayDialog.addEventListener('close',()=>{
   fields.hidden=true;trigger.setAttribute('aria-expanded','false');
  },{once:true});
  displayDialog.showModal();
  body.scrollTop=0;
  window.refreshScoreMixer?.();
 };
}
bindDisplay($('dispBtn'),$('dispMenu'),'score');
$('helpBtn').onclick=()=>$('helpMenu').show();
$('closeSyntaxHelp').onclick=()=>$('helpMenu').close();
$('fExample').addEventListener('click',()=>$('helpMenu').close());
window.AppControls.bindMenu($('archiveSaveOptions'), $('archiveSaveMenu'), {focusFirst:true});
const moreBtn = $('scoreMoreBtn'), moreMenu = $('scoreMoreMenu');
if (moreBtn && moreMenu) {
 const syncMore = () => {
  for (const item of moreMenu.querySelectorAll('[data-score-action]')) {
   const target = $(item.dataset.scoreAction);
   item.hidden = !target || target.hidden;
   item.disabled = !!target?.disabled;
  }
 };
 moreBtn.addEventListener('click', syncMore, true);
 window.AppControls.bindMenu(moreBtn, moreMenu, {focusFirst:true});
 moreMenu.addEventListener('click', (event) => {
  const item = event.target.closest('[data-score-action]');
  if (!item || item.disabled) return;
  closeMenus();
  $(item.dataset.scoreAction)?.click();
 });
}
for (const id of ['copyScore', 'downloadScore', 'printScore', 'archiveScoreAs', 'archiveDetach']) if ($(id)) $(id).addEventListener('click', () => closeMenus());

// ---------- notation × key ----------
function current() {
const trans = pressed('viewTrans');
const staff = pressed('viewStaff') || (trans && window.scoreTransNotation());
const key = trans ? 'trans' : pressed('viewFlute') ? 'fixed' : pressed('viewStaff') ? keySel === 'trans' ? 'orig' : keySel : 'orig';
return { staff, key };
}
function optText(sel) { const o = sel && sel.selectedOptions[0]; return o ? o.textContent.trim() : ''; }
function render() {
const { staff, key } = current();
keySel = key;
const pane=panel.dataset.pane;
const active=pane==='text'?2:pane==='img'?3:staff?1:0;
Array.from(notationTabs.children).forEach((button,i)=>{button.selected=i===active});
for (const b of $('keyMenu').querySelectorAll('[data-key]')) b.setAttribute('aria-checked', String(b.dataset.key === key));
const transFields=$('keyTrans'),expanded=key==='trans',wasHidden=transFields.hidden;
transFields.hidden=!expanded;
saveTransposed.hidden=!expanded||!lastConverted?.hasMusic;
if(wasHidden!==transFields.hidden&&keyMenu.classList.contains('anchored-menu'))window.AppSheets.placeBeside(keyMenu,$('keyBtn'));
const section=$('transSection').value;
const target=optText($('transKey')).replace(/^1\s*=\s*/, '');
const label = key === 'trans' ? (section&&section!=='all'?`第 ${Number(section)+1} 段 → `:'转 ')+'1='+target : key === 'fixed' ? '音名谱 1=C' : '原调 1=' + optText($('songKey')).replace(/^1\s*=\s*/, '');
$('keyBtnLabel').textContent = label;
$('keyBtn').classList.toggle('on', key !== 'orig');
}
function apply(staff, key) {
setPane('score');
keySel = key;
if (key === 'trans') {
if (window.scoreTransNotation() !== staff) window.scoreTransNotation(staff);
if (!pressed('viewTrans')) window.setScoreView('trans');
} else if (staff) { if (!pressed('viewStaff')) window.setScoreView('staff'); }
else window.setScoreView(key === 'fixed' ? 'flute' : 'source');
render();
}
$('notationJp').onclick = () => apply(false, current().key);
$('notationStaff').onclick = () => apply(true, current().key);
for (const b of keyMenu.querySelectorAll('[data-key]')) b.onclick = () => { apply(current().staff, b.dataset.key); if (b.dataset.key !== 'trans') closeMenus(); };
saveTransposed.onclick=async()=>{
 const input=$('scoreInput'),original=input.value;
 saveTransposed.disabled=true;
 try{
  const draft=window.makeTransposedScore();
  closeMenus(true);
  if(await window.saveScoreArchive(false,draft)&&input.value===original){
   const status=$('copyStatus').textContent;
   input.value=draft.text;
   updateScore();
   window.setScoreView(current().staff?'staff':'source');
   $('copyStatus').textContent=status;
  }
 }catch(error){closeMenus(true);await AppDialogs.notice(error.message,'无法更改谱面')}
 finally{saveTransposed.disabled=false}
};
for (const id of ['viewFlute', 'viewSource', 'viewStaff', 'viewTrans']) new MutationObserver(render).observe($(id), { attributes: true, attributeFilter: ['aria-pressed'] });
for (const id of ['songKey', 'transKey', 'transMode', 'transSection']) $(id).addEventListener('change', () => setTimeout(render));
// @key in the text sets songKey without a change event; every re-render of the score refreshes the label.
for (const id of ['scorePreview', 'scoreOutput']) if ($(id)) new MutationObserver(render).observe($(id), { childList: true });
render();

// ---------- import dialog ----------
const dlg = $('importDialog');
const openImport = () => { closeMenus(); if (!dlg.open) dlg.showModal(); };
$('openImport').onclick = openImport;
$('importClose').onclick = () => dlg.close();
dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
$('importPaste').onclick = () => { dlg.close(); setPane('text'); $('pasteDraft').click(); $('scoreInput').focus(); };
$('importLibrary').onclick = () => { dlg.close(); if (typeof window.showTab === 'function') window.showTab('pdf'); else $('pdfTab').click(); $('pdfImportTab').click(); };
function showImportGuide(show){
 const wasGuide=!$('importGuide').hidden;
 $('importGuide').hidden=!show;
 $('importBack').hidden=!show;
 for(const id of ['importHelp','ocrSection','importOther'])$(id).hidden=show;
 const external=$('ocrMode').value==='manual';
 $('importHead').textContent=show?(external?'用外部 AI 识谱':'用模型 API 识谱'):'导入乐谱';
 if(show){
  const range=$('ocrScope').value==='part'?'分谱':'总谱',kind=$('ocrKind').value==='staff'?'五线谱':'简谱';
  $('guideIntro').textContent=external?'用能读图的 AI 助手就行。提示词会教它按笛调之间的格式写谱。':'配置一次支持读图的模型，就能在笛调之间直接识谱。';
  $('guideFirst').textContent=external?'选好范围，复制提示词':'选一张清晰的谱图';
  $('guidePrepare').textContent='已选「'+range+' · '+kind+'」。只要一种乐器选分谱，保留所有乐器选总谱。'+(external?'选好后点「复制提示词」。':'按原图选简谱或五线谱。');
  $('guideSend').textContent=external?'把图和提示词发给 AI':'连接识谱模型';
  $('guideSendHow').textContent=external?'新建 AI 对话，上传原谱图片，再粘贴提示词并发送。这里选的图不会自动发给 AI。':'在「添加模型配置」里填入接口地址、API Key 和模型名。已有模型可直接选。';
  $('guideFinish').textContent=external?'回到笛调之间粘贴谱文':'开始识别，核对谱面';
  $('guideCheck').textContent=external?'复制 AI 返回的完整谱文，保留 @ 开头的行。点「粘贴 AI 结果」替换当前谱文，再对照原图校对。':'点「开始识别」把图片发给所选模型。完成后对照原图检查音高、节奏和小节线。';
  $('guideAction').textContent=external?'复制提示词':'选择谱面图片';
 }
 dlg.scrollTop=0;
 if(dlg.open && wasGuide!==show){
  const dx=show?24:-24;
  for(const node of show?[$('importGuide')]:[$('ocrSection'),$('importOther')])window.AppControls?.animate(node,[{translate:`${dx}px 0`,opacity:0},{translate:'0 0',opacity:1}]);
  if(show)window.AppControls?.animate($('importBack'),[{scale:.82,opacity:0},{scale:1,opacity:1}],180);
 }
 if(dlg.open)$(show?'importHead':'importHelp').focus({preventScroll:true});
}
$('importHelp').onclick=()=>showImportGuide(true);
$('importBack').onclick=$('guideReturn').onclick=()=>showImportGuide(false);
$('guideAction').onclick=()=>{
 showImportGuide(false);
 if($('ocrMode').value==='manual'){
  $('copyPromptAuto').focus();
  $('copyPromptAuto').click();
 }else $('imageFile').click();
};
dlg.addEventListener('cancel',e=>{
 if(!$('importGuide').hidden){e.preventDefault();showImportGuide(false)}
});
dlg.addEventListener('close',()=>{if(!$('importGuide').hidden)showImportGuide(false)});
window.openScoreImport = openImport;

// Source and notation views share a toolbar and keep the same editor and playback session.
const sourcePane = panel.querySelector('.score-controls');
const sourceButtons = notationTabs.querySelectorAll('[data-pane]');
let closeOriginal;
function setPane(p) {
 closeOriginal?.();closeOriginal=null;
 panel.dataset.pane = scoreDraftPane = p;
 sourcePane.hidden = p === 'score';
 sourcePane.dataset.src = p;
 const original=sourcePane.querySelector('.src-image');original.hidden = p !== 'img';
 if(p==='img')closeOriginal=window.showScoreOriginal(original,window.scoreOriginal());
 else original.replaceChildren();
 render();
 persistScoreDraft();
}
for (const button of sourceButtons) button.onclick = () => { closeMenus(); setPane(button.dataset.pane); };
setPane(scoreDraftPane??($('scoreInput').value.trim()?'score':'text'));
window.setScorePane = setPane;

// ---------- symbol bar ----------
const input = $('scoreInput');
let caret = null;
input.addEventListener('blur', () => { caret = [input.selectionStart, input.selectionEnd]; });
function insertSym(field, ins, sel) {
const [s, e] = sel;
const chord = ins === '<>';
field.setRangeText(chord ? '<' + field.value.slice(s, e) + '>' : ins, s, e, 'end');
if (chord && s === e) field.setSelectionRange(s + 1, s + 1);
field.focus();
field.dispatchEvent(new Event('input', { bubbles: true }));
}
const symBar = document.querySelector('.score-controls .sym-bar');
const symbols=[
 ['cresc','＜','渐强'],['dim','＞','渐弱'],['levels','mf','力度'],
 ['accent','>','重音'],['stacc','▾','顿音'],
 ['fermata','𝄐','延长记号'],['tr','tr','颤音'],['~','∽','波音'],['breath','V','换气']
];
for(const [mark,glyph,label] of symbols){
 const button=document.createElement('md-text-button'),icon=document.createElement('b'),caption=document.createElement('small');
 button.type='button';button.dataset.mark=mark;button.setAttribute('aria-label',label);
 icon.textContent=glyph;caption.textContent=label;const content=document.createElement('span');content.append(icon,caption);button.append(content);symBar.append(button);
}
function bindSymbols(bar,apply){
 const trigger=bar.querySelector('[data-mark=levels]'),menu=document.createElement('div');
 menu.id=bar.classList.contains('viewer-sym')?'viewerDynamicsMenu':'scoreDynamicsMenu';
 menu.className='pop-menu dynamics-menu';menu.hidden=true;menu.setAttribute('role','group');menu.setAttribute('aria-label','选择力度');
 for(const [symbol,label] of [['ppp','极弱'],['pp','很弱'],['p','弱'],['mp','中弱'],['mf','中强'],['f','强'],['ff','很强'],['fff','极强']]){
  const option=document.createElement('md-text-button'),glyph=document.createElement('b'),text=document.createElement('small');
  option.type='button';option.dataset.mark=symbol;glyph.textContent=symbol;text.textContent=label;
  option.setAttribute('aria-label',symbol+' '+label);option.append(glyph,text);menu.append(option);
 }
 bar.after(menu);
 window.AppControls.bindMenu(trigger,menu,{focusFirst:true});
 function applyButton(button){
  const status=bar.classList.contains('viewer-sym')?$('viewerEditStatus'):$('symbolStatus');
  try{apply(button);if(status.id==='symbolStatus')status.textContent=''}
  catch(error){status.textContent=error.message}
 }
 bar.addEventListener('mousedown',event=>{if(event.target.closest('md-text-button'))event.preventDefault()});
 bar.addEventListener('click',event=>{
  const button=event.target.closest('md-text-button');if(button&&button!==trigger)applyButton(button);
 });
 menu.addEventListener('click',event=>{
  const option=event.target.closest('md-text-button');if(!option)return;
  window.AppControls.closeMenu(true);applyButton(option);
 });
 bar.addEventListener('wheel',event=>{
  if(!event.deltaY||event.deltaX||event.ctrlKey||bar.scrollWidth<=bar.clientWidth)return;
  const before=bar.scrollLeft;bar.scrollLeft+=event.deltaY;
  if(bar.scrollLeft!==before)event.preventDefault();
 },{passive:false});
}
bindSymbols(symBar,button=>{
 const sel=document.activeElement===input?[input.selectionStart,input.selectionEnd]:caret||[input.selectionStart,input.selectionEnd];
 if(!button.dataset.mark)return insertSym(input,button.dataset.ins,sel);
 const text=Jianpu.markSelection(input.value,...sel,button.dataset.mark);
 const added=text.length-input.value.length;
 input.value=text;input.focus();input.setSelectionRange(sel[0],sel[1]+added);
 input.dispatchEvent(new Event('input',{bubbles:true}));
});
// The comparison editor has one input per source line. Shift-click extends a selection across rows.
(()=>{
 const body=$('viewerBody'),bar=symBar.cloneNode(true);bar.classList.add('viewer-sym');
 let line=null,range=null,anchor=null;
 body.addEventListener('pointerdown',event=>{
  if(!event.target.matches('.edit-line'))return;
  anchor=event.shiftKey&&line?.isConnected&&event.target!==line?{line,pos:line.selectionStart}:null;
  if(anchor){event.target.focus({preventScroll:true});event.target.setSelectionRange(0,0)}
  range=null;body.querySelectorAll('.edit-range').forEach(el=>el.classList.remove('edit-range'));
 },true);
 body.addEventListener('focusin',event=>{
  if(!event.target.matches('.edit-line'))return;
  if(line!==event.target&&range){
   range=null;body.querySelectorAll('.edit-range').forEach(el=>el.classList.remove('edit-range'));
  }
  line=event.target;
 });
 body.addEventListener('click',event=>{
  if(!anchor||!event.target.matches('.edit-line'))return;
  range=[anchor,{line:event.target,pos:event.target.selectionEnd}];anchor=null;
  const indices=range.map(point=>Number(point.line.dataset.i));
  for(const field of body.querySelectorAll('.edit-line')){
   const i=Number(field.dataset.i);field.classList.toggle('edit-range',i>=Math.min(...indices)&&i<=Math.max(...indices));
  }
 });
 for(const button of bar.querySelectorAll('md-text-button'))button.title=button.getAttribute('aria-label');
 $('scoreViewer').append(bar);
 function selection(){
  if(!line?.isConnected)line=body.querySelector('.edit-line.edit-selected')||body.querySelector('.edit-line:not(.meta):not(.blank)');
  if(!line)return null;
  const fields=[...body.querySelectorAll('.edit-line')].sort((a,b)=>a.dataset.i-b.dataset.i);
  const values=fields.map(field=>field.value),text=values.join('\n');
  const offset=field=>values.slice(0,Number(field.dataset.i)).reduce((sum,value)=>sum+value.length+1,0);
  const base=offset(line);
  const bounds=range?.every(p=>p.line.isConnected)?range.map(p=>offset(p.line)+p.pos).sort((a,b)=>a-b):[base+line.selectionStart,base+line.selectionEnd];
  return {fields,text,bounds,base,length:line.value.length};
 }
 window.bindScoreEditAgent(selection);
 bindSymbols(bar,button=>{
  const current=selection();
  if(!current)return;
  if(!button.dataset.mark)return insertSym(line,button.dataset.ins,[line.selectionStart,line.selectionEnd]);
  const {fields,text,bounds}=current;
  const result=Jianpu.markSelection(text,...bounds,button.dataset.mark).split('\n');
  fields.forEach((field,i)=>{if(field.value!==result[i])field.value=result[i]});
  line.focus({preventScroll:true});line.dispatchEvent(new Event('input',{bubbles:true}));range=null;
 });
})();
// ---------- full-screen viewer: display options in one pop-over (design: 「显示：小节号 · 二胡」) ----------
(() => {
const opts = document.querySelector('.viewer-options');
if (!opts) return;
const wrap = document.createElement('div'); wrap.className = 'menu-wrap viewer-disp';
const btn = document.createElement('md-outlined-button'); btn.type = 'button'; btn.id = 'viewerDispBtn'; btn.setAttribute('aria-haspopup', 'true'); btn.setAttribute('aria-expanded', 'false');
const menu = document.createElement('div'); menu.id = 'viewerDispMenu'; menu.hidden = true;
wrap.append(btn); opts.append(wrap);
function label() {
const on = [$('viewerReflow') && $('viewerReflow').selected && '连续排版', $('viewerMeasureNumbers') && $('viewerMeasureNumbers').selected && '小节号', $('viewerErhu') && $('viewerErhu').selected && !$('viewerErhuWrap').hidden && '二胡指法', $('viewerErhuKey').selected && '二胡定调', $('viewerBeatGuide').selected && !$('viewerBeatWrap').hidden && '节拍线', $('viewerRepeatHighlight').selected && '反复记号配色'].filter(Boolean);
btn.textContent = '显示';
btn.classList.toggle('on', on.length > 0);
btn.title = on.length ? '已开启：' + on.join('、') : '谱面显示选项';
btn.setAttribute('aria-label', '显示，' + btn.title);
}
bindDisplay(btn,menu,'viewer');
menu.addEventListener('change', label);
btn.addEventListener('click', label);
const observer = new MutationObserver(label);
for (const id of ['viewerErhuWrap','viewerBeatWrap']) observer.observe($(id), { attributes: true, attributeFilter: ['hidden'] });
label();
})();

// ---------- full-screen viewer: same notation × key model ----------
(() => {
$('editViewHelp').onclick=()=>AppDialogs.notice('左侧编辑谱文，右侧自动更新谱面。有原谱时，可切换到「原谱」核对。\n\n选中谱文后，用底部工具栏添加力度或其他记号。按住 Shift 再点另一行，可跨行选择。\n\n要修改一段旋律，先选中对应谱文，再点「AI 改谱」。','对照编辑');
const tabs = document.querySelector('.viewer-tabs');
if (!tabs) return;
const vp = (id) => $(id).getAttribute('aria-pressed') === 'true';
const box = document.createElement('div');
box.className = 'viewer-model'; box.dataset.controls = 'compact';
box.innerHTML = '<md-outlined-segmented-button-set class="material-tabs viewer-notation" aria-label="记谱法"><md-outlined-segmented-button no-checkmark data-n="jp" label="简谱"></md-outlined-segmented-button><md-outlined-segmented-button no-checkmark data-n="staff" label="五线谱"></md-outlined-segmented-button></md-outlined-segmented-button-set>'
+ '<app-option-select id="viewerKey" aria-label="调"><select><option value="orig">原调</option><option value="fixed">音名谱 1=C</option><option value="trans">转调</option></select></app-option-select>';
tabs.after(box); tabs.hidden = true;
const sel = box.querySelector('app-option-select'), seg = box.querySelectorAll('[data-n]');
let vKey = 'fixed';
const shortKey=matchMedia('(max-width:420px)');
shortKey.addEventListener('change',sync);
function state() {
const trans = vp('viewerTrans');
const staff = vp('viewerStaff') || (trans && window.scoreTransNotation());
const key = trans ? 'trans' : vp('viewerFlute') ? 'fixed' : vp('viewerStaff') ? (vKey === 'trans' ? 'orig' : vKey) : 'orig';
return { staff, key };
}
function sync() {
const { staff, key } = state(); vKey = key;
for (const b of seg) b.setAttribute('aria-pressed', String((b.dataset.n === 'staff') === staff));
sel.value = key;
const t = optText($('transKey')).replace(/^1\s*=\s*/, '');
sel.options[2].textContent = t ? '转 1=' + t : '转调';
sel.options[1].dataset.display=shortKey.matches?'1=C':'';
sel.options[2].dataset.display=shortKey.matches&&t?'转'+t:'';
}
function go(staff, key) {
vKey = key;
if (key === 'trans') {
if (window.scoreTransNotation() !== staff) window.scoreTransNotation(staff);
$('viewerTrans').click();
} else if (staff) $('viewerStaff').click();
else $(key === 'fixed' ? 'viewerFlute' : 'viewerSource').click();
sync();
}
for (const b of seg) b.onclick = () => go(b.dataset.n === 'staff', state().key);
sel.onchange = () => go(state().staff, sel.value);
for (const id of ['viewerFlute', 'viewerSource', 'viewerStaff', 'viewerTrans']) new MutationObserver(sync).observe($(id), { attributes: true, attributeFilter: ['aria-pressed'] });
sync();
})();

// ---------- parse errors: mirror into the text pane with a jump-to-line action ----------
(() => {
const err = $('scoreError'), inline = $('scoreErrorInline'), ta = $('scoreInput');
// Red band behind the faulty line (the textarea is transparent over it), kept in place while scrolling.
const band = document.createElement('div'), warningBand = document.createElement('div');
band.className = 'err-band';
warningBand.className = 'err-band warning-band';
for (const el of [band, warningBand]) {
  el.hidden = true; el.ariaHidden = 'true';
  ta.closest('.editor-wrap')?.prepend(el);
}
function place() {
  const cs = getComputedStyle(ta), lh = parseFloat(cs.lineHeight) || 28;
  for (const el of [band, warningBand]) {
    if (el.hidden) continue;
    el.style.top = (parseFloat(cs.paddingTop) + (el.line - 1) * lh - ta.scrollTop) + 'px';
    el.style.height = lh + 'px';
  }
}
ta.addEventListener('scroll', place);
ta.addEventListener('input', () => { warningBand.hidden = true; });
function jump(n, advisory = false) {
  const lines = ta.value.split('\n');
  if (n < 1 || n > lines.length) return;
  let start = 0;
  for (let i = 0; i < n - 1; i++) start += lines[i].length + 1;
  const end = start + lines[n - 1].length;
  window.setScorePane?.('text');
  ta.scrollIntoView({block:'center'});
  ta.focus({preventScroll:true}); ta.setSelectionRange(start, end);
  const lh = parseFloat(getComputedStyle(ta).lineHeight) || 28;
  ta.scrollTop = Math.max(0, (n - 3) * lh);
  if (advisory) { warningBand.line = n; warningBand.hidden = false; place(); }
}
window.focusScoreLine = jump;
function sync() {
const msg = err.hidden ? '' : err.textContent.trim();
ta.classList.toggle('has-error', !!msg);
inline.hidden = !msg; inline.replaceChildren();
const m = msg.match(/第\s*(\d+)\s*行/);
band.hidden = !m; if (m) { band.line = Number(m[1]); place(); }
if (!msg) return;
const text = document.createElement('span'); text.textContent = msg; inline.append(text);
if (m) { const b = document.createElement('md-text-button'); b.type = 'button'; b.className = 'small-btn'; b.textContent = '跳到第 ' + m[1] + ' 行'; b.onclick = () => jump(Number(m[1])); inline.append(b); }
}
new MutationObserver(sync).observe(err, { attributes: true, attributeFilter: ['hidden'], childList: true, characterData: true, subtree: true });
sync();
})();

// ---------- multi-part scores: one 声部 pop-over ----------
(() => {
const bar = $('partBar'), play = $('scorePartPlayback'), disp = $('dispBtn');
if (!bar || !disp) return;
const wrap = document.createElement('div'); wrap.className = 'menu-wrap parts-wrap';
wrap.innerHTML = '<md-outlined-button type="button" id="partsBtn" aria-haspopup="true" aria-expanded="false" trailing-icon><svg slot="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="out-pill-k">声部</span><span id="partsBtnLabel"></span></md-outlined-button><div id="partsMenu" class="pop-menu parts-menu" hidden></div>';
disp.parentElement.before(wrap);
const btn = $('partsBtn'), menu = $('partsMenu');
menu.append(bar, play);
window.AppControls.bindMenu(btn, menu);
function sync() {
wrap.hidden = bar.hidden;
const o = $('partSelect').selectedOptions[0];
$('partsBtnLabel').textContent = o ? o.textContent.trim() : '';
}
new MutationObserver(sync).observe(bar, { attributes: true, attributeFilter: ['hidden'] });
new MutationObserver(sync).observe($('partSelect'), { childList: true, subtree: true });
$('partSelect').addEventListener('change', sync);
document.addEventListener('click', () => setTimeout(sync), true);
sync();
})();

// ---------- text pane: help pop-over, text / original image, line numbers ----------
(() => {
new MutationObserver(()=>{if(panel.dataset.pane==='img')setPane('img')}).observe($('imagePreview'),{attributes:true,attributeFilter:['src','hidden']});
const ta = $('scoreInput'), gutter = $('lineGutter');
let count = 0;
function numbers() { const n = ta.value.split('\n').length; if (n !== count) { count = n; gutter.textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n'); } gutter.scrollTop = ta.scrollTop; }
ta.addEventListener('input', numbers); ta.addEventListener('scroll', () => { gutter.scrollTop = ta.scrollTop; });
new MutationObserver(numbers).observe(ta, { attributes: true });
setInterval(() => { if (!document.hidden && ta.offsetParent) numbers(); }, 800);
numbers();
})();

// ---------- workspace title and compact archive status ----------
(() => {
const piece = $('scorePieceTitle'), src = $('scoreArchiveSource'), ta = $('scoreInput');
const chip = document.createElement('span'); chip.id = 'wsStatus'; chip.className = 'ws-status'; src.after(chip);
const rename=$('renameScore');
function title(){
 const name=ArchiveWorkspace.titleField(ta.value)?.name||'未命名乐谱';
 if(piece.textContent!==name)piece.textContent=name;
 rename.title='修改曲名 · '+name;rename.setAttribute('aria-label',rename.title);
}
rename.onclick=async()=>{
 const field=ArchiveWorkspace.titleField(ta.value);
 const name=await AppDialogs.askName(field?.name,{title:'修改曲名',label:'曲名',accept:'确定',maxLength:Math.max(120,field?.name.length||0),validate:value=>{
   if(/[%％]/.test(value))return '谱文用百分号标记注释，请换一个写法';
   try{Jianpu.parse('@title '+value)}catch{return '请勿在曲名中插入谱文指令'}
 }});
 if(!name||name===field?.name)return;
 const current=ArchiveWorkspace.titleField(ta.value),end=current?.end??0;
 const suffix=current?(/^[%％]/.test(ta.value.slice(end))?' ':''):(ta.value?'\n':'');
 ta.setRangeText('@title '+name+suffix,current?.start??0,end,'preserve');
 ta.dispatchEvent(new Event('input',{bubbles:true}));title();
};
function status() {
const t = src.textContent.trim(); chip.title = t;
const linked = /关联|已保存/.test(t) && !/尚未/.test(t);
chip.textContent = linked ? '已存档' : '未存档'; chip.classList.toggle('saved', linked);
}
let timer; ta.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(title, 200); });
new MutationObserver(status).observe(src, { childList: true, characterData: true, subtree: true });

title(); status();
for (const id of ['scorePreview', 'scoreOutput']) if ($(id)) new MutationObserver(title).observe($(id), { childList: true });
// 设置 → 播放: default timbre as chips over the player's own select.
const tsel = $('timbreSelect'), tbox = $('settingsTimbres');
if (tsel && tbox) {
const paint = () => { for (const b of tbox.children) b.selected = b.dataset.value === tsel.value; };
for (const o of tsel.options) {
const b = document.createElement('md-filter-chip'); b.dataset.value = o.value; b.textContent = o.textContent;
b.onclick = () => { if (tsel.value === o.value) { b.selected = true; return; } tsel.value = o.value; tsel.dispatchEvent(new Event('change', { bubbles: true })); paint(); };
tbox.append(b);
}
tsel.addEventListener('change', paint); $('settingsTab').addEventListener('click', paint); paint();
}
// The save / copy message is a toast: it clears itself a few seconds after the last change.
const toast = $('copyStatus');
if (toast) { let t; new MutationObserver(() => { clearTimeout(t); if (toast.textContent && !/…$/.test(toast.textContent)) t = setTimeout(() => { toast.textContent = ''; }, 3500); }).observe(toast, { childList: true, characterData: true, subtree: true }); }
// Sidebar version tag (release builds only).
const ver = (document.querySelector('meta[name="app-version"]') || {}).content || '';
if ($('navVersion') && /^\d+\.\d+/.test(ver)) $('navVersion').textContent = ver.match(/^\d+\.\d+/)[0];
})();
})();
// Modified by AI on 2026-12-25 09:36:00
