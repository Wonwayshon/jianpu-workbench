const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const tmp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'jianpu-publish-test-')));
try{
 fs.mkdirSync(path.join(tmp,'scripts'));fs.mkdirSync(path.join(tmp,'bin'));fs.mkdirSync(path.join(tmp,'outputs'));fs.mkdirSync(path.join(tmp,'docs/releases'),{recursive:true});
 const project=require('../../project.json'),tag=`v${project.version}`;
 fs.writeFileSync(path.join(tmp,'project.json'),JSON.stringify(project));fs.writeFileSync(path.join(tmp,'LICENSE'),'test license');fs.writeFileSync(path.join(tmp,'docs/releases',`${tag}.md`),'Test release');
 const stamp=spawnSync('date',['+%Y-%m-%d %H:%M:%S'],{encoding:'utf8'}).stdout.trim();
 fs.writeFileSync(path.join(tmp,'scripts/ci-release.mjs'),fs.readFileSync('scripts/ci-release.mjs','utf8').replace(/^\/\/ Modified by AI on .*$/m,'// '+'Modified by AI on '+stamp));
 const apks=[`flute-key-lab-${project.version}.apk`,`flute-key-lab-android-arm64-v8a-${project.version}.apk`,`flute-key-lab-android-x86_64-${project.version}.apk`];
 for(const name of [...apks,`flute-key-lab-macos-arm64-${project.version}.dmg`,`flute-key-lab-macos-arm64-${project.version}.zip`,`flute-key-lab-windows-x64-${project.version}.exe`,`flute-key-lab-project-${project.version}.zip`,'instrument-audition.html'])fs.writeFileSync(path.join(tmp,'outputs',name),'test build '+name);
 const sha='1'.repeat(40);fs.writeFileSync(path.join(tmp,'bin/git'),`#!/usr/bin/env node\nconsole.log('${sha}');\n`,{mode:0o755});
 fs.writeFileSync(path.join(tmp,'bin/gh'),`#!/usr/bin/env node
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const file=process.env.PUBLISH_TEST_STATE,s=JSON.parse(fs.readFileSync(file)),args=process.argv.slice(2),old={id:1,tag_name:'v1.0.0',draft:false,prerelease:false,assets:[]};
const save=()=>fs.writeFileSync(file,JSON.stringify(s)),out=x=>{save();console.log(JSON.stringify(x))};
if(args[0]==='attestation'&&args[1]==='verify'){
 const repo='Wonwayshon/jianpu-workbench',file=args[2],name=path.basename(file);
 const options={'--repo':repo,'--signer-workflow':repo+'/.github/workflows/release.yml','--source-ref':'refs/tags/${tag}','--source-digest':'${sha}','--predicate-type':'https://slsa.dev/provenance/v1'};
 for(const [flag,value] of Object.entries(options))if(!args.includes(flag)||args[args.indexOf(flag)+1]!==value)throw Error('Invalid '+flag);
 if(!args.includes('--deny-self-hosted-runners'))throw Error('Missing runner restriction');
 if(!s.attested[name]||fs.readFileSync(file).toString('base64')!==s.attested[name])throw Error('Missing matching build provenance for '+name);
 s.verified.push(name);save();
}else if(args[0]==='api'){
 const url=args[1],method=args.includes('--method')?args[args.indexOf('--method')+1]:'GET';
 if(url.includes('/git/ref/'))out({object:{type:'commit',sha:'${sha}'}});
 else if(url.includes('/contents/'))out({content:Buffer.from(JSON.stringify({androidVersionCode:1})).toString('base64')});
 else if(url.endsWith('/releases?per_page=100'))out([...(s.removed?[]:[old]),...(s.release?[s.release]:[])]);
 else if(url.includes('/releases/tags/')){console.error('Draft tag lookup is intentionally unavailable');process.exit(1)}
 else if(url.endsWith('/releases')&&method==='POST'){const body=JSON.parse(fs.readFileSync(0,'utf8'));if(body.target_commitish!==undefined)throw Error('Explicit target SHA triggers workflow permission checks');if(body.tag_name!=='${tag}')throw Error('Release must use verified existing tag');s.events.push('create-draft');s.release={...body,id:2,assets:[],html_url:'https://example.invalid/release'};out(s.release)}
 else if(url.endsWith('/releases/2')&&method==='GET')out(s.release);
 else if(url.endsWith('/releases/2')&&method==='PATCH'){if(!s.allowPartial&&s.release.assets.length!==(process.env.JIANPU_UPDATER_PUBLIC_KEY?13:9))throw Error('Published before all uploads');Object.assign(s.release,JSON.parse(fs.readFileSync(0,'utf8')));s.events.push('publish');out(s.release)}
 else if(url.endsWith('/releases/latest')){s.latestCalls++;out(s.latestCalls===1?old:s.release)}
 else throw Error('Unexpected API '+method+' '+url);
}else if(args[0]==='release'&&args[1]==='download'){
 const dir=args[args.indexOf('--dir')+1];
 const patternIdx=args.indexOf('--pattern'),pattern=patternIdx>=0?args[patternIdx+1]:null;
 for(const [name,data] of Object.entries(s.payload)){if(pattern&&name!==pattern)continue;let b=Buffer.from(data,'base64');if(s.corruptDownload&&name.endsWith('.apk'))b=Buffer.from('corrupted remote file');fs.writeFileSync(path.join(dir,name),b)}s.events.push(pattern?'download-pattern':'download');save();
}else if(args[0]==='release'&&args[1]==='upload'){
 const files=args.slice(3,args.indexOf('--repo'));
 const hasApk=s.release.assets.some(a=>a.name.endsWith('.apk'));
 if(!hasApk&&files.some(f=>path.basename(f).endsWith('.apk'))&&(files.length!==1||path.basename(files[0])!=='${apks[0]}'))throw Error('Upload universal APK alone first');
 s.payload={...s.payload,...Object.fromEntries(files.map(f=>[path.basename(f),fs.readFileSync(f).toString('base64')]))};
 for(const f of files){const name=path.basename(f),b=fs.readFileSync(f),entry={name,size:b.length,state:'uploaded',digest:'sha256:'+crypto.createHash('sha256').update(b).digest('hex')};const idx=s.release.assets.findIndex(a=>a.name===name);if(idx>=0)s.release.assets[idx]=entry;else s.release.assets.push(entry)}
 if(s.corrupt)s.release.assets[0].digest='sha256:bad';s.events.push(s.release.assets.length===1?'universal':'upload');save();
}else if(args[0]==='release'&&args[1]==='delete'){
 if(s.release.draft||s.latestCalls<2)throw Error('Deleted old release too soon');s.removed=true;s.events.push('delete-old');save();
}else throw Error('Unexpected gh command');
`,{mode:0o755});
 for(const signed of [false,true])for(const corrupt of [false,true]){
  const updaterKey=signed?'public signing fixture':'';
  if(signed){
   const mac=`flute-key-lab-macos-arm64-${project.version}.app.tar.gz`,windows=`flute-key-lab-windows-x64-${project.version}.exe`;
   fs.writeFileSync(path.join(tmp,'outputs',mac),'test signed mac updater');
   for(const name of [mac,windows])fs.writeFileSync(path.join(tmp,'outputs',name+'.sig'),'A'.repeat(160));
  }
  const packages=[...apks,`flute-key-lab-macos-arm64-${project.version}.dmg`,`flute-key-lab-macos-arm64-${project.version}.zip`,`flute-key-lab-windows-x64-${project.version}.exe`];
  if(signed)packages.push(`flute-key-lab-macos-arm64-${project.version}.app.tar.gz`);
  const attested=Object.fromEntries(packages.map(name=>[name,fs.readFileSync(path.join(tmp,'outputs',name)).toString('base64')]));
  const state=path.join(tmp,'state.json');
  fs.writeFileSync(state,JSON.stringify({events:[],latestCalls:0,verified:[],attested,corrupt}));
  const r=spawnSync(process.execPath,[path.join(tmp,'scripts/ci-release.mjs'),'publish'],{env:{...process.env,JIANPU_UPDATER_PUBLIC_KEY:updaterKey,PATH:path.join(tmp,'bin')+path.delimiter+process.env.PATH,GITHUB_REF_NAME:tag,GITHUB_REPOSITORY:'Wonwayshon/jianpu-workbench',PUBLISH_TEST_STATE:state},encoding:'utf8'});
  const result=JSON.parse(fs.readFileSync(state));
  assert.deepEqual(result.verified,packages);
  for(const name of apks){
   assert.ok(result.release.body.includes(`https://github.com/Wonwayshon/jianpu-workbench/releases/download/${tag}/${name}`));
   assert.ok(Buffer.from(result.payload[`SHA256SUMS-${project.version}.txt`],'base64').toString().includes('  '+name+'\n'));
  }
  if(corrupt){assert.notEqual(r.status,0);assert.equal(result.release.draft,true);assert.equal(result.removed,undefined);assert.deepEqual(result.events,['create-draft','universal','upload'])}
  else{assert.equal(r.status,0,r.stderr);assert.deepEqual(result.events,['create-draft','universal','upload','publish','delete-old']);assert.equal(result.latestCalls,2);assert.equal(result.release.assets.length,signed?13:9);
   if(signed){
    const manifest=JSON.parse(Buffer.from(result.payload['latest.json'],'base64').toString());
    assert.equal(manifest.version,project.version);
    assert.ok(manifest.platforms['darwin-aarch64'].url.endsWith('.app.tar.gz'));
    assert.ok(manifest.platforms['windows-x86_64'].url.endsWith('.exe'));
   }assert.ok(!result.release.assets.some(a=>a.name==='instrument-audition.html'));assert.ok(!fs.readFileSync(path.join(tmp,'outputs',`SHA256SUMS-${project.version}.txt`),'utf8').includes('instrument-audition.html'));
   const published=JSON.stringify(result.release.assets);
   // Fresh binaries differ even for the same source tag; never replace the published set.
   for(const name of Object.keys(result.payload))fs.writeFileSync(path.join(tmp,'outputs',name),'different rebuild '+name);
   const again=task=>spawnSync(process.execPath,[path.join(tmp,'scripts/ci-release.mjs'),task],{env:{...process.env,JIANPU_UPDATER_PUBLIC_KEY:updaterKey,PATH:path.join(tmp,'bin')+path.delimiter+process.env.PATH,GITHUB_REF_NAME:tag,GITHUB_REPOSITORY:'Wonwayshon/jianpu-workbench',PUBLISH_TEST_STATE:state,GITHUB_OUTPUT:path.join(tmp,'job-output')},encoding:'utf8'});
   let duplicate=again('publish');assert.equal(duplicate.status,0,duplicate.stderr);let next=JSON.parse(fs.readFileSync(state));assert.equal(JSON.stringify(next.release.assets),published);assert.deepEqual(next.events,['create-draft','universal','upload','publish','delete-old','download']);
   duplicate=again('published');assert.equal(duplicate.status,0,duplicate.stderr);assert.match(fs.readFileSync(path.join(tmp,'job-output'),'utf8'),/published=true/);
   next=JSON.parse(fs.readFileSync(state));assert.deepEqual(next.verified,[...packages,...packages,...packages]);
   const validProof=next.attested[packages.at(-1)];
   delete next.attested[packages.at(-1)];fs.writeFileSync(state,JSON.stringify(next));
   duplicate=again('published');assert.notEqual(duplicate.status,0);assert.match(duplicate.stderr,/Missing matching build provenance/);
   const missing=JSON.parse(fs.readFileSync(state));delete missing.release;missing.events=[];missing.removed=false;fs.writeFileSync(state,JSON.stringify(missing));
   for(const [name,data] of Object.entries(result.payload))fs.writeFileSync(path.join(tmp,'outputs',name),Buffer.from(data,'base64'));
   duplicate=again('publish');assert.notEqual(duplicate.status,0);assert.match(duplicate.stderr,/Missing matching build provenance/);
   assert.deepEqual(JSON.parse(fs.readFileSync(state)).events,[]);
   next.attested[packages.at(-1)]=validProof;next.corruptDownload=true;fs.writeFileSync(state,JSON.stringify(next));
   duplicate=again('publish');assert.notEqual(duplicate.status,0);assert.match(duplicate.stderr,/checksum verification failed/);next=JSON.parse(fs.readFileSync(state));assert.equal(JSON.stringify(next.release.assets),published);assert.equal(next.events.filter(e=>e==='upload').length,1);
   fs.writeFileSync(path.join(tmp,'job-output'),'');duplicate=again('published');assert.notEqual(duplicate.status,0);assert.equal(fs.readFileSync(path.join(tmp,'job-output'),'utf8'),'');}
 }
 // Progressive per-platform publishing: android -> windows -> macos onto the same Release.
 {
  const mac=`flute-key-lab-macos-arm64-${project.version}.app.tar.gz`,windows=`flute-key-lab-windows-x64-${project.version}.exe`;
  const allPackages=[...apks,`flute-key-lab-macos-arm64-${project.version}.dmg`,`flute-key-lab-macos-arm64-${project.version}.zip`,windows,mac];
  fs.writeFileSync(path.join(tmp,'outputs',mac),'progressive mac updater');
  for(const name of [mac,windows])fs.writeFileSync(path.join(tmp,'outputs',name+'.sig'),'B'.repeat(160));
  for(const name of [...apks,`flute-key-lab-macos-arm64-${project.version}.dmg`,`flute-key-lab-macos-arm64-${project.version}.zip`,windows,`flute-key-lab-project-${project.version}.zip`])fs.writeFileSync(path.join(tmp,'outputs',name),'prog build '+name);
  const attested=Object.fromEntries(allPackages.map(name=>[name,fs.readFileSync(path.join(tmp,'outputs',name)).toString('base64')]));
  const state=path.join(tmp,'prog-state.json'),outFile=path.join(tmp,'prog-output');
  fs.writeFileSync(state,JSON.stringify({events:[],latestCalls:0,verified:[],attested,allowPartial:true}));
  const runPart=(...args)=>{
   fs.writeFileSync(outFile,'');
   return spawnSync(process.execPath,[path.join(tmp,'scripts/ci-release.mjs'),...args],{env:{...process.env,JIANPU_UPDATER_PUBLIC_KEY:'public signing fixture',PATH:path.join(tmp,'bin')+path.delimiter+process.env.PATH,GITHUB_REF_NAME:tag,GITHUB_REPOSITORY:'Wonwayshon/jianpu-workbench',PUBLISH_TEST_STATE:state,GITHUB_OUTPUT:outFile},encoding:'utf8'});
  };
  // 1. Android finishes first -> publishes immediately; old release preserved until all platforms finish.
  let res=runPart('publish','android');assert.equal(res.status,0,res.stderr);
  let st=JSON.parse(fs.readFileSync(state));
  assert.equal(st.release.draft,false);assert.equal(st.removed,undefined);
  assert.equal(st.release.assets.find(a=>a.name.endsWith('.apk')).name,apks[0]);
  res=runPart('published');assert.equal(res.status,0,res.stderr);
  let ghOut=fs.readFileSync(outFile,'utf8');
  assert.match(ghOut,/published=false/);assert.match(ghOut,/has_android=true/);assert.match(ghOut,/has_windows=false/);assert.match(ghOut,/has_macos=false/);
  // 2. Windows finishes second -> appends installer + partial latest.json (windows-x86_64 only), old release still preserved.
  res=runPart('publish','windows');assert.equal(res.status,0,res.stderr);
  st=JSON.parse(fs.readFileSync(state));
  assert.equal(st.removed,undefined);
  let manifest=JSON.parse(Buffer.from(st.payload['latest.json'],'base64').toString());
  assert.deepEqual(Object.keys(manifest.platforms),['windows-x86_64']);
  // 3. Re-running already-published android part must not overwrite existing APKs.
  const winCount=st.events.filter(e=>e==='upload').length;
  res=runPart('publish','android');assert.equal(res.status,0,res.stderr);
  assert.equal(JSON.parse(fs.readFileSync(state)).events.filter(e=>e==='upload').length,winCount);
  // 4. macOS finishes last -> removes local windows.sig to prove cross-job sig download & merge into latest.json, then prunes old release.
  fs.rmSync(path.join(tmp,'outputs',windows+'.sig'));
  res=runPart('publish','macos');assert.equal(res.status,0,res.stderr);
  st=JSON.parse(fs.readFileSync(state));
  assert.equal(st.removed,true);assert.equal(st.release.assets.length,13);
  manifest=JSON.parse(Buffer.from(st.payload['latest.json'],'base64').toString());
  assert.deepEqual(Object.keys(manifest.platforms).sort(),['darwin-aarch64','windows-x86_64']);
  res=runPart('published');assert.equal(res.status,0,res.stderr);
  assert.match(fs.readFileSync(outFile,'utf8'),/published=true/);
 }
 // An old local audition output must never become a Release asset or checksum entry.
 console.log('PASS: new/draft publication, delayed latest, corrupt uploads, different duplicate builds, preflight skip output, progressive per-platform publication and downloaded-file integrity without overwriting published assets');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
// Modified by AI on 2026-12-29 09:33:00
