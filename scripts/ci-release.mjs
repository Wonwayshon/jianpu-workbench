import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export const project=JSON.parse(fs.readFileSync(path.join(root,'project.json'),'utf8'));
const macUpdate=version=>`flute-key-lab-macos-arm64-${version}.app.tar.gz`;
const windowsSetup=version=>`flute-key-lab-windows-x64-${version}.exe`;
export const androidAbis=['arm64-v8a','x86_64'];
export const androidVariants=['universal',...androidAbis];
export const androidApk=(version,abi)=>abi==='universal'?`flute-key-lab-${version}.apk`:`flute-key-lab-android-${abi}-${version}.apk`;
const macDmg=version=>`flute-key-lab-macos-arm64-${version}.dmg`;
const macZip=version=>`flute-key-lab-macos-arm64-${version}.zip`;
const sourceZip=version=>`flute-key-lab-project-${version}.zip`;
const sumFile=version=>`SHA256SUMS-${version}.txt`;
export const releaseParts=['android','windows','macos'];
function androidDownloads(repo,version){
 const link=abi=>`https://github.com/${repo}/releases/download/v${version}/${androidApk(version,abi)}`;
 return `**Android 下载**　[ARM64 手机和平板](${link('arm64-v8a')}) · [x86_64 设备和模拟器](${link('x86_64')}) · [二合一通用版](${link('universal')})\n\n不确定设备架构时可选通用版。旧版应用内更新继续使用通用版，新版优先下载对应架构的精简包。`;
}
export function partAttestedPackages(part,version=project.version,signed=false){
 if(part==='android')return androidVariants.map(abi=>androidApk(version,abi));
 if(part==='windows')return [windowsSetup(version)];
 if(part==='macos')return [macDmg(version),macZip(version),...(signed?[macUpdate(version)]:[])];
 if(part==='all')return [...androidVariants.map(abi=>androidApk(version,abi)),macDmg(version),macZip(version),windowsSetup(version),...(signed?[macUpdate(version)]:[])];
 throw Error(`Unknown release part: ${part}`);
}
export function partFiles(part,version=project.version,signed=false){
 if(part==='source')return [sourceZip(version),'LICENSE'];
 if(part==='android')return androidVariants.map(abi=>androidApk(version,abi));
 if(part==='windows')return [windowsSetup(version),...(signed?[windowsSetup(version)+'.sig']:[])];
 if(part==='macos')return [macDmg(version),macZip(version),...(signed?[macUpdate(version),macUpdate(version)+'.sig']:[])];
 throw Error(`Unknown release part: ${part}`);
}
function attestedPackages(version,signed){return partAttestedPackages('all',version,signed)}
export function expectedFiles(version=project.version,signed=false){
 const base=[...attestedPackages(version,signed),sourceZip(version),'LICENSE'];
 if(signed)base.push(macUpdate(version)+'.sig',windowsSetup(version)+'.sig','latest.json');
 return [...base,sumFile(version)];
}
const updaterTargets=version=>[['darwin-aarch64',macUpdate(version)],['windows-x86_64',windowsSetup(version)]];
export function updaterManifest(repo,version,notes,readSignature,onlyTargets){
 const targets=onlyTargets?updaterTargets(version).filter(([p])=>onlyTargets.includes(p)):updaterTargets(version);
 const platforms=Object.fromEntries(targets.map(([platform,file])=>{
  const signature=readSignature(file+'.sig').trim();
  if(!/^[A-Za-z0-9+/]+={0,2}$/.test(signature)||signature.length<100||signature.length>4096)throw Error(`Invalid updater signature: ${file}`);
  return [platform,{signature,url:`https://github.com/${repo}/releases/download/v${version}/${file}`}];
 }));
 if(!Object.keys(platforms).length)throw Error('No updater platforms available');
 return {version,notes,platforms};
}
export function verifyTag(tag){if(tag!==`v${project.version}`)throw Error('Tag must match project.json exactly');return tag}
export function verifyAssets(assets,files,{exact=true}={}){
 if(exact&&assets.length!==files.length)throw Error('Unexpected Release asset count');
 // Legacy clients download the first APK and require the original filename.
 const firstApk=assets.find(a=>a.name.endsWith('.apk'));
 if(firstApk&&firstApk.name!==androidApk(project.version,'universal')){
  throw Error('Universal APK must be first for legacy Android updates');
 }
 for(const f of files){const a=assets.find(x=>x.name===f.name);if(!a||a.state!=='uploaded'||a.size!==f.size||a.digest!==`sha256:${f.hash}`)throw Error(`Release asset verification failed: ${f.name}`)}
}
export function compareVersions(a,b){
 const number=t=>{if(!/^v\d+\.\d+\.\d+$/.test(t))throw Error('Invalid stable version');return t.slice(1).split('.').map(Number)};
 const x=number(a),y=number(b);for(let i=0;i<3;i++)if(x[i]!==y[i])return Math.sign(x[i]-y[i]);return 0;
}
export function obsoleteReleases(releases,current){
 return releases.filter(r=>!r.draft&&!r.prerelease&&/^v\d+\.\d+\.\d+$/.test(r.tag_name)&&compareVersions(r.tag_name,current)<0);
}
export function completedParts(assets,version=project.version,signed=false){
 const names=new Set((assets||[]).filter(a=>a.state==='uploaded').map(a=>a.name));
 return Object.fromEntries(releaseParts.map(p=>[p,partFiles(p,version,signed).every(n=>names.has(n))]));
}
function command(cmd,args,input){const r=spawnSync(cmd,args,{cwd:root,input,encoding:'utf8',maxBuffer:32*1024*1024});if(r.status!==0)throw Error(`${cmd} failed: ${r.stderr}`);return r.stdout.trim()}
const gh=(...args)=>command('gh',args);
const api=(p,method='GET',body)=>JSON.parse(command('gh',['api',p,'--method',method,...(body?['--input','-']:[])],body?JSON.stringify(body):undefined));
const sha256=buf=>crypto.createHash('sha256').update(buf).digest('hex');
function fileRecord(dir,name){
 const data=fs.readFileSync(path.join(dir,name));
 if(!data.length)throw Error('Empty release asset');
 return {name,size:data.length,hash:sha256(data)};
}
function verifyProvenance(dir,repo,tag,head,packages){
 for(const name of packages){
  console.log(`Verifying build provenance for ${name}`);
  gh('attestation','verify',path.join(dir,name),'--repo',repo,
   '--signer-workflow',`${repo}/.github/workflows/release.yml`,
   '--source-ref',`refs/tags/${tag}`,'--source-digest',head,
   '--predicate-type','https://slsa.dev/provenance/v1','--deny-self-hosted-runners');
 }
}
// Rebuilds contain timestamps/signatures. Verify the published files against their own
// manifest and GitHub digests, never against a second build of the same source tag.
export function verifyPublishedRelease(release,repo,tag,head,{allowPartial=false,signed}={}){
 if(release.draft||release.prerelease||release.tag_name!==tag)throw Error('Expected a published stable release');
 const version=project.version,sum=sumFile(version);
 const expectSigned=signed??(!!process.env.JIANPU_UPDATER_PUBLIC_KEY?.trim()||release.assets.some(a=>a.name==='latest.json'||a.name.endsWith('.sig')));
 const allowed=new Set(expectedFiles(version,expectSigned));
 const names=release.assets.map(a=>a.name);
 if(new Set(names).size!==names.length||names.some(n=>!allowed.has(n))||!names.includes(sum))throw Error('Unexpected Release asset count or names');
 const complete=names.length===allowed.size;
 if(!allowPartial&&!complete)throw Error('Unexpected Release asset count or names');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jianpu-release-verify-'));
 try{
  gh('release','download',tag,'--repo',repo,'--dir',dir);
  const nonSum=names.filter(n=>n!==sum);
  const files=[...nonSum.map(n=>fileRecord(dir,n)),fileRecord(dir,sum)];
  const rows=fs.readFileSync(path.join(dir,sum),'utf8').trim().split(/\r?\n/),hashes=new Map();
  for(const row of rows){const m=/^([a-f0-9]{64})  (.+)$/.exec(row);if(!m||hashes.has(m[2]))throw Error('Invalid published checksum manifest');hashes.set(m[2],m[1])}
  if(hashes.size!==nonSum.length||files.slice(0,-1).some(f=>hashes.get(f.name)!==f.hash))throw Error('Published checksum verification failed');
  verifyAssets(release.assets,files,{exact:true});
  const presentPackages=attestedPackages(version,expectSigned).filter(n=>names.includes(n));
  verifyProvenance(dir,repo,tag,head,presentPackages);
  return {complete,parts:completedParts(release.assets,version,expectSigned)};
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
export function validateRelease(tag){
 verifyTag(tag);const head=command('git',['rev-parse','HEAD']),tagHead=command('git',['rev-parse',`${tag}^{commit}`]);
 if(head!==tagHead)throw Error('Release must build the exact tagged commit');return head;
}
function canonicalOrder(names,version,signed){
 const order=expectedFiles(version,signed);
 return [...names].sort((a,b)=>{
  const ia=order.indexOf(a),ib=order.indexOf(b);
  return (ia<0?999:ia)-(ib<0?999:ib)||a.localeCompare(b);
 });
}
function uploadGroup(tag,repo,out,fileNames){
 if(!fileNames.length)return;
 const universal=androidApk(project.version,'universal');
 if(fileNames.includes(universal)){
  // Finish uploading the universal APK before gh can start parallel uploads.
  gh('release','upload',tag,path.join(out,universal),'--repo',repo,'--clobber');
  const rest=fileNames.filter(n=>n!==universal);
  if(rest.length)gh('release','upload',tag,...rest.map(n=>path.join(out,n)),'--repo',repo,'--clobber');
 }else{
  gh('release','upload',tag,...fileNames.map(n=>path.join(out,n)),'--repo',repo,'--clobber');
 }
}
async function refreshMetadata(endpoint,releaseId,tag,repo,out,version,notes,signed){
 const sum=sumFile(version);
 for(let attempt=0;attempt<4;attempt++){
  let release=api(`${endpoint}/releases/${releaseId}`);
  const assetNames=new Set(release.assets.filter(a=>a.state==='uploaded').map(a=>a.name));
  if(signed){
   const availableTargets=updaterTargets(version).filter(([,file])=>assetNames.has(file)&&assetNames.has(file+'.sig'));
   if(availableTargets.length){
    const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'jianpu-sig-'));
    try{
     const sigs=new Map();
     for(const [,file] of availableTargets){
      const sigName=file+'.sig',localPath=path.join(out,sigName);
      if(fs.existsSync(localPath))sigs.set(sigName,fs.readFileSync(localPath,'utf8'));
      else{
       gh('release','download',tag,'--repo',repo,'--pattern',sigName,'--dir',tmp,'--clobber');
       sigs.set(sigName,fs.readFileSync(path.join(tmp,sigName),'utf8'));
      }
     }
     const manifest=updaterManifest(repo,version,notes,name=>sigs.get(name)||'',availableTargets.map(([p])=>p));
     fs.writeFileSync(path.join(out,'latest.json'),JSON.stringify(manifest,null,2)+'\n');
    }finally{fs.rmSync(tmp,{recursive:true,force:true})}
    gh('release','upload',tag,path.join(out,'latest.json'),'--repo',repo,'--clobber');
    release=api(`${endpoint}/releases/${releaseId}`);
   }
  }
  const uploaded=release.assets.filter(a=>a.state==='uploaded'&&a.name!==sum);
  const byName=new Map(uploaded.map(a=>[a.name,a]));
  const ordered=canonicalOrder([...byName.keys()],version,signed);
  const lines=ordered.map(name=>{
   const digest=byName.get(name)?.digest||'';
   const m=/^sha256:([a-f0-9]{64})$/.exec(digest);
   if(!m)throw Error(`Missing sha256 digest on uploaded asset: ${name}`);
   return `${m[1]}  ${name}`;
  });
  fs.writeFileSync(path.join(out,sum),lines.join('\n')+'\n');
  const sumRec=fileRecord(out,sum);
  gh('release','upload',tag,path.join(out,sum),'--repo',repo,'--clobber');
  const after=api(`${endpoint}/releases/${releaseId}`);
  const afterNonSum=after.assets.filter(a=>a.state==='uploaded'&&a.name!==sum).map(a=>a.name).sort();
  const beforeNonSum=ordered.slice().sort();
  const sameSet=afterNonSum.length===beforeNonSum.length&&afterNonSum.every((n,i)=>n===beforeNonSum[i]);
  const sumAsset=after.assets.find(a=>a.name===sum);
  if(sameSet&&sumAsset?.digest===`sha256:${sumRec.hash}`)return after;
  if(attempt<3)await new Promise(r=>setTimeout(r,600+Math.floor(Math.random()*500)));
 }
 throw Error('Concurrent metadata refresh did not stabilize');
}
async function main(){
 const task=process.argv[2],partArg=process.argv[3]||'all',tag=process.env.GITHUB_REF_NAME,version=project.version,out=path.join(root,'outputs');
 if(task==='validate'){validateRelease(tag);if(!fs.existsSync(path.join(root,'docs/releases',`${tag}.md`)))throw Error('Missing version release notes');console.log('Validated tag and release notes');return}
 const signed=!!process.env.JIANPU_UPDATER_PUBLIC_KEY?.trim();
 if(task==='windows'||task==='mac-updater'){
  const mac=task==='mac-updater';
  if(mac&&!signed)return;
  const dir=path.join(root,'desktop/src-tauri/target/release/bundle',mac?'macos':'nsis');
  const suffix=mac?'.app.tar.gz':'.exe',files=fs.readdirSync(dir).filter(n=>n.endsWith(suffix));
  if(files.length!==1||(!mac&&!files[0].includes(version)))throw Error('Expected exactly one current updater bundle');
  const data=fs.readFileSync(path.join(dir,files[0]));
  if(mac?data.readUInt16BE(0)!==0x1f8b:data.subarray(0,2).toString()!=='MZ')throw Error('Invalid updater bundle');
  const target=mac?macUpdate(version):windowsSetup(version);
  fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,target),data);
  if(signed)fs.copyFileSync(path.join(dir,files[0]+'.sig'),path.join(out,target+'.sig'));
  return;
 }
 if(task==='published'){
  const head=validateRelease(tag),repo=process.env.GITHUB_REPOSITORY;if(repo!=='Wonwayshon/jianpu-workbench')throw Error('Unexpected release repository');
  const ref=api(`repos/${repo}/git/ref/tags/${tag}`),resolved=ref.object.type==='tag'?api(`repos/${repo}/git/tags/${ref.object.sha}`).object.sha:ref.object.sha;
  if(resolved!==head)throw Error('Remote tag changed since checkout');
  const releases=api(`repos/${repo}/releases?per_page=100`),existing=releases.find(r=>r.tag_name===tag&&!r.draft);
  let complete=false,parts={android:false,windows:false,macos:false};
  if(existing){
   const info=verifyPublishedRelease(existing,repo,tag,head,{allowPartial:true});
   complete=info.complete;parts=info.parts;
  }
  if(process.env.GITHUB_OUTPUT){
   fs.appendFileSync(process.env.GITHUB_OUTPUT,`published=${complete}\n`);
   for(const p of releaseParts)fs.appendFileSync(process.env.GITHUB_OUTPUT,`has_${p}=${!!parts[p]}\n`);
  }
  console.log(complete?'Published release verified; skip duplicate build and publication':existing?`Partial release verified (${releaseParts.filter(p=>parts[p]).join(', ')||'none'}); build missing platforms`:'No published release; continue building');
  return;
 }
 if(task!=='publish')throw Error('Use validate, windows, mac-updater, published or publish [all|android|windows|macos]');
 if(!['all',...releaseParts].includes(partArg))throw Error(`Unknown publish part: ${partArg}`);
 const head=validateRelease(tag),repo=process.env.GITHUB_REPOSITORY;if(repo!=='Wonwayshon/jianpu-workbench')throw Error('Publishing is restricted to the upstream repository');
 const endpoint=`repos/${repo}`,ref=api(`${endpoint}/git/ref/tags/${tag}`),resolved=ref.object.type==='tag'?api(`${endpoint}/git/tags/${ref.object.sha}`).object.sha:ref.object.sha;
 if(resolved!==head)throw Error('Remote tag changed since the build');
 const releases=JSON.parse(gh('api',`${endpoint}/releases?per_page=100`)),existing=releases.find(r=>r.tag_name===tag);
 if(existing&&!existing.draft){
  const info=verifyPublishedRelease(existing,repo,tag,head,{allowPartial:partArg!=='all'});
  if(info.complete||(partArg!=='all'&&info.parts[partArg])){
   console.log(`Release part "${partArg}" already published and verified`);return;
  }
 }
 const notes=fs.readFileSync(path.join(root,'docs/releases',`${tag}.md`),'utf8');
 verifyProvenance(out,repo,tag,head,partAttestedPackages(partArg,version,signed));
 const previous=releases.filter(r=>!r.draft&&!r.prerelease&&r.tag_name!==tag&&/^v\d+\.\d+\.\d+$/.test(r.tag_name)).sort((a,b)=>compareVersions(b.tag_name,a.tag_name))[0];
 if(previous){
  if(compareVersions(tag,previous.tag_name)<=0)throw Error('Refuse to replace a newer stable release with an older version');
  const metadata=api(`${endpoint}/contents/project.json?ref=${previous.tag_name}`),old=JSON.parse(Buffer.from(metadata.content,'base64').toString('utf8'));
  if(project.androidVersionCode<=old.androidVersionCode)throw Error('Android versionCode must increase to allow updates');
 }
 // Full single-shot publish (partArg === 'all') keeps the exact atomic draft->publish flow.
 if(partArg==='all'){
  fs.copyFileSync(path.join(root,'LICENSE'),path.join(out,'LICENSE'));
  if(signed){
   const manifest=updaterManifest(repo,version,notes,name=>fs.readFileSync(path.join(out,name),'utf8'));
   fs.writeFileSync(path.join(out,'latest.json'),JSON.stringify(manifest,null,2)+'\n');
  }
  const names=expectedFiles(version,signed);
  const payload=names.slice(0,-1).map(name=>fileRecord(out,name));
  const sum=names.at(-1);fs.writeFileSync(path.join(out,sum),payload.map(f=>`${f.hash}  ${f.name}`).join('\n')+'\n');
  const files=[...payload,fileRecord(out,sum)];
  let release=existing||api(`${endpoint}/releases`,'POST',{tag_name:tag,draft:true,name:`笛调之间 ${version}`,body:androidDownloads(repo,version)+'\n\n'+notes});
  uploadGroup(tag,repo,out,files.map(f=>f.name));
  release=api(`${endpoint}/releases/${release.id}`);verifyAssets(release.assets,files);
  release=api(`${endpoint}/releases/${release.id}`,'PATCH',{draft:false,make_latest:'true'});
  verifyAssets(release.assets,files);
  let latest;for(let attempt=0;attempt<5;attempt++){latest=api(`${endpoint}/releases/latest`);if(latest.id===release.id&&!latest.draft)break;if(attempt<4)await new Promise(resolve=>setTimeout(resolve,1000))}
  if(latest.id!==release.id||latest.draft)throw Error('Latest release verification failed; preserve previous releases');
  verifyAssets(latest.assets,files);
  for(const old of obsoleteReleases(api(`${endpoint}/releases?per_page=100`),tag))gh('release','delete',old.tag_name,'--repo',repo,'--yes','--cleanup-tag');
  console.log(`Published and verified ${release.html_url} (${files.length} assets)`);
  return;
 }
 // Progressive per-platform publish: ensure release exists, upload this part + missing source files, refresh latest.json & SHA256SUMS.
 let release=existing;
 if(!release){
  try{
   release=api(`${endpoint}/releases`,'POST',{tag_name:tag,draft:true,name:`笛调之间 ${version}`,body:androidDownloads(repo,version)+'\n\n'+notes});
  }catch(err){
   const retry=JSON.parse(gh('api',`${endpoint}/releases?per_page=100`)).find(r=>r.tag_name===tag);
   if(!retry)throw err;
   release=retry;
  }
 }
 const existingNames=new Set((release.assets||[]).filter(a=>a.state==='uploaded').map(a=>a.name));
 const toUpload=[...partFiles(partArg,version,signed)];
 if(fs.existsSync(path.join(out,sourceZip(version)))&&!existingNames.has(sourceZip(version)))toUpload.push(sourceZip(version));
 if(!existingNames.has('LICENSE')){
  fs.copyFileSync(path.join(root,'LICENSE'),path.join(out,'LICENSE'));
  toUpload.push('LICENSE');
 }
 const partRecords=toUpload.map(name=>fileRecord(out,name));
 uploadGroup(tag,repo,out,toUpload);
 release=await refreshMetadata(endpoint,release.id,tag,repo,out,version,notes,signed);
 verifyAssets(release.assets,partRecords,{exact:false});
 if(release.draft){
  release=api(`${endpoint}/releases/${release.id}`,'PATCH',{draft:false,make_latest:'true'});
  verifyAssets(release.assets,partRecords,{exact:false});
  let latest;for(let attempt=0;attempt<5;attempt++){latest=api(`${endpoint}/releases/latest`);if(latest.id===release.id&&!latest.draft)break;if(attempt<4)await new Promise(resolve=>setTimeout(resolve,1000))}
  if(latest.id!==release.id||latest.draft)throw Error('Latest release verification failed; preserve previous releases');
  verifyAssets(latest.assets,partRecords,{exact:false});
 }
 const allExpected=expectedFiles(version,signed);
 const complete=allExpected.every(n=>release.assets.some(a=>a.name===n&&a.state==='uploaded'));
 if(complete){
  for(const old of obsoleteReleases(api(`${endpoint}/releases?per_page=100`),tag))gh('release','delete',old.tag_name,'--repo',repo,'--yes','--cleanup-tag');
 }
 console.log(`Published part "${partArg}" to ${release.html_url} (${release.assets.length}/${allExpected.length} assets${complete?', complete & old releases pruned':', awaiting remaining platforms'})`);
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
// Modified by AI on 2026-12-29 09:32:00
