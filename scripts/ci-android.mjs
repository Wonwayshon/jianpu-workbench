// Portable release build using the hosted runner's Android SDK; no private build helpers.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {androidAbis,androidApk,androidVariants} from './ci-release.mjs';
import {root,project,buildWeb} from './build.mjs';
const sdk=process.env.ANDROID_HOME||process.env.ANDROID_SDK_ROOT;
const tools=path.join(sdk||'', 'build-tools/36.0.0'),androidJar=path.join(sdk||'','platforms/android-36/android.jar');
for(const name of ['ANDROID_KEYSTORE_BASE64','ANDROID_STORE_PASSWORD','ANDROID_CERT_SHA256'])if(!process.env[name])throw Error(`Missing release secret: ${name}`);
if(!sdk||!fs.existsSync(androidJar))throw Error('Install Android platform 36 and build-tools 36.0.0');
if(!fs.existsSync(path.join(root,'node_modules/@capacitor/android/capacitor/build.gradle')))throw Error('Run npm ci before building the Capacitor Android shell');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jianpu-sign-'));
const command=(cmd,args,cwd=root)=>{const r=spawnSync(cmd,args,{cwd,encoding:'utf8',maxBuffer:16*1024*1024});if(r.status!==0)throw Error(`${path.basename(cmd)} failed: ${r.stderr}`);return r.stdout};
try{
 buildWeb('android');fs.mkdirSync(path.join(root,'outputs'),{recursive:true});
 command(process.platform==='win32'?'cmd':'sh',process.platform==='win32'?['/c','gradlew.bat',':app:assembleRelease','-x','syncWebAssets','--no-daemon','--console=plain']:['./gradlew',':app:assembleRelease','-x','syncWebAssets','--no-daemon','--console=plain'],path.join(root,'android'));
 const keystore=path.join(dir,'release.p12');fs.writeFileSync(keystore,Buffer.from(process.env.ANDROID_KEYSTORE_BASE64,'base64'),{mode:0o600});
 for(const abi of androidVariants){
  const unsigned=path.join(root,'android/app/build/outputs/apk/release',`app-${abi}-release-unsigned.apk`);
  if(!fs.existsSync(unsigned))throw Error(`Gradle did not produce the unsigned ${abi} APK`);
  command(path.join(tools,'zipalign'),['-f','-p','4',unsigned,path.join(dir,'aligned.apk')]);
  const out=path.join(root,'outputs',androidApk(project.version,abi));
  command(path.join(tools,'apksigner'),['sign','--ks',keystore,'--ks-type','PKCS12','--ks-pass','env:ANDROID_STORE_PASSWORD','--key-pass','env:ANDROID_STORE_PASSWORD','--out',out,path.join(dir,'aligned.apk')]);
  const verify=command(path.join(tools,'apksigner'),['verify','--verbose','--print-certs',out]);
  const cert=verify.match(/certificate SHA-256 digest: ([a-f0-9]+)/i)?.[1];
  if(!cert||cert.toLowerCase()!==process.env.ANDROID_CERT_SHA256.replace(/:/g,'').trim().toLowerCase())throw Error('APK certificate differs from the original release; refuse to publish');
  const badging=command(path.join(tools,'aapt2'),['dump','badging',out]);
  for(const value of [`name='${project.identifier}'`,`versionCode='${project.androidVersionCode}'`,`versionName='${project.version}'`])if(!badging.includes(value))throw Error('APK metadata mismatch');
  const native=badging.split('\n').find(line=>line.startsWith('native-code:'))||'';
  const abis=[...native.matchAll(/'([^']+)'/g)].map(m=>m[1]).sort();
  const expected=abi==='universal'?androidAbis:[abi];
  if(abis.join(',')!==expected.join(','))throw Error(`Wrong ABI in ${out}: ${abis}`);
  const entries=new Set(command('jar',['tf',out]).split(/\r?\n/));
  for(const arch of expected){
   if(!entries.has(`lib/${arch}/libjianpu_lan.so`))throw Error(`Missing LocalSend library for ${arch}`);
  }
  console.log(`Verified signed Android ${abi} ${project.version} (${fs.statSync(out).size} bytes), original certificate, SHA256 ${crypto.createHash('sha256').update(fs.readFileSync(out)).digest('hex')}`);
 }
}finally{fs.rmSync(dir,{recursive:true,force:true})}
// Modified by AI on 2026-12-21 16:47:58
