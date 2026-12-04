// Build both Android libraries from the pinned source with the official NDK.
import fs from 'node:fs';
import path from 'node:path';
import {privacyEnvironment} from './desktop-privacy.mjs';
import {execFileSync} from 'node:child_process';
const core = process.cwd();
const [ndk, output, api] = process.argv.slice(2);
const host = {darwin:'darwin-x86_64', linux:'linux-x86_64', win32:'windows-x86_64'}[process.platform];
const bin = path.join(ndk, 'toolchains', 'llvm', 'prebuilt', host, 'bin');
for (const [abi, target] of [['arm64-v8a','aarch64-linux-android'], ['x86_64','x86_64-linux-android']]) {
  const key = target.replaceAll('-', '_');
  const clang = path.join(bin, target + api + '-clang' + (process.platform === 'win32' ? '.cmd' : ''));
  const env = privacyEnvironment({...process.env, ['CC_' + key]:clang, ['AR_' + key]:path.join(bin,'llvm-ar'),
    ['CARGO_TARGET_' + key.toUpperCase() + '_LINKER']:clang}, core);
  env.CARGO_ENCODED_RUSTFLAGS += '\x1f-C\x1flink-arg=-Wl,-z,max-page-size=16384';
  execFileSync('cargo', ['build','--lib','--locked','--release','--target',target,'--target-dir',path.join(core,'target')], {cwd:core, env, stdio:'inherit'});
  fs.mkdirSync(path.join(output,abi), {recursive:true});
  fs.copyFileSync(path.join(core,'target',target,'release','libjianpu_lan.so'), path.join(output,abi,'libjianpu_lan.so'));
}
// Modified by AI on 2026-12-04 23:36:43
