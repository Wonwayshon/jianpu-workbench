const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Exercise the worker's protocol with deterministic extraction/fountain outcomes.
const heap = new Uint8Array(4096);
let extracted, report, reply;
const modes = [];
const context = vm.createContext({self:{}, TextDecoder, postMessage:data=>{reply=data}});
vm.runInContext(fs.readFileSync('web/vendor/cimbar/transfer-worker.js','utf8'),context);
Object.assign(context.Module,{
  HEAPU8:heap,
  _free(){}, _malloc(){return 2048},
  _cimbard_configure_decode(mode){modes.push(mode)},
  _cimbard_scan_extract_decode(){return extracted},
  _cimbard_fountain_decode(){return 0},
  _cimbard_get_report(ptr){
    const bytes = Buffer.from(report);
    heap.set(bytes,ptr);
    return bytes.length;
  }
});
function frame(length, feedback='[]') {
  extracted=length;
  report=feedback;
  context.decode({width:1,height:1,pixels:new Uint8Array(4)});
  return reply;
}
assert.equal(frame(-3).located,false);
assert.equal(frame(0).located,true);
assert.equal(frame(8).progress,undefined);
assert.equal(frame(8,'[0.37]').progress,37);
assert.deepEqual(modes,[68,67,66,68]);
assert.equal(frame(-3).progress,undefined);
assert.equal(frame(8,'[0.375]').progress,37.5);
assert.deepEqual(modes,[68,67,66,68]);
console.log('PASS: distinguish missing corners, unreadable cells, confirmed data and incomplete recovery; probe modes until valid data.');
// Modified by AI on 2026-12-05 07:35:30
