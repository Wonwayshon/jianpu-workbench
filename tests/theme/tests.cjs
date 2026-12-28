const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const schemeScript=new vm.Script(fs.readFileSync('dist/web/vendor/material/colors.js','utf8'));
function setup({dark=false,stored={},blocked=false}={}){
 const disk=new Map(Object.entries(stored)),listeners={},root={dataset:{},style:{setProperty(k,v){this[k]=v}}},meta={setAttribute(k,v){this[k]=v}},native=[];
 const media={matches:dark,addEventListener(k,f){this.change=f}},controls={themeMode:{addEventListener(k,f){this.change=f}},themeModeStatus:{},appFavicon:{attrs:{},getAttribute(k){return this.attrs[k]},setAttribute(k,v){this.attrs[k]=v}}};
 const c=vm.createContext({window:{matchMedia:()=>media,addEventListener:(k,f)=>listeners[k]=f,Platform:{ready:Promise.resolve(),setTheme:async v=>native.push(v)}},document:{documentElement:root,querySelector:()=>meta,getElementById:id=>controls[id]||null,addEventListener:(k,f)=>listeners[k]=f},localStorage:{getItem:k=>{if(blocked)throw Error('blocked');return disk.get(k)||null},setItem:(k,v)=>disk.set(k,v),removeItem:k=>disk.delete(k)}});
 schemeScript.runInContext(c);
 vm.runInContext(fs.readFileSync('web/theme.js','utf8'),c);listeners.DOMContentLoaded();
 return {T:c.window.AppTheme,root,media,disk,listeners,controls,native,meta};
}
(async()=>{
 const a=setup({dark:true});assert.equal(a.T.getMode(),'system');assert.equal(a.root.dataset.theme,'dark');assert.equal(a.root.style.colorScheme,'dark');assert.equal(a.controls.appFavicon.attrs.href,'assets/logo-dark.png');assert.equal(a.controls.themeMode.value,'system');
 a.media.matches=false;a.media.change();assert.equal(a.root.dataset.theme,'light');assert.equal(a.controls.appFavicon.attrs.href,'assets/logo-light.png');
 a.T.setMode('dark');assert.equal(a.disk.get('flute.appearance'),'dark');a.media.change();assert.equal(a.root.dataset.theme,'dark');assert.equal(a.controls.appFavicon.attrs.href,'assets/logo-dark.png');
 a.T.set('#27272A');assert.equal(a.T.get(),'#27272A');assert.notEqual(a.root.style['--md-sys-color-primary'],'#27272A');
 a.T.reset();assert.equal(a.T.getMode(),'dark');assert.equal(a.root.dataset.theme,'dark');
 a.T.setMode('bogus');assert.equal(a.T.getMode(),'dark');
 const restored=setup({stored:Object.fromEntries(a.disk)});assert.equal(restored.root.dataset.theme,'dark');
 a.disk.set('flute.appearance','light');a.listeners.storage({key:'flute.appearance'});assert.equal(a.root.dataset.theme,'light');
 a.T.setMode('system');a.media.matches=true;a.media.change();assert.equal(a.root.dataset.theme,'dark');
 a.T.systemChanged('light');assert.equal(a.root.dataset.theme,'light');a.media.change();assert.equal(a.root.dataset.theme,'light');a.T.systemChanged('dark');assert.equal(a.root.dataset.theme,'dark');
 await new Promise(resolve=>setImmediate(resolve));assert.equal(a.native.at(-1),'dark');
 assert.equal(setup({blocked:true}).root.dataset.theme,'light');assert.equal(setup({stored:{'flute.appearance':'garbage'}}).T.getMode(),'system');
 // Every selectable accent has readable text and a readable primary button in either mode.
 const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255),lum=h=>rgb(h).map(x=>x<=.03928?x/12.92:((x+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0),contrast=(x,y)=>(Math.max(lum(x),lum(y))+.05)/(Math.min(lum(x),lum(y))+.05);
 const rolePairs=[
  ['primary','on-primary'],['secondary-container','on-secondary-container'],
  ['tertiary-container','on-tertiary-container'],
  ['surface-container-lowest','on-surface'],['surface-container-low','on-surface-variant'],
  ['surface-container-high','on-surface-variant'],['error-container','on-error-container'],
  ['surface-container-lowest','primary']
 ];
 for(const accent of [...a.T.PRESETS.map(([hex])=>hex),'#FFFFFF','#000000','#FFFF00','#FF00FF']) {
  for(const mode of ['light','dark']) {
   for(const [variant] of a.T.VARIANTS) {
    const roles=a.T.tokens(accent,mode,variant);
    for(const [background,foreground] of rolePairs) {
     assert.ok(contrast(roles['--md-sys-color-'+background],roles['--md-sys-color-'+foreground])>=4.5,
       accent+' '+mode+' '+variant+' '+background+'/'+foreground);
    }
    assert.ok(contrast(roles['--md-sys-color-error-container'],roles['--md-sys-color-error'])>=4.5,accent+' '+mode+' '+variant+' error-container/error');
    assert.ok(contrast(roles['--app-warn-bg'],roles['--app-warn'])>=4.5,accent+' '+mode+' '+variant+' warn');
    assert.ok(contrast(roles['--app-ok-bg'],roles['--app-ok'])>=4.5,accent+' '+mode+' '+variant+' ok');
   }
   const p0=a.T.partHighlight(0,mode,accent),p1=a.T.partHighlight(1,mode,accent);
   assert.notEqual(p0.surface,p1.surface);
   assert.ok(contrast(p0.surface,p0.ink)>=4.5,accent+' '+mode+' partHighlight 0');
   assert.ok(contrast(p1.surface,p1.ink)>=4.5,accent+' '+mode+' partHighlight 1');
  }
 }
 // Variants produce distinct multi-color tertiary accents, and photo quantization returns up to 4 palettes.
 a.T.setVariant('expressive');assert.equal(a.T.getVariant(),'expressive');assert.equal(a.root.dataset.themeVariant,'expressive');
 assert.notEqual(a.T.tokens('#16A34A','dark','tonal')['--md-sys-color-tertiary'],a.T.tokens('#16A34A','dark','expressive')['--md-sys-color-tertiary']);
 const multiPixels=[...Array(40).fill(0xFF1E88E5),...Array(40).fill(0xFF43A047),...Array(40).fill(0xFFE53935),...Array(40).fill(0xFFFB8C00)];
 const extracted=a.T.extractFromPixels(multiPixels);assert.ok(extracted.length>=2&&extracted.length<=4);assert.ok(extracted.every(item=>/^#[0-9A-F]{6}$/.test(item.hex)));
 const monoExtracted=a.T.extractFromPixels(Array(40).fill(0xFF2E7D32));assert.equal(monoExtracted.length,4);assert.equal(new Set(monoExtracted.map(x=>x.variant)).size,4);
 a.T.reset();assert.equal(a.T.getVariant(),'tonal');
 // Harmonization shifts semantic alert colors gently toward the active theme hue.
 assert.notEqual(a.T.tokens('#16A34A','dark')['--md-sys-color-error-container'],a.T.tokens('#4F46E5','dark')['--md-sys-color-error-container']);
 const html=fs.readFileSync('web/index.html','utf8'),css=fs.readFileSync('web/appearance.css','utf8');assert.ok(html.indexOf('theme.js')<html.indexOf('<body'));assert.match(html,/id="themeMode"/);assert.match(css,/@media screen/);assert.match(css,/@media print/);assert.match(css,/#printArea\{[^}]*color-scheme:light/);
 console.log('PASS: three appearance modes, first paint/system changes, saved/manual overrides, shared-window sync, native updates, resolved-theme favicon, blocked storage fallback, all accent contrasts and light print palette.');
})().catch(e=>{console.error(e);process.exitCode=1});
// Modified by AI on 2026-12-28 15:56:00
