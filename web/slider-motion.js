// Decorate Material's painted track during a drag. Its input, thumb and clipping
// continue to handle values, RTL, keyboard steps and hit testing.
(() => {
 const reduced=matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
 if(!('adoptedStyleSheets' in ShadowRoot.prototype))return;
 const paint=new CSSStyleSheet();
 paint.replaceSync(`
   :host([data-wave]) .track::after {
     block-size:12px;border-radius:0;
     -webkit-mask:var(--drag-wave) repeat-x center / 40px 12px;
     mask:var(--drag-wave) repeat-x center / 40px 12px;
   }
   :host([data-wave]) .track::before {
     clip-path:inset(0 0 0 calc(var(--_end-fraction)*100%));
   }
   :host([data-wave]) .track:dir(rtl)::before {
     clip-path:inset(0 calc(var(--_end-fraction)*100%) 0 0);
   }`);
 const maxHeight=2.5,stepsPerPixel=8;
 function waveMask(step,cycles){
   const width=40*cycles,height=step/stepsPerPixel;
   // Continue the stroke beyond both edges so a tile never ends on a line cap.
   const path='M-40 6 q10 '+(-2*height)+' 20 0'+' t20 0'.repeat(2*cycles+3);
   const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="12"><path d="${path}" fill="none" stroke="black" stroke-width="3"/></svg>`;
   return 'url("data:image/svg+xml,'+encodeURIComponent(svg)+'")';
 }
 const masks=Array.from({length:maxHeight*stepsPerPixel+1},(_,i)=>waveMask(i,1));
 const seek=document.getElementById('playSeek');
 let seekMasks=masks;
 if(seek)customElements.whenDefined('md-slider').then(()=>{
   const sheet=new CSSStyleSheet(),ramp=[0,3,6,9,12,15];
   const keyframes=steps=>steps.map((step,i)=>`${i*20}%{--score-wave-image:var(--score-wave-${step})}`).join('');
   // The thumb and its played track share the same audio-clock fraction.
   sheet.replaceSync(`
     :host(.playing:not([data-scrubbing])) :is(.track,.handleContainer){--_end-fraction:var(--score-progress,0)}
     @keyframes score-wave-travel {from{mask-position:-40px center}to{mask-position:0 center}}
     @keyframes score-wave-rise {${keyframes(ramp)}}
     @keyframes score-wave-settle {${keyframes(ramp.slice().reverse())}}
     @media (prefers-reduced-motion:no-preference) and (forced-colors:none){
       :host(#playSeek[data-wave]) .track::after,:host(.played:not([disabled])) .track::after{
         block-size:12px;border-radius:0;mask-repeat:no-repeat;mask-size:var(--score-wave-width) 12px;
       }
       :host(.played:not([disabled])) .track::after{
         mask-image:var(--score-wave-image);
         animation:score-wave-travel 1.4s linear infinite paused,score-wave-settle 180ms linear both;
       }
       :host(.played.playing:not([disabled])) .track::after{
         animation:score-wave-travel 1.4s linear infinite,score-wave-rise 180ms linear both;
       }
       :host(#playSeek[data-wave]) .track::after,:host(.played[data-wave]:not([disabled])) .track::after{
         mask-image:var(--drag-wave);animation-play-state:paused,running;
       }
       :host(.played:not([disabled])) .track::before{clip-path:inset(0 0 0 calc(var(--_end-fraction)*100%))}
       :host(.played:not([disabled])) .track:dir(rtl)::before{clip-path:inset(0 calc(var(--_end-fraction)*100%) 0 0)}
     }`);
   if(!seek.shadowRoot)return;
   seek.shadowRoot.adoptedStyleSheets=[...seek.shadowRoot.adoptedStyleSheets,sheet];
   // A single continuous path travels under the thumb. No raster tile joins
   // are exposed at fractional device scales or between animation frames.
   let cycles=0;
   new ResizeObserver(([entry])=>{
     const width=entry.contentRect.width,next=Math.ceil(width/40)+1;
     if(!width||cycles===next)return;
     cycles=next;seekMasks=masks.map((_,i)=>waveMask(i,cycles));
     seek.style.setProperty('--score-wave-width',40*cycles+'px');
     for(const i of ramp)seek.style.setProperty('--score-wave-'+i,seekMasks[i]);
   }).observe(seek);
 });
 let drag,frame=0;
 function clear(){
   if(drag){drag.el.removeAttribute('data-wave');drag.el.style.removeProperty('--drag-wave')}
   drag=null;cancelAnimationFrame(frame);frame=0;
 }
 function draw(now){
   frame=0;
   if(!drag||!drag.el.isConnected||reduced.matches){clear();return}
   const elapsed=Math.max(0,now-drag.lastFrame);
   drag.lastFrame=now;
   const target=now-drag.moved<55?drag.target:0;
   const smoothing=target>drag.height?75:105;
   drag.height+=(target-drag.height)*(1-Math.exp(-elapsed/smoothing));
   const step=Math.round(drag.height*stepsPerPixel);
   if(!step&&!target){
     if(drag.id===null){clear();return}
     drag.el.removeAttribute('data-wave');
     drag.height=0;
     return;
   }
   if(step!==drag.step||!drag.el.hasAttribute('data-wave')){
     drag.el.style.setProperty('--drag-wave',(drag.el===seek?seekMasks:masks)[step]);
     drag.el.setAttribute('data-wave','');
     drag.step=step;
   }
   frame=requestAnimationFrame(draw);
 }
 document.addEventListener('pointerdown',event=>{
   const el=event.composedPath().find(node=>node.localName==='md-slider');
   if(!el||el.disabled||el.range||reduced.matches||!event.isPrimary||event.button!==0)return;
   clear();
   const root=el.shadowRoot;
   if(!root)return;
   if(!root.adoptedStyleSheets.includes(paint))root.adoptedStyleSheets=[...root.adoptedStyleSheets,paint];
   drag={el,id:event.pointerId,x:event.clientX,time:event.timeStamp,moved:0,lastFrame:performance.now(),target:0,height:0,step:0};
 },true);
 document.addEventListener('pointermove',event=>{
   if(!drag||drag.id!==event.pointerId)return;
   const speed=Math.abs(event.clientX-drag.x)/Math.max(8,event.timeStamp-drag.time);
   drag.x=event.clientX;drag.time=event.timeStamp;drag.moved=performance.now();
   drag.target=Math.min(maxHeight,speed*1.5);
   if(!frame){drag.lastFrame=drag.moved;frame=requestAnimationFrame(draw)}
 },true);
 for(const type of ['pointerup','pointercancel','lostpointercapture']){
   document.addEventListener(type,event=>{
     if(event.pointerId!==drag?.id)return;
     drag.id=null;drag.target=0;
     if(!frame)clear();
   },true);
 }
 window.addEventListener('blur',clear);
 reduced.addEventListener('change',clear);
})();
// Modified by AI on 2026-12-09 23:38:59
