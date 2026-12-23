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
function androidDownloads(repo,version){
 const link=abi=>`https://github.com/${repo}/releases/download/v${version}/${androidApk(version,abi)}`;
 return `**Android 下载**　[ARM64 手机和平板](${link('arm64-v8a')}) · [x86_64 设备和模拟器](${link('x86_64')}) · [二合一通用版](${link('universal')})\n\n不确定设备架构时可选通用版。旧版应用内更新继续使用通用版，新版优先下载对应架构的精简包。`;
}
function attestedPackages(version,signed){
 const packages=[...androidVariants.map(abi=>androidApk(version,abi)),`flute-key-lab-macos-arm64-${version}.dmg`,`flute-key-lab-macos-arm64-${version}.zip`,windowsSetup(version)];
 if(signed)packages.push(macUpdate(version));
 return packages;
}
export function expectedFiles(version=project.version,signed=false){
 const base=[...attestedPackages(version,signed),`flute-key-lab-project-${version}.zip`,'LICENSE'];
 if(signed)base.push(macUpdate(version)+'.sig',windowsSetup(version)+'.sig','latest.json');
 return [...base,`SHA256SUMS-${version}.txt`];
}
export function updaterManifest(repo,version,notes,readSignature){
 const platforms=Object.fromEntries([['darwin-aarch64',macUpdate(version)],['windows-x86_64',windowsSetup(version)]].map(([platform,file])=>{
  const signature=readSignature(file+'.sig').trim();
  if(!/^[A-Za-z0-9+/]+={0,2}$/.test(signature)||signature.length<100||signature.length>4096)throw Error(`Invalid updater signature: ${file}`);
  return [platform,{signature,url:`https://github.com/${repo}/releases/download/v${version}/${file}`}];
 }));
 return {version,notes,platforms};
}
export function verifyTag(tag){if(tag!==`v${project.version}`)throw Error('Tag must match project.json exactly');return tag}
export function verifyAssets(assets,files){
 if(assets.length!==files.length)throw Error('Unexpected Release asset count');
 // Legacy clients download the first APK and require the original filename.
 if(assets.find(a=>a.name.endsWith('.apk'))?.name!==androidApk(project.version,'universal')){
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
function command(cmd,args,input){const r=spawnSync(cmd,args,{cwd:root,input,encoding:'utf8',maxBuffer:32*1024*1024});if(r.status!==0)throw Error(`${cmd} failed: ${r.stderr}`);return r.stdout.trim()}
const gh=(...args)=>command('gh',args);
const api=(p,method='GET',body)=>JSON.parse(command('gh',['api',p,'--method',method,...(body?['--input','-']:[])],body?JSON.stringify(body):undefined));
function verifyProvenance(dir,repo,tag,head,signed){
 for(const name of attestedPackages(project.version,signed)){
  console.log(`Verifying build provenance for ${name}`);
  gh('attestation','verify',path.join(dir,name),'--repo',repo,
   '--signer-workflow',`${repo}/.github/workflows/release.yml`,
   '--source-ref',`refs/tags/${tag}`,'--source-digest',head,
   '--predicate-type','https://slsa.dev/provenance/v1','--deny-self-hosted-runners');
 }
}
// Rebuilds contain timestamps/signatures. Verify the published files against their own
// manifest and GitHub digests, never against a second build of the same source tag.
export function verifyPublishedRelease(release,repo,tag,head){
 if(release.draft||release.prerelease||release.tag_name!==tag)throw Error('Expected a published stable release');
 const signed=release.assets.some(a=>a.name==='latest.json');
 const names=expectedFiles(project.version,signed);
 if(release.assets.length!==names.length||new Set(release.assets.map(a=>a.name)).size!==names.length||release.assets.some(a=>!names.includes(a.name)))throw Error('Unexpected Release asset count or names');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jianpu-release-verify-'));
 try{
  gh('release','download',tag,'--repo',repo,'--dir',dir);
  const files=names.map(name=>{const data=fs.readFileSync(path.join(dir,name));if(!data.length)throw Error('Empty published asset');return {name,size:data.length,hash:crypto.createHash('sha256').update(data).digest('hex')}});
  const rows=fs.readFileSync(path.join(dir,names.at(-1)),'utf8').trim().split(/\r?\n/),hashes=new Map();
  for(const row of rows){const m=/^([a-f0-9]{64})  (.+)$/.exec(row);if(!m||hashes.has(m[2]))throw Error('Invalid published checksum manifest');hashes.set(m[2],m[1])}
  if(hashes.size!==names.length-1||files.slice(0,-1).some(f=>hashes.get(f.name)!==f.hash))throw Error('Published checksum verification failed');
  verifyAssets(release.assets,files);
  verifyProvenance(dir,repo,tag,head,signed);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
export function validateRelease(tag){
 verifyTag(tag);const head=command('git',['rev-parse','HEAD']),tagHead=command('git',['rev-parse',`${tag}^{commit}`]);
 if(head!==tagHead)throw Error('Release must build the exact tagged commit');return head;
}
async function main(){
 const task=process.argv[2],tag=process.env.GITHUB_REF_NAME,version=project.version,out=path.join(root,'outputs');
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
  if(existing)verifyPublishedRelease(existing,repo,tag,head);
  if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,`published=${!!existing}\n`);
  console.log(existing?'Published release verified; skip duplicate build and publication':'No published release; continue building');return;
 }
 if(task!=='publish')throw Error('Use validate, windows, published or publish');
 const head=validateRelease(tag),repo=process.env.GITHUB_REPOSITORY;if(repo!=='Wonwayshon/jianpu-workbench')throw Error('Publishing is restricted to the upstream repository');
 const endpoint=`repos/${repo}`,ref=api(`${endpoint}/git/ref/tags/${tag}`),resolved=ref.object.type==='tag'?api(`${endpoint}/git/tags/${ref.object.sha}`).object.sha:ref.object.sha;
 if(resolved!==head)throw Error('Remote tag changed since the build');
 const releases=JSON.parse(gh('api',`${endpoint}/releases?per_page=100`)),existing=releases.find(r=>r.tag_name===tag);
 if(existing&&!existing.draft){verifyPublishedRelease(existing,repo,tag,head);console.log('Release already published and verified');return}
 fs.copyFileSync(path.join(root,'LICENSE'),path.join(out,'LICENSE'));
 const notes=fs.readFileSync(path.join(root,'docs/releases',`${tag}.md`),'utf8');
 if(signed){
  const manifest=updaterManifest(repo,version,notes,name=>fs.readFileSync(path.join(out,name),'utf8'));
  fs.writeFileSync(path.join(out,'latest.json'),JSON.stringify(manifest,null,2)+'\n');
 }
 verifyProvenance(out,repo,tag,head,signed);
 const names=expectedFiles(version,signed);
 const payload=names.slice(0,-1).map(name=>{const data=fs.readFileSync(path.join(out,name));if(!data.length)throw Error('Empty release asset');return {name,size:data.length,hash:crypto.createHash('sha256').update(data).digest('hex')}});
 const sum=names.at(-1);fs.writeFileSync(path.join(out,sum),payload.map(f=>`${f.hash}  ${f.name}`).join('\n')+'\n');
 const sums=fs.readFileSync(path.join(out,sum)),files=[...payload,{name:sum,size:sums.length,hash:crypto.createHash('sha256').update(sums).digest('hex')}];
 const previous=releases.filter(r=>!r.draft&&!r.prerelease&&/^v\d+\.\d+\.\d+$/.test(r.tag_name)).sort((a,b)=>compareVersions(b.tag_name,a.tag_name))[0];
 if(previous){
  if(compareVersions(tag,previous.tag_name)<=0)throw Error('Refuse to replace a newer stable release with an older version');
  const metadata=api(`${endpoint}/contents/project.json?ref=${previous.tag_name}`),old=JSON.parse(Buffer.from(metadata.content,'base64').toString('utf8'));
  if(project.androidVersionCode<=old.androidVersionCode)throw Error('Android versionCode must increase to allow updates');
 }
 // The existing tag is verified above. Omit target_commitish: an explicit old SHA
 // can trigger workflow-write checks when main's workflow changes during a build.
 let release=existing||api(`${endpoint}/releases`,'POST',{tag_name:tag,draft:true,name:`笛调之间 ${version}`,body:androidDownloads(repo,version)+'\n\n'+notes});
 // Finish uploading the universal APK before gh can start parallel uploads.
 const universal=androidApk(version,'universal');
 gh('release','upload',tag,path.join(out,universal),'--repo',repo,'--clobber');
 gh('release','upload',tag,...files.filter(f=>f.name!==universal).map(f=>path.join(out,f.name)),'--repo',repo,'--clobber');
 release=api(`${endpoint}/releases/${release.id}`);verifyAssets(release.assets,files);
 release=api(`${endpoint}/releases/${release.id}`,'PATCH',{draft:false,make_latest:'true'});
 verifyAssets(release.assets,files);
 let latest;for(let attempt=0;attempt<5;attempt++){latest=api(`${endpoint}/releases/latest`);if(latest.id===release.id&&!latest.draft)break;if(attempt<4)await new Promise(resolve=>setTimeout(resolve,1000))}
 if(latest.id!==release.id||latest.draft)throw Error('Latest release verification failed; preserve previous releases');
 verifyAssets(latest.assets,files);
 // Only prune strictly older stable versions after the new one is published and verified.
 for(const old of obsoleteReleases(api(`${endpoint}/releases?per_page=100`),tag))gh('release','delete',old.tag_name,'--repo',repo,'--yes','--cleanup-tag');
 console.log(`Published and verified ${release.html_url} (${files.length} assets)`);
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
// Modified by AI on 2026-12-21 16:47:58
