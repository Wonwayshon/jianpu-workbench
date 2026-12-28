'use strict';
(() => {
const REPO='Wonwayshon/jianpu-workbench',ROOT='https://github.com/'+REPO,API='https://api.github.com/repos/'+REPO+'/releases/latest';
function version(value){const m=/^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(value||'');if(!m)return null;const parts=m.slice(1).map(Number);return parts.every(Number.isSafeInteger)?parts:null}
function newer(next,current){const a=version(next),b=version(current);if(!a||!b)return false;for(let i=0;i<3;i++){if(a[i]!==b[i])return a[i]>b[i]}return false}
function trusted(value,base){try{const u=new URL(value);return u.origin==='https://github.com'&&!u.username&&!u.password&&!u.search&&!u.hash&&u.pathname.startsWith('/'+REPO+'/'+base)}catch{return false}}
function release(raw,current,platform,arch){
 if(!raw||raw.draft||raw.prerelease||!version(raw.tag_name))throw Error('发布版本信息无效。');
 const tag=raw.tag_name,page=ROOT+'/releases/tag/'+tag;
 if(raw.html_url!==page)throw Error('更新地址不属于项目的官方发布页。');
 const available=(Array.isArray(raw.assets)?raw.assets:[]).filter(a=>a.state==='uploaded'&&typeof a.name==='string'&&Number.isSafeInteger(a.size)&&a.size>0&&a.size<=300*1024*1024&&trusted(a.browser_download_url,'releases/download/'+tag+'/')&&new URL(a.browser_download_url).pathname===`/${REPO}/releases/download/${tag}/${encodeURIComponent(a.name)}`);
 const next=tag.replace(/^v/,'');
 const universal=`flute-key-lab-${next}.apk`;
 let asset;
 if(platform==='android'){
  if(arch==='arm64-v8a'||arch==='x86_64'){
   asset=available.find(a=>a.name===`flute-key-lab-android-${arch}-${next}.apk`);
  }
  asset??=available.find(a=>a.name===universal);
 }else if(platform==='darwin'){
  asset=available.find(a=>a.name.includes('macos-'+arch+'-')&&a.name.endsWith('.dmg'));
 }else if(platform==='win32'){
  asset=available.find(a=>a.name.includes('windows-'+arch+'-')&&a.name.endsWith('.exe'));
 }
 const hash=/^sha256:([a-f0-9]{64})$/.exec(asset?.digest)?.[1];
 const installer=platform==='android'&&tag==='v'+next&&hash
  ?{size:asset.size,hash,universal:asset.name===universal}:null;
 const signedDesktop=tag==='v'+next&&available.some(a=>a.name==='latest.json')&&(
  platform==='darwin'&&arch==='arm64'&&available.some(a=>a.name===`flute-key-lab-macos-arm64-${next}.app.tar.gz`)||
  platform==='win32'&&arch==='x64'&&!!asset);
 return {version:next,newer:newer(tag,current),notes:String(raw.body||'暂无更新说明。').slice(0,20000),page,download:asset?.browser_download_url||page,hasInstaller:!!asset,installer,signedDesktop};
}
async function check(current,platform,arch){
 const response=await Platform.request('GET',API,{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2026-03-10'},null,{timeout:20000,maxBytes:1024*1024,textLimit:1024*1024});
 if(response.status===404)throw Error('暂时无法读取更新：仓库可能仍为私有，或尚未发布正式版本。');
 if(response.status===429)throw Error('GitHub 请求暂时受限，请稍后重试，或直接打开发布页。');
 if(response.status===403)throw Error('GitHub 暂时拒绝了更新请求，可能是访问限制或请求次数过多。可稍后重试，或直接打开发布页。');
 if(response.status!==200)throw Error('检查更新失败，请检查网络后重试。');
 const text=await response.text();if(text.length>1024*1024)throw Error('更新信息过大。');
 return release(JSON.parse(text),current,platform,arch);
}
function notesLink(value,page){
 try{
  const url=new URL(value,page);
  return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password?url.href:null;
 }catch{return null}
}
let markdown;
function renderNotes(source,page){
 if(!window.markdownit)return null;
 if(!markdown){
  const md=window.markdownit({html:false,linkify:true});
  md.validateLink=value=>!!notesLink(value,ROOT);
  md.renderer.rules.link_open=(tokens,index,options,env,self)=>{
   const token=tokens[index];
   token.attrSet('href',notesLink(token.attrGet('href'),env.page));
   token.attrSet('target','_blank');
   token.attrSet('rel','noopener noreferrer');
   return self.renderToken(tokens,index,options);
  };
  md.renderer.rules.image=(tokens,index)=>md.utils.escapeHtml(tokens[index].content);
  markdown=md;
 }
 return markdown.render(source,{page});
}
const browser=window.Platform?.kind==='browser';
if(!browser)window.AppUpdates={version,newer,release,check,renderNotes,REPO};
if(typeof document==='undefined')return;
function mount(){
 const $=id=>document.getElementById(id),button=$('appUpdate'),dialog=$('updateDialog');
 if(!button||!dialog)return;
 const meta=name=>document.querySelector(`meta[name="${name}"]`)?.content||'';
 const current=meta('app-version'),platform=meta('app-platform'),arch=meta('app-arch');
 const status=$('updateStatus'),notes=$('updateNotes'),download=$('updateDownload'),retry=$('updateRetry'),manual=$('updateManual');
 const transfer=$('updateTransfer'),bar=$('updateProgress'),percent=$('updatePercent');
 let busy=false,target=null,inApp=false;
 $('appVersion').textContent='v'+(version(current)?current:'开发版');
 const open=url=>Platform.openExternal(url).catch(()=>{status.textContent='无法打开浏览器，请手动访问项目发布页。'});
 $('appReleases').onclick=()=>open(ROOT+'/releases');
 if(browser)return;
 button.hidden=false;
 if($('updatePrivacy'))$('updatePrivacy').hidden=false;
 $('updateCurrent').textContent='当前版本：'+(version(current)?current:'开发版');
 function lock(on){
  busy=on;
  for(const control of [retry,download,manual])control.disabled=on;
 }
 async function run(){
  if(busy)return;
  return withNetworkProgress(retry, async()=>{
  lock(true);download.hidden=manual.hidden=transfer.hidden=true;target=null;notes.textContent='';
  status.textContent='正在检查 GitHub 最新版本…';
  try{
   const deviceArch=platform==='android'?await Platform.updateAbi?.().catch(()=>''):arch;
   const result=await check(current,platform,deviceArch);
   const rendered=renderNotes(result.notes,result.page);
   if(rendered==null)notes.textContent=result.notes;else notes.innerHTML=rendered;
   notes.scrollTop=0;
   status.textContent=result.newer?'有新版本：v'+result.version:'当前已是最新版本（v'+result.version+'）。';
   if(!result.newer)return;
   target=result;
   inApp=!!Platform.installUpdate&&(!!result.installer||result.signedDesktop&&await Platform.canInstallUpdate?.().catch(()=>false));
   download.textContent=inApp?'下载并安装':result.hasInstaller?'下载新版安装包':'查看新版发布';
   download.hidden=false;manual.hidden=!inApp;
  }catch(error){status.textContent=error.message||'检查更新失败，请稍后重试。'}finally{lock(false)}
  });
 }
 function showProgress({stage,received=0,total=0}){
  transfer.hidden=false;
  if(stage==='downloading'&&total>0){
   const value=Math.min(100,Math.floor(received/total*100));
   bar.value=value;percent.textContent=value+'%';
  }else{
   bar.removeAttribute('value');percent.textContent='';
  }
  const label={downloading:'正在下载安装包…',installing:'正在验证并安装更新…',restarting:'安装完成，正在重启…',permission:'请在系统设置中允许安装，再返回应用。'}[stage];
  if(label&&status.textContent!==label)status.textContent=label;
 }
 manual.onclick=()=>{if(target)open(target.download)};
 download.onclick=async()=>{
  if(!target||busy)return;
  if(!inApp){open(target.download);return}
  lock(true);showProgress({stage:'downloading'});
  try{
   await Platform.installUpdate(target,showProgress);
   if(platform==='android'){
    transfer.hidden=true;status.textContent='请在系统安装界面确认更新。';
    download.textContent='继续安装';
   }
  }catch(error){
   transfer.hidden=true;
   status.textContent=error.message||String(error||'更新失败，请重试。');
   download.textContent=status.textContent.includes('继续安装')?'继续安装':'重试安装';
  }finally{lock(false)}
 };
 button.onclick=()=>{if(dialog.showModal)dialog.showModal();else dialog.setAttribute('open','');if(!busy)run()};
 retry.onclick=run;
 $('updateClose').onclick=()=>dialog.close();
 dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});
 const previous=window.handleAppBack;
 window.handleAppBack=()=>{if(dialog.open){dialog.close();return true}return previous?.()||false};
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
// Modified by AI on 2026-12-21 16:06:33
