'use strict';
// Only bundled DSPs and samples are rendered. PCM is transferred to the Web Audio host.
self.window=self;
const version=new URL(self.location.href).search;
importScripts('vendor/faust/models.js'+version,'faust-engine.js'+version,'vendor/samples/bank.js'+version,'sample-engine.js'+version);
self.onmessage=({data:r})=>{
 try{const engine=SampleEngine.has(r.timbre)?SampleEngine:FaustEngine;const data=engine.render(r.timbre,r.midi,r.dur,r.sr,r.fromMidi,{grace:r.grace});self.postMessage({id:r.id,data},[data.buffer])}
 catch(e){self.postMessage({id:r.id,error:e.message||'音色生成失败'})}
};
// Modified by AI on 2026-12-04 16:14:29
