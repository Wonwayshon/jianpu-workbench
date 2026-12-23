const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const c=vm.createContext({URL});vm.runInContext('window=globalThis',c);vm.runInContext(fs.readFileSync('web/vendor/markdown-it/markdown-it.min.js','utf8'),c);vm.runInContext(fs.readFileSync('web/app-updates.js','utf8'),c);const U=c.window.AppUpdates,root='https://github.com/'+U.REPO;
assert.ok(U.newer('v1.20.10','1.20.2'));assert.ok(!U.newer('v1.20.2','1.20.2'));assert.ok(!U.newer('v1.19.9','1.20.2'));assert.ok(!U.newer('v1.21.0-beta','1.20.2'));
const release={tag_name:'v1.20.3',html_url:root+'/releases/tag/v1.20.3',body:'Update',assets:[{state:'uploaded',name:'flute-key-lab-1.20.3.apk',size:100,browser_download_url:root+'/releases/download/v1.20.3/flute-key-lab-1.20.3.apk'}]};
assert.ok(U.release(release,'1.20.2','android','arm64').hasInstaller);assert.equal(U.release(release,'1.20.2','darwin','arm64').download,release.html_url);
const apk={...release.assets[0],digest:'sha256:'+'a'.repeat(64)};
assert.equal(U.release({...release,assets:[apk]},'1.20.2','android','arm64').installer.hash,'a'.repeat(64));
assert.equal(U.release({...release,assets:[{...apk,digest:'sha256:bad'}]},'1.20.2','android','arm64').installer,null);
const asset=name=>({...apk,name,browser_download_url:root+'/releases/download/v1.20.3/'+name});
const arm=asset('flute-key-lab-android-arm64-v8a-1.20.3.apk');
const x86={...asset('flute-key-lab-android-x86_64-1.20.3.apk'),size:200,digest:'sha256:'+'b'.repeat(64)};
const android=(arch,...assets)=>U.release({...release,assets},'1.20.2','android',arch);
for(const [abi,match,other] of [['arm64-v8a',arm,x86],['x86_64',x86,arm]]){
 const result=android(abi,other,apk,match);
 assert.equal(result.download,match.browser_download_url);
 assert.equal(result.installer.size,match.size);
 assert.equal(result.installer.hash,match.digest.slice(7));
 assert.equal(result.installer.universal,false);
 assert.equal(android(abi,other).download,release.html_url);
 assert.equal(android(abi,other).installer,null);
 assert.equal(android(abi,other,apk).installer.universal,true);
 assert.equal(android(abi,other,{...match,digest:'sha256:bad'}).installer,null);
 assert.equal(android(abi,{...match,browser_download_url:other.browser_download_url}).hasInstaller,false);
}
for(const abi of ['x86','armeabi-v7a','unknown','x64',undefined])assert.equal(android(abi,x86,arm).hasInstaller,false);
const desktop={...release,assets:[asset('latest.json'),asset('flute-key-lab-macos-arm64-1.20.3.app.tar.gz'),asset('flute-key-lab-macos-arm64-1.20.3.dmg')]};
assert.ok(U.release(desktop,'1.20.2','darwin','arm64').signedDesktop);
assert.ok(!U.release(desktop,'1.20.2','darwin','x64').signedDesktop);
assert.ok(!U.release({...desktop,assets:desktop.assets.slice(1)},'1.20.2','darwin','arm64').signedDesktop);
for(const url of ['https://evil.test/file.apk','https://github.com/other/repo/releases/download/v1.20.3/file.apk',root+'/releases/download/v1.20.3/../other/file.apk',root+'/releases/download/v1.20.2/file.apk']){const modified={...release,assets:[{...release.assets[0],browser_download_url:url}]};assert.equal(U.release(modified,'1.20.2','android','arm64').hasInstaller,false)}
for(const changes of [{prerelease:true},{draft:true},{tag_name:'bad'},{html_url:'https://evil.test/'}])assert.throws(()=>U.release({...release,...changes},'1.20.2','android','arm64'));
const markdown=U.renderNotes([
 '# 更新说明','', '- **加粗** 与 *斜体*','  - 子列表','',
 '1. [发布页](../)','2. `行内代码`','',
 '| 平台 | 状态 |','| --- | --- |','| Android | 完成 |','',
 '完整日志 https://github.com/example/repo/compare/v1...v2','',
 '![只读替代文本](https://example.com/banner.png)','',
 '[无效链接](javascript:alert%281%29) [文件](file:///tmp/private) [编码](&#106;avascript:alert%281%29)','',
 '<img src=bad onerror=run()>'
].join('\n'),release.html_url);
for(const pattern of [/<h1>更新说明<\/h1>/,/<ul>[\s\S]*<strong>加粗<\/strong>/,/<em>斜体<\/em>/,/<ol>/,/<code>行内代码<\/code>/,/<table>/,/href="https:\/\/github\.com\/example\/repo\/compare\/v1\.\.\.v2"/,/rel="noopener noreferrer"/,/只读替代文本/,/&lt;img/])assert.match(markdown,pattern);
assert.doesNotMatch(markdown,/<img|href="(?:javascript|file):|https:\/\/example\.com\/banner\.png/i);
(async()=>{
 let request;c.Platform={request:async(...args)=>(request=args,{status:200,text:async()=>JSON.stringify(release)})};
 assert.ok((await U.check('1.20.2','android','arm64')).newer);assert.equal(request[0],'GET');assert.ok(!request[2].Authorization);
 c.Platform.request=async()=>({status:404});await assert.rejects(U.check('1.20.2','android','arm64'),/私有/);
 c.Platform.request=async()=>({status:429});await assert.rejects(U.check('1.20.2','android','arm64'),/受限/);
 console.log('PASS: version comparisons, correct platform assets, trusted release URLs, safe Markdown, private/rate-limited repositories and credential-free update requests.');
})().catch(e=>{console.error(e);process.exitCode=1});
// Modified by AI on 2026-12-21 16:07:57
