const assert=require('node:assert/strict');
(async()=>{
 const {expectedFiles,updaterManifest,verifyTag,verifyAssets,obsoleteReleases,compareVersions,project}=await import('../../scripts/ci-release.mjs');
 assert.equal(compareVersions('v1.21.4','v1.21.3'),1);assert.equal(compareVersions('v1.21.4','v1.22.0'),-1);assert.equal(compareVersions('v1.21.4','v1.21.4'),0);assert.throws(()=>compareVersions('nightly','v1.0.0'));
 assert.equal(expectedFiles().length,9);assert.equal(new Set(expectedFiles()).size,9);
 assert.ok(!expectedFiles().includes('instrument-audition.html'));
 const signed=expectedFiles(project.version,true),repo='Wonwayshon/jianpu-workbench',signature='A'.repeat(160);
 assert.equal(signed.length,13);assert.ok(signed.includes('latest.json'));
 const manifest=updaterManifest(repo,project.version,'notes',()=>signature);
 assert.equal(manifest.version,project.version);
 for(const target of ['darwin-aarch64','windows-x86_64']){
  const data=manifest.platforms[target],file=new URL(data.url).pathname.split('/').at(-1);
  assert.equal(data.signature,signature);assert.ok(signed.includes(file)&&signed.includes(file+'.sig'));
 }
 assert.throws(()=>updaterManifest(repo,project.version,'',()=>''),/signature/);
 const workflow=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../.github/workflows/release.yml'),'utf8');
 assert.match(workflow,/node scripts\/ci-release.mjs published/);
 assert.equal((workflow.match(/if: needs\.verify\.outputs\.published != 'true'/g)||[]).length,6);
 for(const part of ['android','windows','macos'])assert.match(workflow,new RegExp(`node scripts/ci-release\\.mjs publish ${part}`));
 assert.ok(!workflow.includes('build:audition'));assert.ok(!workflow.includes('instrument-audition.html'));
 assert.equal(verifyTag(`v${project.version}`),`v${project.version}`);assert.throws(()=>verifyTag('v0.0.1'));
 const files=expectedFiles().map(name=>({name,size:10,hash:'a'.repeat(64)})),assets=files.map(f=>({...f,state:'uploaded',digest:`sha256:${f.hash}`}));
 assert.equal(assets.find(a=>a.name.endsWith('.apk')).name,`flute-key-lab-${project.version}.apk`);
 assert.throws(()=>verifyAssets([...assets.slice(1),assets[0]],files),/Universal APK must be first/);
 verifyAssets(assets,files);assert.throws(()=>verifyAssets(assets.slice(1),files));assert.throws(()=>verifyAssets(assets.map((a,i)=>i? a:{...a,digest:'bad'}),files));assert.throws(()=>verifyAssets(assets.map((a,i)=>i? a:{...a,size:9}),files));
 const releases=[{tag_name:'v1.21.3'},{tag_name:'v1.21.4'},{tag_name:'v1.22.0'},{tag_name:'v2.0.0'},{tag_name:'v1.20.0',draft:true},{tag_name:'v1.20.1',prerelease:true},{tag_name:'nightly'}];
 assert.deepEqual(obsoleteReleases(releases,'v1.21.4').map(x=>x.tag_name),['v1.21.3']);
 assert.deepEqual(obsoleteReleases([{tag_name:'v1.23.46'},{tag_name:'v1.23.47'},{tag_name:'v1.23.48'}],'v1.23.48').map(r=>r.tag_name),['v1.23.46','v1.23.47']);
 console.log('PASS: tag/version mismatch fails; all asset counts/sizes/digests required; only strictly older stable releases removed');
})().catch(e=>{console.error(e);process.exitCode=1});
// Modified by AI on 2026-12-21 16:48:18
