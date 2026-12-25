const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
class El{
 constructor(tag,cls='',rect={left:0,top:0,width:700,height:80}){this.tag=tag;this.className=cls;this.rect=rect;this.children=[];this.style={};this.attrs={};this.scrollLeft=0;this.scrollTop=0;this.clientWidth=rect.width;this.clientHeight=rect.height;this.classList={contains:c=>this.className.split(' ').includes(c)}}
 append(...xs){for(const x of xs){x.parentNode=this;this.children.push(x)}}
 remove(){this.parentNode.children=this.parentNode.children.filter(e=>e!==this)}
 setAttribute(k,v){this.attrs[k]=v;if(k==='class')this.className=v}getBoundingClientRect(){return {...this.rect,right:this.rect.left+this.rect.width,bottom:this.rect.top+this.rect.height}}
 matches(s){const [tag,...cs]=s.split('.');return (!tag||tag===this.tag)&&cs.every(c=>this.classList.contains(c))}
 closest(s){for(let e=this;e;e=e.parentNode)if(e.matches(s))return e;return null}
 querySelectorAll(s){const direct=s.startsWith(':scope>');s=s.replace(':scope>','');const out=[];const visit=e=>{for(const k of e.children){if(k.matches(s))out.push(k);if(!direct)visit(k)}};visit(this);return out}
 querySelector(s){return this.querySelectorAll(s)[0]||null}
}
const c=vm.createContext({window:{},document:{createElementNS:(_,tag)=>new El(tag)},getComputedStyle:()=>({fontSize:'20px'})});
vm.runInContext(fs.readFileSync('web/jianpu.js','utf8'),c);const J=c.window.Jianpu;
const host=new El('div','jp-score',{left:0,top:100,width:700,height:3000});
const rows=[300,1300].map(top=>new El('div','jp-line',{left:40,top,width:700,height:80}));host.append(...rows);
function note(row,x){const cell=new El('span','jp-n',{left:40+x,top:row.rect.top+15,width:20,height:50});const main=new El('span','jp-main',{left:40+x,top:row.rect.top+40,width:20,height:22});main.append(new El('span','jp-digit',main.rect));cell.append(main);row.append(cell);return cell}
const a=note(rows[0],20),b=note(rows[0],120),d=note(rows[1],30),e=note(rows[1],140);
// A barline cell on a row stretched by a tall chord still keeps its .jp-bar at the baseline and must not lift slurs.
const barCell=new El('span','jp-n jp-bar-cell',{left:40+70,top:rows[0].rect.top+2,width:8,height:63});
barCell.append(new El('span','jp-bar',{left:40+70,top:rows[0].rect.top+40,width:2,height:22}));
rows[0].append(barCell);
host._arcs=[[a,b],[d,e]];host._tuplets=[[a,b,3],[d,e,5]];
J.redraw(host);
assert.equal(host.querySelectorAll(':scope>svg.jp-slurs').length,0,'no score-wide layer that can drift across print pages');
assert.ok(rows.every(r=>r.querySelectorAll(':scope>svg.jp-slurs').length===1));
assert.equal(host.querySelectorAll('svg.jp-slurs').length,2);assert.equal(host.querySelectorAll('path').length,2);assert.equal(host.querySelectorAll('text').length,2);
const curves=host.querySelectorAll('path').map(p=>p.attrs.d);
assert.equal(curves[0],'M30 37.6 Q80 19.6 130 37.6');assert.equal(curves[1],'M40 37.6 Q95 19.6 150 37.6','second-page curve has row-local coordinates');
// Print moves entire rows onto other pages; curve coordinates must not change.
for(const row of rows){const move=x=>{x.rect={...x.rect,top:x.rect.top+900};for(const k of x.children)move(k)};move(row)}
J.redraw(host);assert.deepEqual(host.querySelectorAll('path').map(p=>p.attrs.d),curves);
assert.equal(host.querySelectorAll('svg.jp-slurs').length,2,'redraw replaces old curves without duplicates');
// Cross-row continuation ends at the edge of one row and starts in the next.
host._arcs=[[a,e]];host._tuplets=[];J.redraw(host);
assert.equal(rows[0].querySelectorAll('path').length,1);assert.equal(rows[1].querySelectorAll('path').length,1);
assert.match(rows[0].querySelector('path').attrs.d,/696 37.6$/);assert.match(rows[1].querySelector('path').attrs.d,/^M4 37.6/);
host._arcs=[];J.redraw(host);assert.equal(host.querySelectorAll('svg.jp-slurs').length,0);
assert.match(fs.readFileSync('web/app-shell.css','utf8'),/\.jp-score \.jp-line\{position:relative;/,'rows anchor their overlays in screen and print layout');
// Verify chord outer octave dots reuse .jp-up/.jp-down, inner dots stay inside .jp-cdots, and dotted chords dot every voice.
const mk=(tag)=>{const n=new El(tag);Object.defineProperty(n,'childNodes',{get:()=>n.children});n.style={setProperty(k,v){this[k]=v}};n.classList={contains:c=>n.className.split(' ').includes(c),add:(...cs)=>{for(const c of cs)if(!n.classList.contains(c))n.className=(n.className+' '+c).trim()},remove:(...cs)=>{n.className=n.className.split(' ').filter(x=>x&&!cs.includes(x)).join(' ')},toggle:(c,on)=>{const has=n.classList.contains(c);const want=on===undefined?!has:!!on;if(want&&!has)n.classList.add(c);else if(!want&&has)n.classList.remove(c)}};n.prepend=(...xs)=>{for(let i=xs.length-1;i>=0;i--){xs[i].parentNode=n;n.children.unshift(xs[i])}};n.replaceChildren=(...xs)=>{n.children=[];n.append(...xs)};return n};
const c2=vm.createContext({window:{},document:{createElement:mk,createElementNS:(_,tag)=>mk(tag)},getComputedStyle:()=>({fontSize:'20px'})});
vm.runInContext(fs.readFileSync('web/jianpu.js','utf8'),c2);const J2=c2.window.Jianpu;
const scoreHost=mk('div');
J2.render(scoreHost,J2.parse("<1' 3, 6,,> <6 3>.").lines,{fit:false,manualOverlay:true});
const chordCells=scoreHost.querySelectorAll('.jp-n');
assert.equal(chordCells[0].querySelector('.jp-up').children.length,1,'top chord note high dot uses cell .jp-up');
assert.equal(chordCells[0].querySelector('.jp-down').children.length,2,'bottom chord note low dots use cell .jp-down');
assert.equal(chordCells[0].querySelectorAll('.jp-cdots').length,1,'middle chord note keeps its inner dot in .jp-cdots');
assert.equal(chordCells[1].querySelectorAll('.jp-aug').length,2,'dotted chord puts augmentation dot on every stacked note');
console.log('PASS: printed curves and tuplets stay in each row across page movement; cross-row continuation, redraw, chord lanes and cleanup');
// Modified by AI on 2026-12-25 09:46:00
