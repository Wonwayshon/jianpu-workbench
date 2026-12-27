const paths={
 pitch:'M7 4v16m-4-4 4 4 4-4m6 4V4m-4 4 4-4 4 4',
 ink:'M3 18c3-1 5 3 7-1l2-4 7-10 3 3-7 9-4 2m1-4 3 2M3 21h17',
 fit:'M3 9V4h5m8 0h5v5m0 6v5h-5M8 20H3v-5M9 8h6v8H9z',
 add:'M5 12h14M12 5v14',close:'m6 6 12 12M6 18 18 6',back:'m15 5-7 7 7 7',next:'m9 5 7 7-7 7',
 edit:'m4 16-1 5 5-1L21 7l-4-4zM14 6l4 4',up:'m6 15 6-6 6 6',down:'m6 9 6 6 6-6',
 remove:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',
 list:'M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5',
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
// Modified by AI on 2026-12-27 19:07:02
