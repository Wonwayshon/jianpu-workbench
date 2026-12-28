'use strict';
(() => {
 let active=false;
 async function promptDialog({title,content,accept,acceptValue,cancelValue,className,showCancel=true}){
  if(active)return cancelValue;
  active=true;
  const previous=document.activeElement;
  const dialog=document.createElement('md-dialog');
  dialog.className=className;
  const heading=document.createElement('span');
  heading.slot='headline';heading.textContent=title;
  content.slot='content';
  const actions=document.createElement('div');
  actions.slot='actions';
  const cancel=document.createElement('md-text-button');
  cancel.type='button';cancel.textContent='取消';
  const submit=document.createElement('md-filled-button');
  submit.type='button';submit.textContent=accept;
  let result=cancelValue;
  cancel.onclick=()=>dialog.close();
  submit.onclick=()=>{
   const value=acceptValue();
   if(value===undefined)return;
   result=value;dialog.close();
  };
  cancel.hidden=!showCancel;
  if(content.matches('md-filled-text-field')){
   content.autofocus=true;
   content.onkeydown=event=>{
    if(content.type!=='textarea'&&event.key==='Enter'&&!event.isComposing){event.preventDefault();submit.click()}
   };
   dialog.addEventListener('opened',()=>{content.focus();content.select()},{once:true});
  }else (showCancel?cancel:submit).autofocus=true;
  actions.append(cancel,submit);dialog.append(heading,content,actions);
  const closed=new Promise(resolve=>dialog.addEventListener('closed',resolve,{once:true}));
  try{
   document.body.append(dialog);
   await dialog.show();await closed;
   return result;
  }finally{
   dialog.remove();active=false;
   if(previous?.isConnected)previous.focus({preventScroll:true});
  }
 }
 function askName(value,{title='保存到谱库',label='存档名称',accept='保存',validate,maxLength=120}={}){
  const input=document.createElement('md-filled-text-field');
  input.id='nameDialogInput';input.label=label;input.setAttribute('maxlength',String(maxLength));
  input.required=true;input.value=String(value||'').slice(0,maxLength);
  input.oninput=()=>input.setCustomValidity('');
  return promptDialog({title,content:input,accept,className:'name-sheet',cancelValue:null,acceptValue:()=>{
   const name=input.value.trim();
   const error=name?validate?.(name):'请输入'+label;
   if(!error)return name;
   input.setCustomValidity(error);input.reportValidity();input.focus();
  }});
 }
 function confirm({title='确认操作',message,accept='确定'}={}){
  const content=document.createElement('p');content.className='confirm-message';content.textContent=String(message||'');
  return promptDialog({title,content,accept,className:'confirm-sheet',cancelValue:false,acceptValue:()=>true});
 }
 function notice(message,title='提示'){
  const content=document.createElement('p');content.textContent=message;
  return promptDialog({title,content,accept:'知道了',className:'notice-sheet',showCancel:false,acceptValue:()=>true});
 }
 function pasteCode(value){
  const content=document.createElement('md-filled-text-field');
  content.type='textarea';content.rows=4;content.label='分享码';content.value=value;
  return promptDialog({title:'粘贴分享码',content,accept:'导入',className:'paste-sheet',cancelValue:null,acceptValue:()=>content.value.trim()||undefined});
 }
 window.AppDialogs={askName,confirm,notice,pasteCode};
})();
// Modified by AI on 2026-12-09 23:40:44
