const paths={
 search:'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0ZM15.5 15.5 21 21',
 filter:'M4 8h6m4 0h6M4 16h10m4 0h2M14 8a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM18 16a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
 pitch:'M7 4v16m-4-4 4 4 4-4m6 4V4m-4 4 4-4 4 4',
 ink:'M3 18c3-1 5 3 7-1l2-4 7-10 3 3-7 9-4 2m1-4 3 2M3 21h17',
 fit:'M3 9V4h5m8 0h5v5m0 6v5h-5M8 20H3v-5M9 8h6v8H9z',
 add:'M5 12h14M12 5v14',close:'m6 6 12 12M6 18 18 6',back:'m15 5-7 7 7 7',next:'m9 5 7 7-7 7',
 edit:'m4 16-1 5 5-1L21 7l-4-4zM14 6l4 4',up:'m6 15 6-6 6 6',down:'m6 9 6 6 6-6',
 remove:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',
 list:'M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5',
 type:'M2 7V4h13v3M8.5 4v16m-3 0h6m4-7 3 3 3-3',
 keyboard:'M2 4h20v12H2zM6 8h.2m3.8 0h.2m3.8 0h.2m3.8 0h.2M8 12h8m-7 7 3 3 3-3',
 undo:'M8 5 3 10l5 5M4 10h10c5 0 6 4 6 8',
 redo:'m16 5 5 5-5 5m4-5H10c-5 0-6 4-6 8',
 task:'M4 4h16v16H4zM8 12l3 3 5-6',
 table:'M3 4h18v16H3zM3 10h18M3 15h18M9 10v10m6-10v10',
 note:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5m0-9v.3',
 tip:'M9 17h6m-5 4h4M9 17c0-3-4-4-4-8a7 7 0 1 1 14 0c0 4-4 5-4 8',
 important:'M12 21 3 12l9-9 9 9zM12 8v5m0 3v.1',
 warning:'M12 3 2 21h20L12 3ZM12 10v4m0 3v.1',
 caution:'M8 3h8l5 5v8l-5 5H8l-5-5V8zM12 8v5m0 3v.1',
 notice:'M3 4h18v13H9l-5 4v-4H3zM12 7v4m0 3h.01',
 divider:'M3 12h18M5 6h3m3 0h3m3 0h2M5 18h3m3 0h3m3 0h2',
 link:'M9 15l6-6m-4-1 3-3a4.24 4.24 0 0 1 6 6l-3 3m-4 2-3 3a4.24 4.24 0 0 1-6-6l3-3',
 photo:'M3 4h18v16H3zM3 17l5-5 4 4 3-3 6 6M16 9a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
 bold:'M7 4h6a4 4 0 0 1 0 8H7zM7 12h7a4 4 0 0 1 0 8H7z',
 italic:'M11 4h8M5 20h8M15 4 9 20',
 strike:'M17 7c0-4-10-5-10 0 0 2 2 3 5 4m4 3c4 6-9 9-10 3M3 12h18',
 numbered:'M9 6h12M9 12h12M9 18h12M3 4l1-1v5m-1 4c0-2 3-2 2 0l-2 2h2m-2 3h2l-1 2c2 0 1 3-1 2',
 quote:'M4 6h6v6c0 3-2 5-5 6l3-6H4zM14 6h6v6c0 3-2 5-5 6l3-6h-4z',
 display:'M3 7h5m4 0h9M3 17h10m4 0h4M12 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0m5 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 calendar:'M3 5h18v16H3zM3 10h18M7 3v4m10-4v4M9 15h6m-3-3v6',
 save:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',play:'M6 4v16l13-8z',
 music:'M9 17V5l11-2v12M9 9l11-2M9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0m11-2a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 cue:'M5 3h14v18H5zM9 8h6m-6 4h6m-6 4h4',more:'M5 12h.2m6.7 0h.2m6.7 0h.2',
 library:'M3 5h4v15H3zM10 5h4v15h-4zm7 0 4 14',file:'M6 3h8l4 4v14H6zM14 3v5h4M9 16l3-4 3 4'
};
export function node(tag,cls='',text){
 const el=document.createElement(tag);
 if(cls)el.className=cls;
 if(text!==undefined)el.textContent=text;
 return el;
}
export function group(cls,...children){
 const el=node('div',cls);el.append(...children.filter(Boolean));return el;
}
export const row=(...children)=>group('cp-row',...children);
export const grow=(...children)=>group('cp-grow',...children);
export const small=text=>node('small','cp-muted',text);
export function icon(type){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS(svg.namespaceURI,'path');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
 svg.classList.add('cp-icon');path.setAttribute('d',paths[type]);svg.append(path);
 return svg;
}
export function run(action){
 return async event=>{
  const target=event?.currentTarget;
  if(target?.dataset.pending)return;
  if(target)target.dataset.pending='true';
  try{await action(event)}catch(e){await AppDialogs.notice(e.message||String(e),'未能完成操作')}
  finally{if(target)delete target.dataset.pending}
 };
}
export function button(text,action,type='text',symbol){
 const b=node('md-'+type+'-button');b.type='button';b.onclick=run(action);
 if(symbol){
  const glyph=icon(symbol);
  if(type!=='icon')glyph.slot='icon';
  b.append(glyph);
 }
 if(type==='icon'){b.title=text;b.setAttribute('aria-label',text)}
 else b.append(text);
 return b;
}
export const tool=(label,symbol,action)=>button(label,action,'icon',symbol);

