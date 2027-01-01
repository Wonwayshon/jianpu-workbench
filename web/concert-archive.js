import {filesOf,fileBlob,uid} from './concert-data.js';
import {checkPlan,digest,validHash} from './concert-format.js';

const MB=1024*1024,format='flute-concert',manifest='concert.json';
const types={'application/pdf':'pdf','image/png':'png','image/jpeg':'jpg','image/webp':'webp'};
const path=(index,type)=>'files/'+String(index+1).padStart(4,'0')+'.'+types[type];
function checkSize(total){
 if(total>300*MB)throw Error('演出计划超过 300 MB，请拆分后分享。');
}
function detach(plan){
 // Keep item IDs for view overrides and source selection. Never link to the sender's library.
 delete plan.revision;
 for(const item of plan.items){delete item.base;delete item.sourceId}
}
function validate(plan){
 const files=filesOf(plan);
 if(files.length>=2000||files.some(f=>!validHash(f.hash)||!Object.hasOwn(types,f.type)||f.pdf!==(f.type==='application/pdf'))){
  throw Error('附件信息无效。');
 }
 checkPlan(plan,plan.id,{version:plan.version,files:files.map(f=>f.hash)});
 return files;
}
function mediaType(data){
 const head=String.fromCharCode(...new Uint8Array(data,0,Math.min(data.byteLength,1024)));
 if(head.includes('%PDF-'))return 'application/pdf';
 if(head.startsWith('\x89PNG\r\n\x1a\n'))return 'image/png';
 if(head.startsWith('\xff\xd8\xff'))return 'image/jpeg';
 if(head.startsWith('RIFF')&&head.slice(8,12)==='WEBP')return 'image/webp';
 throw Error('附件格式无效，请检查 PDF 或图片。');
}
export async function packConcert(source,progress=()=>{}){
 const plan=structuredClone(source),entries=[],files=filesOf(plan);
 detach(plan);
 plan.version??=plan.id;
 let total=0;
 for(const [i,file] of files.entries()){
  progress('整理附件 '+(i+1)+' / '+files.length);
  const blob=await fileBlob(file);
  if(blob.size>80*MB)throw Error('单个附件不能超过 80 MB。');
  checkSize(total+=blob.size);
  const bytes=await blob.arrayBuffer();
  file.type=mediaType(bytes);
  file.hash=await digest(bytes);
  delete file.key;delete file.blob;
  entries.push({name:path(i,file.type),blob});
 }
 validate(plan);
 const index=new Blob([JSON.stringify({format,version:1,plan})]);
 if(index.size>25*MB)throw Error('计划文字超过 25 MB，请拆分后分享。');
 checkSize(total+index.size);
 entries.unshift({name:manifest,blob:index});
 progress('正在打包…');
 let compress=false;
 try{new CompressionStream('deflate-raw');compress=true}catch{}
 const zip=await ScoreLibrary.makeZip(entries,{compress});
 checkSize(zip.size);
 return zip;
}

export async function unpackConcert(zip,progress=()=>{}){
 const entries=new Map((await ScoreLibrary.readZip(zip)).map(e=>[e.name,e.blob]));
 const index=entries.get(manifest);
 if(!index||index.size>25*MB)throw Error('请选择由笛调之间导出的演出计划 ZIP。');
 let plan,files;
 try{
  const data=JSON.parse(await index.text());
  if(data.format!==format||data.version!==1)throw Error();
  plan=data.plan;files=validate(plan);
 }catch{throw Error('演出计划格式无效或版本不受支持。')}
 if(entries.size!==files.length+1)throw Error('演出附件数量与清单不一致。');
 for(const [i,file] of files.entries()){
  progress('校验附件 '+(i+1)+' / '+files.length);
  const blob=entries.get(path(i,file.type));
  if(!blob)throw Error('演出附件缺失。');
  const bytes=await blob.arrayBuffer();
  if(await digest(bytes)!==file.hash||mediaType(bytes)!==file.type)throw Error('演出附件校验失败。');
  file.blob=blob.slice(0,blob.size,file.type);
  delete file.hash;
 }
 detach(plan);
 plan.id=uid();delete plan.version;
 return plan;
}
// Modified by AI on 2026-12-31 22:20:36
