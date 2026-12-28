const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
function setup(hash='',stored={},extraWindow={}){
 const classes=new Set(),media={matches:true,addEventListener(type,fn){this.changed=fn}},body={dataset:{},classList:{contains:name=>classes.has(name),toggle:(name,on)=>{on?classes.add(name):classes.delete(name)}}};
 const disk=new Map(Object.entries(stored)),listeners={},document={body,activeElement:null,addEventListener(type,fn){listeners[type]=fn}},elements={},sub={hidden:true};
 const compact=()=>!media.matches||classes.has('nav-collapsed');
 function button(id,tool){
  const b={id,hidden:false,dataset:tool?{tool}:{},attrs:{},tabIndex:-1,getAttribute(k){return this.attrs[k]??null},setAttribute(k,v){this.attrs[k]=v},
   getClientRects(){return !this.hidden&&(tool?!sub.hidden:id==='navCollapse'?media.matches:id==='toolsTab'||id.startsWith('compact')?compact():!compact())?[{}]:[]},
   closest(){return this},focus(){if(this.getClientRects().length){document.activeElement=this;listeners.focusin?.({target:this})}},click(){this.onclick?.()}};
  elements[id]=b;return b;
 }
 const main=['score','pdf','concert','tools','instrument','practice','fingering','metronome','tuner','scoreSend','erhu','imagePdf','settings'].map(n=>button(n+'Tab'));
 const compactTabs=['score','pdf','concert','tools','settings'].map(n=>{
  const b=n==='tools'?elements.toolsTab:button('compact'+n[0].toUpperCase()+n.slice(1)+'Tab');
  b.dataset.destination=n;return b;
 });
 main.splice(main.indexOf(elements.toolsTab),1);
 main.push(...compactTabs);
 elements.mainDrawer={};elements.compactNavigation={children:compactTabs};elements.navToolsGroup={hidden:false};
 const children=['instrument','practice','fingering','metronome','tuner','scoreSend','erhu','imagePdf'].map(n=>button('sub-'+n,n));button('navCollapse');
 for(const name of ['instrument','score','practice','fingering','metronome','tuner','scoreSend','erhu','imagePdf','pdf','concert','settings'])elements[name+'Panel']={hidden:true};
 document.getElementById=id=>elements[id];document.querySelector=()=>sub;
 document.querySelectorAll=selector=>selector.startsWith('nav')?main:children;
 const location={hash};
 const localStorage={getItem:k=>disk.get(k)??null,setItem:(k,v)=>disk.set(k,v),removeItem:k=>disk.delete(k)};
 const window={location,history:{state:null,replaceState(_state,_title,hash){location.hash=hash}},addEventListener(type,fn){listeners[type]=fn},matchMedia:()=>media,scrollTo(){},...extraWindow};const c=vm.createContext({window,document,localStorage});
 vm.runInContext(fs.readFileSync('web/navigation.js','utf8'),c);window.AppNavigation.init();
 function key(b,name,extra={}){let prevented=false;b.onkeydown({key:name,currentTarget:b,preventDefault(){prevented=true},...extra});return prevented}
 function blurHidden(){if(document.activeElement?.getClientRects&&!document.activeElement.getClientRects().length)document.activeElement=body}
 function resize(wide){media.matches=wide;blurHidden();media.changed()}
 function collapse(on){on?classes.add('nav-collapsed'):classes.delete('nav-collapsed');blurHidden();window.AppNavigation.sync()}
 function current(name){
  assert.equal(body.dataset.tab,name);
  assert.deepEqual(Object.keys(elements).filter(n=>n.endsWith('Panel')&&!elements[n].hidden),[name+'Panel']);
  const focusable=main.filter(b=>b.tabIndex===0);assert.equal(focusable.length,1);assert.ok(focusable[0].getClientRects().length);
  const activeTools=children.filter(b=>b.tabIndex===0);assert.equal(activeTools.length,sub.hidden?0:1);
 }
 return {window,body,e:elements,main,children,sub,key,resize,collapse,current,document,listeners,disk};
}
const html=fs.readFileSync('web/index.html','utf8');
for(const panel of html.matchAll(/<section\b[^>]*role="tabpanel"[^>]*>/g))assert.match(panel[0],/\bhidden\b/,'no tab is painted before the route is selected');
setup().current('instrument');setup('#unknown').current('instrument');
for(const name of ['pdf','metronome','erhu','settings'])setup('#'+name).current(name);
const s=setup('#score');s.current('score');
// Expanded keyboard navigation follows the visible DOM order, including 谱库, rather than hidden proxies.
s.e.pdfTab.click();assert.equal(s.window.location.hash,'#pdf');setup(s.window.location.hash).current('pdf');s.e.scoreTab.click();
s.e.scoreTab.focus();s.key(s.e.scoreTab,'ArrowDown');s.current('pdf');assert.equal(s.document.activeElement,s.e.pdfTab);
s.key(s.e.pdfTab,'End');s.current('settings');s.key(s.e.settingsTab,'Home');s.current('score');
s.e.fingeringTab.click();s.e.fingeringTab.focus();s.current('fingering');assert.equal(s.sub.hidden,true);
// Collapsing keeps the active tool reachable, shows all four alternatives and moves hidden focus to 工具.
s.collapse(true);s.current('fingering');assert.equal(s.sub.hidden,false);assert.equal(s.document.activeElement,s.e.toolsTab);assert.equal(s.e.toolsTab.attrs['aria-controls'],'fingeringPanel');
s.e.scoreTab.click();s.current('score');assert.equal(s.sub.hidden,true);s.e.toolsTab.click();s.current('fingering');
s.e['sub-practice'].click();s.current('practice');s.e.compactPdfTab.focus();s.key(s.e.compactPdfTab,'ArrowRight');s.current('concert');s.key(s.e.compactConcertTab,'ArrowRight');s.current('practice');s.e['sub-fingering'].click();s.e.toolsTab.focus();s.current('fingering');assert.equal(s.document.activeElement,s.e.toolsTab);
s.e['sub-fingering'].focus();s.key(s.e['sub-fingering'],'ArrowRight');s.current('metronome');assert.equal(s.document.activeElement,s.e['sub-metronome']);
s.key(s.e['sub-metronome'],'ArrowRight');s.current('tuner');
s.key(s.e['sub-tuner'],'End');s.current('imagePdf');s.key(s.e['sub-imagePdf'],'ArrowRight');s.current('instrument');
s.key(s.e['sub-instrument'],'ArrowLeft');s.current('imagePdf');s.key(s.e['sub-imagePdf'],'ArrowLeft');s.current('erhu');
// Re-expanding and crossing the desktop breakpoint must not strand focus on a hidden tab.
s.collapse(false);s.current('erhu');assert.equal(s.sub.hidden,true);assert.equal(s.document.activeElement,s.e.erhuTab);
s.resize(false);s.current('erhu');assert.equal(s.sub.hidden,false);assert.equal(s.document.activeElement,s.e.toolsTab);
s.e['sub-fingering'].click();s.e['sub-fingering'].focus();s.resize(true);s.current('fingering');assert.equal(s.document.activeElement,s.e.fingeringTab);
s.collapse(true);s.resize(false);s.resize(true);s.current('fingering');assert.equal(s.sub.hidden,false);
s.e.settingsTab.click();s.current('settings');s.resize(false);s.current('settings');assert.equal(s.sub.hidden,true);
assert.equal(s.key(s.e.settingsTab,'ArrowRight',{ctrlKey:true}),false);s.current('settings');
s.window.showTab('invalid');s.current('settings');s.window.AppNavigation.init();s.current('settings');
// Overflowing mobile strips scroll just far enough to expose the selected tool.
const stripCase=setup();
stripCase.resize(false);
const strip=stripCase.sub;
Object.assign(strip,{clientWidth:320,scrollWidth:500,scrollLeft:0,
 getBoundingClientRect:()=>({left:0,right:320}),
 querySelector:()=>stripCase.children.find(b=>b.attrs['aria-selected']==='true')});