export function modal(title,cls=''){
 const d=node('dialog','cp-dialog '+cls);
 const heading=node('h2','',title);
 const close=tool('关闭','close',()=>dismiss());
 const head=row(grow(heading),close),body=group('cp-content'),foot=group('cp-foot');
 head.classList.add('cp-head');d.setAttribute('aria-label',title);
 const controller=new AbortController();
 function dismiss(){if(d.open)d.close();controller.abort();d.remove()}
 d.onclose=dismiss;
 d.oncancel=e=>{e.preventDefault();close.click()};
 d.append(head,body,foot);document.body.append(d);d.showModal();
 return {d,head,heading,body,foot,close,dismiss,signal:controller.signal};
}
export function field(label,value='',type='text'){
 const el=node('md-filled-text-field');el.label=label;el.type=type;
 el.value=value;el.setAttribute('aria-label',label);
 if(type==='textarea')el.rows=3;
 return el;
}
export function choice(label,value,options,change){
 const select=node('app-option-select');select.setAttribute('aria-label',label);
 for(const [id,text] of options)select.add(new Option(text,id));
 select.value=value;select.onchange=()=>change(select.value);
 return select;
}
export function toggle(label,on,change,checkbox=false){
 const el=node(checkbox?'md-checkbox':'md-switch'),key=checkbox?'checked':'selected';
 el[key]=on;el.setAttribute('aria-label',label);
 const wrap=node('label','cp-choice');
 const name=node('span','',label);
 if(checkbox)wrap.append(el,name);else wrap.append(name,el);
 el.onchange=()=>change(el[key],el);
 return wrap;
}
export function listing(label,description,action,symbol,selected=false){
 const el=node('md-list-item','cp-listing');el.type='button';el.onclick=run(action);
 const title=node('span','',label);title.slot='headline';el.append(title);
 if(description){const hint=node('span','',description);hint.slot='supporting-text';el.append(hint)}
 if(symbol){
  const lead=typeof symbol==='string'?icon(symbol):symbol;
  lead.slot='start';el.append(lead);
 }
 if(selected)el.setAttribute('aria-current','true');
 return el;
}
export function reorder(array,index,step){
 const next=array.slice();
 next.splice(index+step,0,...next.splice(index,1));return next;
}
export function movers(array,index,update){
 return [-1,1].map(step=>{
  const b=tool(step<0?'上移':'下移',step<0?'up':'down',()=>update(reorder(array,index,step)));
  b.disabled=!array[index+step];return b;
 });
}
// Modified by AI on 2026-12-28 15:28:51
