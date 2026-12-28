const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{indexedDB,IDBObjectStore:FDBObjectStore}=require('fake-indexeddb'),zlib=require('node:zlib'),{Transform}=require('node:stream');
class Inflate {constructor(){return Transform.toWeb(zlib.createInflateRaw())}}
class Deflate {constructor(){return Transform.toWeb(zlib.createDeflateRaw())}}
const disk=new Map();
const c=vm.createContext({window:{DecompressionStream:Inflate},document:{readyState:'loading',addEventListener(){}},indexedDB,Blob,TextEncoder,TextDecoder,URL,crypto:require('node:crypto').webcrypto,DecompressionStream:Inflate,CompressionStream:Deflate,btoa,atob,Response,setTimeout,clearTimeout,localStorage:{getItem:k=>disk.get(k)||null,setItem:(k,v)=>disk.set(k,String(v)),removeItem:k=>disk.delete(k)},console});
for(const name of ['security-limits','library','share']){vm.runInContext(fs.readFileSync('web/'+name+'.js','utf8'),c);Object.assign(c,c.window)}
const L=c.ScoreLibrary,S=c.ScoreShare,Limits=c.SecurityLimits;
const record=(id='score-a',title='旧版')=>({id,title,fileId:'file-original',createdAt:'2026-01-01T00:00:00Z',updatedAt:'2026-01-01T00:00:00Z',results:[{page:1,text:'1 2 3 4'}]});
async function seedV2(){await new Promise((ok,no)=>{const req=indexedDB.open('flute-key-lab-scores',2);req.onupgradeneeded=()=>{req.result.createObjectStore('scores',{keyPath:'id'}).put(record());req.result.createObjectStore('files',{keyPath:'id'}).put({id:'file-original',blob:new Blob(['original']),name:'original.pdf',type:'application/pdf'})};req.onsuccess=()=>{req.result.close();ok()};req.onerror=no})}
(async()=>{
 await seedV2();assert.equal((await L.records())[0].title,'旧版');assert.equal(await (await L.getFile('file-original')).blob.text(),'original');
 for(let i=1;i<=5;i++){await L.putRecord({...record(),title:'版本'+i})}
 assert.equal((await L.recovery()).length,3);assert.equal((await L.recovery())[0].record.title,'版本4');
 const put=FDBObjectStore.prototype.put;FDBObjectStore.prototype.put=function(value,...args){const request=put.call(this,value,...args);if(this.name==='scores'&&value.title==='rollback')this.transaction.abort();return request};
 await assert.rejects(L.putRecord({...record(),title:'rollback'}));FDBObjectStore.prototype.put=put;assert.equal((await L.getRecord('score-a')).title,'版本5');assert.equal((await L.recovery())[0].record.title,'版本4');
 await L.removeRecord('score-a');assert.equal((await L.records()).length,0);assert.ok(await L.getFile('file-original'));const restored=await L.restoreRecovery((await L.recovery())[0].id);assert.notEqual(restored.id,'score-a');assert.ok(restored.title.includes('恢复副本'));assert.equal((await L.getRecord('score-a')).deleted,true);
 await L.restoreRecovery((await L.recovery())[0].id);const backup=await L.exportZip(),items=await L.readZip(backup);assert.equal(items.filter(i=>i.name.startsWith('files/')).length,1);
 await L.putFile({id:'file-orphan',blob:new Blob(['orphan'])});await L.clearRecovery();assert.equal((await L.recovery()).length,0);assert.ok(await L.getFile('file-original'));assert.equal(await L.getFile('file-orphan'),undefined);
 for(const r of await L.records())await L.removeRecord(r.id);await L.clearRecovery();assert.equal(await L.getFile('file-original'),undefined);
 const original=new Uint8Array(await backup.arrayBuffer()),find=bytes=>{for(let i=0;i<original.length-3;i++)if(bytes.every((v,j)=>original[i+j]===v))return i;throw Error('signature missing')},central=find([80,75,1,2]);
 const badSize=original.slice();new DataView(badSize.buffer).setUint32(central+24,90*1024*1024,true);await assert.rejects(L.readZip(new Blob([badSize])),/过大/);
 const badCRC=original.slice();badCRC[central+16]^=255;await assert.rejects(L.readZip(new Blob([badCRC])),/校验/);
 const badPath=original.slice();badPath.set(new TextEncoder().encode('../'),central+46);await assert.rejects(L.readZip(new Blob([badPath])),/路径/);
 await assert.rejects(L.readZip(new Blob([original.subarray(0,40)])),/有效/);
 const qr=data=>'DTZJ1:'+S.b45encode(zlib.deflateRawSync(Buffer.from(JSON.stringify(data))));assert.equal((await S.decode(qr({t:'谱',p:[[1,'1 2 3 4']]}))).pages[0].text,'1 2 3 4');await assert.rejects(S.decode(qr({t:'谱',p:[[1,'1'],[1,'2']]})),/页码/);await assert.rejects(S.decode(qr({t:'谱',p:[[1,'1'.repeat(3*1024*1024)]]})),/限制/);
 // Compatible codes carry inline manual overrides; legacy sidecar codes still restore correctly.
 const marked="1=D\n[笛] 3[外二⊓] 5. 6[↓一]/ |\n[胡] 1 2 3[V] 5 |";const sp=S.splitMarks(marked);
 assert.equal(sp.clean,"1=D\n[笛] 3 5. 6/ |\n[胡] 1 2 3 5 |",'part labels stay, markings leave the text');assert.equal(S.joinMarks(sp.clean,sp.marks),marked,'markings return to the same notes');
 const shared=await S.encode({title:'谱',results:[{page:1,text:marked},{page:2,text:'1 2[外] 3'}]}),raw=JSON.parse(zlib.inflateRawSync(Buffer.from(S.b45decode(shared.slice(6)))).toString());
 assert.equal(raw.p[0][1],marked,'existing parsers keep inline fingering corrections');assert.equal(raw.e,undefined);
 assert.equal(JSON.stringify((await S.decode(shared)).pages.map(p=>p.text)),JSON.stringify([marked,'1 2[外] 3']),'new versions restore every marking');
 assert.equal((await S.decode(qr({t:'谱',p:[[1,'1 2 3']],e:[[1,3,'外'],[9,0,'外'],[1,99,'外'],[1,1,'1'],[1,1,'a]b'],'x']}))).pages[0].text,'1 2[外] 3','bad markings are dropped, the score still imports');
 assert.equal(JSON.parse(zlib.inflateRawSync(Buffer.from(S.b45decode((await S.encode({title:'谱',results:[{page:1,text:'1 2 3'}]})).slice(6)))).toString()).e,undefined,'no field without markings');
 await assert.rejects(Limits.readStream(new ReadableStream({start(controller){controller.enqueue(new Uint8Array(11));controller.close()}}),10),/限制/);
 await assert.rejects(Limits.readStream(new ReadableStream({}),10,5),/超时/);
 // SHA-256 content deduplication, storage stats, original-only removal, and WebDAV cache release guard.
 const dup1=await L.storeFile(new Blob(['same-pdf-bytes'],{type:'application/pdf'}),'a.pdf','application/pdf');
 const dup2=await L.storeFile(new Blob(['same-pdf-bytes'],{type:'application/pdf'}),'b.pdf','application/pdf');
 assert.equal(dup1.id,dup2.id,'identical files share one SHA-256 fileId');
 assert.equal(dup1.deduped,false);assert.equal(dup2.deduped,true);assert.ok(dup1.id.startsWith('file-sha-'));
 await L.putRecord({...record('score-dedup-1','曲一'),fileId:dup1.id,fileName:'a.pdf',fileType:'application/pdf',fileSize:14});
 await L.putRecord({...record('score-dedup-2','曲二'),fileId:dup2.id,fileName:'b.pdf',fileType:'application/pdf',fileSize:14});
 const stats=await L.storageStats();
 assert.equal(stats.fileCount,1,'deduped file counted once');
 assert.equal(stats.filesBytes,14);
 assert.equal(stats.items.length,2);
 assert.equal(stats.items[0].sharedCount,2);
 await assert.rejects(L.releaseCachedFile(dup1.id),/WebDAV/);
 await L.removeRecordFile('score-dedup-1');
 assert.equal((await L.getRecord('score-dedup-1')).fileId,null);
 assert.equal((await L.getRecord('score-dedup-1')).results[0].text,'1 2 3 4','jianpu text preserved');
 assert.ok(await L.getFile(dup1.id),'shared file kept while second score still references it');
 L.saveDavConfig({url:'https://dav.example',user:'tester',pass:'app-pass',folder:'笛调之间',lastSync:''});
 disk.set('flute.webdav.files.v1',JSON.stringify({[dup1.id]:dup1.id+'.pdf'}));
 assert.equal(L.hasRemoteFile(dup1.id),dup1.id+'.pdf');
 assert.equal(await L.releaseCachedFile(dup1.id),14);
 assert.equal(await L.getFile(dup1.id),undefined,'local cache released after remote confirmation');
 assert.equal((await L.getRecord('score-dedup-2')).fileId,dup1.id,'record keeps remote fileId reference');
 // Native vault backend: silent one-time migration of legacy IDB files + OS-file CRUD without writing blobs to IDB.
 await L.putFile({id:'file-legacy-1',blob:new Blob(['legacy-pdf'],{type:'application/pdf'}),name:'old.pdf',type:'application/pdf',size:10});
 const vaultStore=new Map();
 c.window.Platform={kind:'desktop',storageMode:'native',vault:{
  async list(prefix){const out=[];for(const [k,v] of vaultStore)if(k.startsWith(prefix+'/'))out.push({path:k,size:typeof v==='string'?v.length:v.size,mtime:Date.now()});return out},
  async readText(p){const v=vaultStore.get(p);return typeof v==='string'?v:null},
  async writeText(p,t){vaultStore.set(p,String(t));return true},
  async readBlob(p,type){const v=vaultStore.get(p);return v instanceof Blob?new Blob([v],{type}):null},
  async writeBlob(p,b){vaultStore.set(p,b);return true},
  async remove(p){return vaultStore.delete(p)}
 }};
 const migrated=await L.getFile('file-legacy-1');
 assert.equal(await migrated.blob.text(),'legacy-pdf','legacy IDB file migrated transparently to native vault');
 assert.equal(vaultStore.get('meta/scores-files-v1.json'),'1','migration marker written');
 assert.ok(vaultStore.has('files/file-legacy-1.bin')&&vaultStore.has('files/file-legacy-1.meta.json'));
 const nativeStored=await L.storeFile(new Blob(['native-img'],{type:'image/png'}),'n.png','image/png');
 assert.ok(vaultStore.has('files/'+nativeStored.id+'.bin'));
 await L.deleteFile(nativeStored.id);
 assert.equal(vaultStore.has('files/'+nativeStored.id+'.bin'),false,'native delete removes OS file immediately');
 console.log('PASS: IndexedDB v2 migration, 3-version retention, atomic rollback, delete/restore copies, shared-file backup, safe cleanup, SHA-256 dedup, storage stats, original-only removal, WebDAV cache release guard, native vault migration/CRUD, ZIP corruption/path/size rejection, QR decompression/page checks and stream timeout.');
})().catch(e=>{console.error(e);process.exitCode=1});
// Modified by AI on 2026-12-28 17:00:00