stripCase.e['sub-imagePdf'].getBoundingClientRect=()=>({left:430-strip.scrollLeft,right:490-strip.scrollLeft});
stripCase.e['sub-instrument'].getBoundingClientRect=()=>({left:8-strip.scrollLeft,right:72-strip.scrollLeft});
stripCase.window.showTab('imagePdf');
assert.equal(strip.scrollLeft,178);
stripCase.window.showTab('instrument');
assert.equal(strip.scrollLeft,0);
// Custom navigation visibility: hide primary/tool items, keep settings fixed, hide tools group when all tools off.
const vis=setup('#settings');
vis.window.AppNavigation.setItemVisible('concert',false);
assert.equal(vis.e.concertTab.hidden,true);assert.equal(vis.e.compactConcertTab.hidden,true);
vis.window.AppNavigation.setItemVisible('settings',false);
assert.equal(vis.e.settingsTab.hidden,false);assert.equal(vis.e.compactSettingsTab.hidden,false);
vis.window.AppNavigation.setItemVisible('instrument',false);
assert.equal(vis.e.instrumentTab.hidden,true);assert.equal(vis.e['sub-instrument'].hidden,true);
assert.equal(vis.e.toolsTab.hidden,false);assert.equal(vis.e.navToolsGroup.hidden,false);
vis.e.toolsTab.click();vis.current('practice');
for(const id of vis.window.AppNavigation.tools)vis.window.AppNavigation.setItemVisible(id,false);
assert.equal(vis.e.toolsTab.hidden,true);assert.equal(vis.e.navToolsGroup.hidden,true);
vis.window.AppNavigation.resetVisible();
assert.equal(vis.e.concertTab.hidden,false);assert.equal(vis.e.toolsTab.hidden,false);
// Default route skips hidden destinations and falls back to settings if all others are hidden.
const fallback=setup('',{'flute.hiddenNav':JSON.stringify(['score','pdf','concert','instrument','practice','fingering','metronome','tuner','scoreSend','erhu','imagePdf'])});
fallback.current('settings');
// Browser toolbox mode hides library & concert until WebDAV is configured, then unlocks them live.
const webBox=setup('#concert',{},{Platform:{kind:'browser'}});
webBox.current('score');
assert.equal(webBox.window.AppNavigation.isBrowserToolbox(),true);
assert.equal(webBox.body.classList.contains('browser-toolbox'),true);
assert.equal(webBox.e.pdfTab.hidden,true);assert.equal(webBox.e.concertTab.hidden,true);
webBox.disk.set('flute.webdav.v1',JSON.stringify({url:'https://dav.example',user:'demo'}));
webBox.listeners['flute-dav-changed']();
assert.equal(webBox.window.AppNavigation.isBrowserToolbox(),false);
assert.equal(webBox.e.pdfTab.hidden,false);assert.equal(webBox.e.concertTab.hidden,false);
console.log('PASS: expanded/collapsed/phone/tablet tool access, visible keyboard order, remembered tool, selected panels, focus recovery, resize transitions, custom item visibility and browser toolbox WebDAV unlock.');
// Modified by AI on 2026-12-28 17:00:00
