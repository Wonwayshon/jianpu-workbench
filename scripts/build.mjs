import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import {buildSync} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
export const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export const project=JSON.parse(fs.readFileSync(path.join(root,'project.json'),'utf8'));
if(!/^\d+\.\d+\.\d+$/.test(project.version)||!Number.isInteger(project.androidVersionCode)||project.androidVersionCode<1||project.androidVersionCode>2100000000)throw Error('project.json version/versionCode is invalid');
export const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const write=(p,s)=>{const dest=path.join(root,p);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,s)};
const writeIfChanged=(p,s)=>{const dest=path.join(root,p);if(fs.existsSync(dest)&&fs.readFileSync(dest,'utf8')===s)return;write(p,s)};
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const stripMarker=s=>s.replace(/^(?:\/\/|<!--|\/\*) Modified by AI on .*\n?/gm,'').trimEnd();
export function systemStamp(){const r=process.platform==='win32'?spawnSync('powershell',['-NoProfile','-NonInteractive','-Command','Get-Date -Format "yyyy-MM-dd HH:mm:ss"'],{encoding:'utf8'}):spawnSync('date',['+%Y-%m-%d %H:%M:%S'],{encoding:'utf8'});if(r.status!==0)throw Error('Cannot retrieve system timestamp');return r.stdout.trim()}
export function mark(s,ext,stamp=systemStamp()){const format=['.html','.xml'].includes(ext)?`<!-- Modified by AI on ${stamp} -->`:['.css','.scss','.less'].includes(ext)?`/* Modified by AI on ${stamp} */`:ext==='.py'?`# Modified by AI on ${stamp}`:`// Modified by AI on ${stamp}`;return stripMarker(s)+'\n'+format+'\n'}
function files(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(dir,e.name)):[path.join(dir,e.name)])}
function csp(html,desktop=false){const inline=[...html.matchAll(/<script\s*>([\s\S]*?)<\/script>/g)].map(m=>"'sha256-"+crypto.createHash('sha256').update(m[1]).digest('base64')+"'");return `default-src 'self'; script-src 'self' ${inline.join(' ')} 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https: blob:${desktop?' ipc: http://ipc.localhost':''}; worker-src 'self' blob:; media-src 'self' blob: data:; font-src 'self' data:; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'`}
function buildMaterialComponents(dest){
 const modules=['button/filled-button','button/filled-tonal-button','button/outlined-button','button/text-button',
  'iconbutton/filled-icon-button','tabs/tabs','tabs/secondary-tab','checkbox/checkbox','slider/slider',
  'labs/navigationbar/navigation-bar','labs/navigationtab/navigation-tab','labs/navigationdrawer/navigation-drawer','select/outlined-select','select/select-option','menu/menu','menu/menu-item','switch/switch','progress/circular-progress',
  'chips/filter-chip','labs/segmentedbutton/outlined-segmented-button','labs/segmentedbuttonset/outlined-segmented-button-set','list/list','list/list-item','dialog/dialog','ripple/ripple','iconbutton/icon-button','textfield/filled-text-field'];
 const dir=path.join(dest,'vendor/material');
 buildSync({stdin:{contents:modules.map(id=>`import '@material/web/${id}.js';`).concat("import './web/material-options.js';").join('\n'),resolveDir:root},
  bundle:true,minify:true,format:'iife',target:'es2020',outfile:path.join(dir,'components.js')});
 buildSync({
  stdin:{contents:"export {argbFromHex, hexFromArgb, Hct, SchemeTonalSpot, SchemeExpressive, SchemeVibrant, SchemeFruitSalad, SchemeFidelity, SchemeMonochrome, QuantizerCelebi, Score} from '@material/material-color-utilities';",resolveDir:root},
  bundle:true,minify:true,format:'iife',globalName:'MaterialColors',target:'es2020',outfile:path.join(dir,'colors.js')
 });
 const packages=['@material/web','@material/material-color-utilities','lit','lit-element','lit-html','@lit/reactive-element','tslib'];
 fs.writeFileSync(path.join(dir,'LICENSES.txt'),packages.map(pkg=>pkg+'\n'+read('node_modules/'+pkg+'/'+(pkg==='tslib'?'LICENSE.txt':'LICENSE'))).join('\n\n'));
}
export function buildWeb(target='web'){
 if(!['web','android','desktop'].includes(target))throw Error('Unknown target');
 const dest=target==='web'?path.join(root,'dist/web'):path.join(root,'dist',target,target==='android'?'assets':'web');fs.rmSync(dest,{recursive:true,force:true});fs.mkdirSync(dest,{recursive:true});fs.cpSync(path.join(root,'web'),dest,{recursive:true});fs.cpSync(path.join(root,'platform'),path.join(dest,'platform'),{recursive:true});
 buildMaterialComponents(dest);
 const concertDir=path.join(dest,'vendor/concert');
 for(const [name,entry] of [['pdf','export {PDFDocument} from "pdf-lib"'],['merge','export {diff3Merge} from "node-diff3"']]){
  buildSync({stdin:{contents:entry,resolveDir:root},bundle:true,minify:true,format:'esm',target:'es2020',outfile:path.join(concertDir,name+'.mjs')});
 }
 const licenses=['pdf-lib/LICENSE.md','node-diff3/LICENSE.md','@pdf-lib/standard-fonts/LICENSE.md','@pdf-lib/upng/LICENSE','pako/LICENSE','pdf-lib/node_modules/tslib/LICENSE.txt'];
 fs.writeFileSync(path.join(concertDir,'LICENSES.txt'),licenses.map(file=>file+'\n'+read('node_modules/'+file)).join('\n\n'));
 const captureDir=path.join(dest,'vendor/score-export');
 buildSync({stdin:{contents:"export {toCanvas} from 'html-to-image'",resolveDir:root},bundle:true,minify:true,format:'esm',target:'es2020',outfile:path.join(captureDir,'capture.mjs')});
 fs.copyFileSync(path.join(root,'node_modules/html-to-image/LICENSE'),path.join(captureDir,'LICENSE'));
 if(target!=='web')fs.copyFileSync(path.join(root,'android/localsend/upstream/LICENSE'),path.join(dest,'LocalSend-LICENSE.txt'));
 let html=read('web/index.html').replace(/([?&]v=)[0-9.]+/g,'$1'+project.version);const policy=csp(html,target==='desktop');
 for(const [name,value] of [['app-version',project.version],['app-platform',target==='desktop'?process.platform:target==='android'?'android':'browser'],['app-arch',target==='android'?'unknown':process.arch]])html=html.replace(new RegExp('<meta name="'+name+'" content="[^"]*">'),'<meta name="'+name+'" content="'+value+'">');
 html=html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\n?/,target==='desktop'?'':`<meta http-equiv="Content-Security-Policy" content="${policy}">\n`);fs.writeFileSync(path.join(dest,'index.html'),mark(html,'.html'));
 const manifest={version:project.version,target,assets:{}};for(const p of files(dest))manifest.assets[path.relative(dest,p).replaceAll('\\','/')]=hash(fs.readFileSync(p));fs.writeFileSync(path.join(dest,'build-info.json'),JSON.stringify(manifest,null,2)+'\n');
 if(target==='desktop'){
  const cfg={...JSON.parse(read('desktop/tauri.template.json')),version:project.version,productName:project.displayName,identifier:project.identifier};cfg.app.security.csp=policy;writeIfChanged('desktop/src-tauri/tauri.conf.json',JSON.stringify(cfg,null,2)+'\n');
  const cargo=read('desktop/src-tauri/Cargo.toml').replace(/^version = "[^"]+"/m,`version = "${project.version}"`);writeIfChanged('desktop/src-tauri/Cargo.toml',cargo);
 }
 if(target==='android'){
  const nativeDest=path.join(root,'dist/android/capacitor-assets');fs.rmSync(nativeDest,{recursive:true,force:true});
  fs.mkdirSync(nativeDest,{recursive:true});fs.cpSync(dest,path.join(nativeDest,'public'),{recursive:true});
  fs.copyFileSync(path.join(root,'capacitor.config.json'),path.join(nativeDest,'capacitor.config.json'));
  fs.writeFileSync(path.join(nativeDest,'capacitor.plugins.json'),'[]\n');
 }
 console.log(`Built ${target} ${project.version}: ${path.relative(root,dest)} (${Object.keys(manifest.assets).length} assets)`);return dest;
}
function manifestForAndroid(){return mark(read('android/app/src/main/AndroidManifest.xml').replace(/ android:versionCode="\d+" android:versionName="[^"]+"/,'').replace('<manifest ',`<manifest android:versionCode="${project.androidVersionCode}" android:versionName="${project.version}" `),'.xml')}
export function exportAndroid(){
 buildWeb('android');const dest=path.join(root,'outputs/android-source');fs.mkdirSync(dest,{recursive:true});
 for(const e of fs.readdirSync(dest)){if(e!=='.git')fs.rmSync(path.join(dest,e),{recursive:true,force:true})}
 fs.cpSync(path.join(root,'android'),dest,{recursive:true,filter:p=>!p.split(path.sep).includes('target')&&!p.includes(`${path.sep}.git`)&&!p.includes(`${path.sep}.gradle`)&&!p.includes(`${path.sep}build${path.sep}`)});
 fs.cpSync(path.join(root,'dist/android/capacitor-assets'),path.join(dest,'app/src/main/assets'),{recursive:true});
 fs.cpSync(path.join(root,'node_modules/@capacitor/android/capacitor'),path.join(dest,'capacitor-android'),{recursive:true,filter:p=>!p.includes(`${path.sep}build${path.sep}`)&&!p.endsWith(`${path.sep}build`)&&!p.includes(`${path.sep}.gradle`)});
 fs.copyFileSync(path.join(root,'node_modules/@capacitor/android/LICENSE'),path.join(dest,'capacitor-android/LICENSE'));
 fs.writeFileSync(path.join(dest,'project.json'),JSON.stringify(project,null,2)+'\n');
 fs.writeFileSync(path.join(dest,'app/src/main/AndroidManifest.xml'),manifestForAndroid());
 fs.mkdirSync(path.join(dest,'scripts'),{recursive:true});
 for(const script of ['build-lan.mjs','desktop-privacy.mjs'])fs.copyFileSync(path.join(root,'scripts',script),path.join(dest,'scripts',script));
 let settings=read('android/settings.gradle').replace('../node_modules/@capacitor/android/capacitor','capacitor-android');fs.writeFileSync(path.join(dest,'settings.gradle'),settings);
 let gradle=read('android/app/build.gradle').replace('rootProject.projectDir.parentFile','rootProject.projectDir').replace(/    sourceSets .*\n/,'');
 gradle=gradle.slice(0,gradle.indexOf("tasks.register('syncWebAssets'"));fs.writeFileSync(path.join(dest,'app/build.gradle'),gradle);
 fs.writeFileSync(path.join(dest,'README.md'),`# 笛调之间 Android ${project.version} 独立源码\n\n包含网页 assets、Capacitor Android 源码及许可证，可作为独立 Android Studio 工程打开。需要 Node、JDK 21、Android SDK 36、NDK 27.3.13750724 和 Rust stable（rustup target add aarch64-linux-android x86_64-linux-android）；执行 ./gradlew :app:assembleDebug。调试签名不能覆盖原发布版，源码包不含签名私钥。\n\n日常开发修改完整项目，再重新导出。\n`);
 console.log('Exported standalone Capacitor Android source.');
}

export function buildChecker(){
 const parser=read('web/jianpu.js'),ocr=read('web/score-ocr.js'),info={toolVersion:'1.3.0',appVersion:project.version,format:'乐谱文本格式 v1',parserSha256:hash(parser),promptSha256:hash(ocr),builtAt:systemStamp()};
 let body=read('scripts/checker-cli.cjs');

 const code="#!/usr/bin/env node\n'use strict';\nconst BUNDLE_INFO = "+JSON.stringify(info,null,2)+";\nconst BundledParser=(()=>{const window={};\n"+stripMarker(parser)+"\nreturn window.Jianpu;})();\nconst BundledOCR=(()=>{const window={};\n"+stripMarker(ocr)+"\nreturn window.ScoreOCR;})();\n"+stripMarker(body);
 write('outputs/ai-score-checker/validate-score.cjs',mark(code,'.cjs'));console.log('Bundled checker from canonical web core.');
}
export function check(){
 const html=read('web/index.html');for(const m of html.matchAll(/<script\s*>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);if(ids.length!==new Set(ids).size)throw Error('Duplicate HTML IDs');
 for(const p of files(path.join(root,'web')).filter(p=>!p.includes(`${path.sep}vendor${path.sep}`))){if(/AndroidTools/.test(fs.readFileSync(p,'utf8')))throw Error('Native platform dependency leaked into web core: '+p);if(p.endsWith('.js')){const r=spawnSync(process.execPath,['--check',p],{encoding:'utf8'});if(r.status!==0)throw Error(r.stderr);}}
 for(const p of files(path.join(root,'platform'))){const r=spawnSync(process.execPath,['--check',p],{encoding:'utf8'});if(r.status!==0)throw Error(r.stderr);}
 for(const target of ['web','android','desktop'])buildWeb(target);
 console.log('PASS: canonical web core, adapter separation, unique IDs and JavaScript syntax.');
}
export function run(command,args=[],cwd=root){const r=spawnSync(command,args,{cwd,stdio:'inherit'});if(r.error)throw r.error;if(r.status!==0)throw Error(`${command} failed (${r.status})`)}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const task=process.argv[2]||'web',target=process.argv[process.argv.indexOf('--target')+1]||'web';
 switch(task){case 'web':buildWeb(process.argv.includes('--target')?target:'web');break;case 'check':check();break;case 'export-android':exportAndroid();break;case 'checker':buildChecker();break;case 'android':exportAndroid();run('zsh',['scripts/build-android.sh']);break;case 'source':run('python3',['scripts/export-source.py']);break;default:throw Error('Unknown build command: '+task)}
 }catch(e){console.error(e.message);process.exitCode=1}
}
// Modified by AI on 2026-12-28 15:56:00
