'use strict';
// Experimental erhu fingering, position shifts and bowing for numbered notation.
// Fingering is a Viterbi search over (string, hand position, finger) per note. The hand position `a` is the
// semitone distance from the open string to the index finger; finger k (1–4) reaches (k-1)…2(k-1) semitones above
// the index finger (adjacent fingers a half or whole step apart; the 4th may stretch one step further). Costs favour:
// first position, few shifts (cheaper on open strings or rests, dearer inside slurs and on short notes), index finger on a scale note, fingers matching
// scale steps, no sliding one finger between different pitches, few string crossings. Trills require the upper
// diatonic neighbour on the same string and in the same hand frame, played with a higher finger.
(() => {
const FINGERS=['〇','一','二','三','四'];
const MAJOR=[0,2,4,5,7,9,11];
const inScale=(pc,key)=>MAJOR.includes(((pc-key)%12+12)%12);
function scaleSteps(from,to,key){let n=0;for(let p=from+1;p<=to;p++)if(inScale(p,key))n++;return n}

function candidates(m,tuning,key){
 const out=[];
 const firstOK=tuning.some(open=>{const d=m-open;return d>=0&&d<=8});
 tuning.forEach((open,s)=>{
  const d=m-open;if(d<0||d>28)return;
  if(d===0){for(let a=1;a<=16;a++)out.push({s,a,f:0});return}
  for(let a=1;a<=Math.min(d,16);a++){const o=d-a;for(let f=1;f<=4;f++){
   if(o>=f-1&&o<=2*(f-1))out.push({s,a,f,o});
   // 4th finger stretched one step beyond its place (instead of shifting for a single high note).
   else if(f===4&&o===7)out.push({s,a,f,o,ext:true});
  }}
 });
 // Each string's first-position anchor: the first scale note above the open string (index finger there).
 const nat=tuning.map(open=>{for(let a=1;a<=3;a++)if(inScale(open+a,key))return a;return 2});
 for(const c of out){
  c.nat=nat[c.s];
  // Positions: first position (index finger one or two semitones above the open string) is home. A note that
  // first position can reach costs clearly more when played higher, so the hand stays put with fingers on their
  // scale degrees (1=G on D–A strings: outer 3 = 1st, 4 = 2nd, 5 = 3rd, 6 = 4th finger) and only moves up for notes
  // outside it.
  const rel=c.a-c.nat;c.high=rel>0&&firstOK;
  let cost=rel<=0?0:(firstOK?0.6:0)+0.1*rel;
  if(c.f===4)cost+=0.8;
  if(c.ext)cost+=6;
  if(c.f===0)cost+=c.a>6?0.4:0;
  else{
   const open=tuning[c.s];
   if(!inScale(open+c.a,key))cost+=1.2;
   const steps=scaleSteps(open+c.a,open+c.a+c.o,key);
   const altered=!inScale(m,key),adjacentSteps=altered?[scaleSteps(open+c.a,m-1,key),scaleSteps(open+c.a,m+1,key)]:[];
   if(c.f>1&&steps!==c.f-1&&!adjacentSteps.includes(c.f-1)&&!(c.ext&&steps===c.f))cost+=1.6;
  }
  c.cost=cost;
 }
 return out;
}
// The upper scale degree (not simply the next chromatic pitch). A flattened 7 still trills to 1,
// not to natural 7. The score currently has no syntax for an altered trill auxiliary.
function trillUpper(t,key){
 const degree=Number(t.degree);
 if(!(degree>=1&&degree<=7))return null;
 const pc=((key+MAJOR[degree-1])%12+12)%12;
 const alteration=((t.midi-pc+6)%12+12)%12-6;
 const step=degree===7?12-MAJOR[6]:MAJOR[degree]-MAJOR[degree-1];
 const upper=t.midi-alteration+step;
 return upper>t.midi?upper:null;
}
function trillCandidates(t,tuning,key){
 const upper=trillUpper(t,key);if(upper==null)return [];
 const auxiliaries=candidates(upper,tuning,key).filter(c=>!c.ext);
 return candidates(t.midi,tuning,key).filter(c=>c.f<4&&!c.ext).flatMap(c=>{
  const choices=auxiliaries.filter(u=>u.s===c.s&&u.a===c.a&&u.f>c.f);
  choices.sort((a,b)=>(a.cost+(a.f-c.f-1)*0.4)-(b.cost+(b.f-c.f-1)*0.4));
  if(!choices.length)return [];
  const u=choices[0];
  // Both pitches must fit; prefer neighbouring fingers and a relaxed auxiliary, not a stretch.
  // When paths are otherwise close, favour an index/middle-led trill over repeated ring/little motion.
  return [{...c,cost:c.cost+(c.f===3?1.5:0)+0.25*u.cost+0.4*(u.f-c.f-1),trill:{midi:upper,finger:u.f,string:u.s,anchor:u.a}}];
 });
}
const sameHand=(p,c)=>p.s===c.s?p.a===c.a:p.a-p.nat===c.a-c.nat;
function transition(p,c,info){
 let cost=0;const da=Math.abs(p.a-c.a);
 // Crossing strings in the same position keeps the hand frame even when the index notes differ by a semitone (index on
 // E of the inner string and on B♭ of the outer string in 1=F): positions are compared per string. Anything else
 // that moves the index finger is a shift.
 if(p.s!==c.s&&p.a-p.nat===c.a-c.nat){}
 else if(da>0){
  let shift=(da===1?1.8:2.5)+0.25*da;
  if(c.f===0||p.f===0)shift=0.9+0.1*da;
  // Guide-finger shift (同指换把: the same finger slides to the new note) is the natural one, best with the index,
  // then the middle finger; changing finger during the shift is harder. Long guide-finger jumps
  // get less discount, so a large index slide cannot outweigh a closer landing that fits the phrase.
  else if(c.f===p.f&&c.s===p.s&&c.f<4&&da>=2)shift=Math.max(1.2,shift*(da>3?0.9:[0,0.4,0.4,0.8][c.f]));
  else shift+=0.6;
  // A half-step slide of the same finger (moving the hand by a semitone) is a glissando, not a clean shift.
  if(c.f===p.f&&c.s===p.s&&da===1)shift+=1;
  // The finger that lands after a shift: index is usual, middle next, ring less, little finger only if unavoidable.
  shift+=[0,0,0.25,0.7,1.8][c.f];
  if(info.afterRest)shift*=0.4;
  if(info.inSlur)shift+=0.6;
  // A clean index/middle guide-finger shift is still possible within a quick run.
  if(info.short)shift+=(c.s===p.s&&c.f===p.f&&c.f<=2&&da>=2)?0.35:0.8;
  cost+=shift;
 }
 if(p.s!==c.s)cost+=info.ornamentLink?4:info.short?0.5:0.3;
 if(info.ornamentLink&&!sameHand(p,c))cost+=3;
 // Sliding one finger between different pitches without moving the hand.
 if(p.s===c.s&&p.f===c.f&&p.f>0&&da===0&&p.o!==c.o)cost+=3.2;
 // Rearticulating the same pitch should normally reuse the established finger and string.
 // Keep the hand frame through an open-string neighbour that returns immediately to that pitch.
 // These are preferences, not locks: a required trill or an otherwise unreachable phrase can override them.
 const sameFrame=sameHand(p,c);
 const timbralPair=info.unisonRole==='stopped'&&p.s===1&&p.f===0&&c.s===0&&c.f===4&&sameFrame;
 const preparedRepeat=info.repeatEntry&&c.f===1&&info.repeatEntry.some(v=>sameHand(v,c));
 if(info.repeatPitch&&!timbralPair&&!preparedRepeat&&(p.f!==c.f||p.s!==c.s||!sameFrame))cost+=4;
 if(info.keepFrame&&!sameFrame)cost+=4;
 return cost;
}

// lines: parsed score lines whose note tokens carry `midi`. keyOf(token) -> key pitch class.
// Returns Map(token -> {finger, string, shift, anchorMidi, bow}) and a summary.
function annotate(lines,{tuning=[62,69],keyOf=()=>0,respectManual=true}={}){
 const seq=[];let slur=0,sustainId=0,activeSustain=0,pauseBeats=0,restActive=false,attackGroup=0,bar=0,beam=0,glued=false;const tuplets=[];
 for(const l of lines){if(l.kind!=='music')continue;
  for(const t of l.tokens){
   // Bars and beam groups (notes joined by one 减时线 run) for idioms that only apply inside one beamed pair.
   if(t.t==='bar'){bar++;glued=false}else if(t.t==='space'||!(t.t==='note'||t.t==='open'||t.t==='close'))glued=false;
   if(t.t==='open'){if(!slur)activeSustain=++sustainId;slur++}else if(t.t==='close'){slur=Math.max(0,slur-1);if(!slur)activeSustain=0}
   else if(t.t==='tupOpen'){let q=1;while(q*2<t.n)q*=2;tuplets.push(q/t.n)}
   else if(t.t==='tupClose')tuplets.pop();
   else if(t.t==='chord'||t.t==='percussion')attackGroup++;
   else if(t.t==='rest'){attackGroup++;pauseBeats+=Math.pow(0.5,t.under||0)*(t.dot===1?1.5:t.dot===2?1.75:1)*tuplets.reduce((a,b)=>a*b,1);restActive=true}
   else if(t.t==='dash'){attackGroup++;if(restActive)pauseBeats+=1;}
   else if(t.t==='note'&&t.midi!=null){
    // Eighth rests separate attacks, not phrases: keep the hand frame through 3/0/ 5/0/ ... .
    if(!t.grace){if((t.under||0)>0){if(!glued)beam++;glued=true}else{beam++;glued=false}}
    seq.push({t,attackGroup,bar,beam,sustainId:activeSustain,inSlur:slur>0,afterRest:pauseBeats>=1-1e-9,short:(t.under||0)>=2});pauseBeats=0;restActive=false;
   }
  }
 }
 // Local repetition includes short rests and bar lines, but a phrase-length rest resets it.
 // Use absolute pitch so notes in different octaves (or with different accidentals) are not conflated.
 for(let i=1;i<seq.length;i++){
  const prev=seq[i-1],now=seq[i];
  now.ornamentLink=prev.attackGroup===now.attackGroup&&prev.t.grace;
  if(!now.afterRest&&prev.t.midi===now.t.midi){now.repeatPitch=true;now.heldRepeat=!!now.sustainId&&now.sustainId===prev.sustainId}
  const next=seq[i+1];
  // A short lower neighbour returning to the same stopped pitch also keeps the frame:
  // e.g. 2′–1′–2′ should not shift down on 1′ only to use finger 4 on the returning 2′.
  const stepDown=prev.t.midi-now.t.midi;
  const returningNeighbour=tuning.includes(now.t.midi)||(now.t.under>0&&stepDown>0&&stepDown<=2);
  if(next&&!now.afterRest&&!next.afterRest&&returningNeighbour&&prev.t.midi===next.t.midi){now.keepFrame=true;next.keepFrame=true}
 }
 // Brief peaks can use one extension in a settled frame, including a lower return note.
 // Keep the approach and return stable; sustained peaks and trill auxiliaries retain their higher cost.
 const isolatedPeaks=new Set(),hasTrill=t=>(t.orns||[]).includes('tr');
 for(let i=1;i<seq.length-1;i++){
  const p=seq[i-1],x=seq[i],n=seq[i+1];
  if(p.attackGroup===x.attackGroup&&x.attackGroup===n.attackGroup&&!x.t.grace&&!n.t.grace&&x.t.under>0&&!hasTrill(x.t)&&x.t.midi>p.t.midi&&x.t.midi>n.t.midi){
   const equalReturn=p.t.midi===n.t.midi;
   const key=keyOf(x.t),pc=candidates(p.t.midi,tuning,key),nc=candidates(n.t.midi,tuning,key);
   const briefUpperReach=p.t.under>0&&n.t.under>0&&keyOf(p.t)===key&&keyOf(n.t)===key&&candidates(x.t.midi,tuning,key).some(c=>c.ext&&pc.some(v=>v.s===c.s&&v.a===c.a&&v.f===3)&&nc.some(v=>v.s===c.s&&v.a===c.a&&v.f===2));
   const tonicPeak=keyOf(p.t)===key&&keyOf(n.t)===key&&candidates(x.t.midi,tuning,key).some(c=>c.ext&&inScale(tuning[c.s]+c.a,key)&&((tuning[c.s]+c.a-key)%12+12)%12===0&&pc.some(v=>v.s===c.s&&v.a===c.a&&v.f>0&&v.f<4)&&nc.some(v=>v.s===c.s&&v.a===c.a&&v.f>0&&v.f<4));
   if(equalReturn||briefUpperReach||tonicPeak)isolatedPeaks.add(x.t);
   if(!equalReturn&&briefUpperReach){p.keepFrame=true;n.keepFrame=true}
  }
 }
 // Exactly two rearticulated outer-open sol notes in 1–5 tuning can contrast open/stopped timbres — only when the
 // two notes form their own beamed pair inside one bar (e.g. 5/5/). Across a bar line or inside a faster group such
 // as 3/3/5/5/ both notes keep the same fingering. Rests, slurs, ornaments, other octaves and longer chains do not either.
 const beamSize=new Map();for(const z of seq)if(!z.t.grace)beamSize.set(z.beam,(beamSize.get(z.beam)||0)+1);
 for(let i=0;i<seq.length-1;i++){
  const x=seq[i],n=seq[i+1],p=seq[i-1],after=seq[i+2],key=keyOf(x.t);
  const plain=z=>z&&!z.inSlur&&!z.t.grace&&!(z.t.orns||[]).length;
  if(plain(x)&&plain(n)&&x.attackGroup===n.attackGroup&&x.bar===n.bar&&x.beam===n.beam&&(x.t.under||0)>0&&beamSize.get(x.beam)===2&&keyOf(n.t)===key&&x.t.degree===5&&n.t.degree===5&&x.t.midi===tuning[1]&&n.t.midi===x.t.midi&&tuning[1]-tuning[0]===7&&((tuning[0]-key)%12+12)%12===0&&
   !(p&&p.attackGroup===x.attackGroup&&p.t.midi===x.t.midi)&&!(after&&after.attackGroup===n.attackGroup&&after.t.midi===n.t.midi)){
   x.unisonRole='open';n.unisonRole='stopped';
  }
 }
 // Prepare an ascending phrase on the index when the following run outgrows the first frame.
 // A chromatic neighbour is played with the available finger, rather than forcing another index slide.
 for(let i=1;i<seq.length-2;i++){
  const p=seq[i-1],x=seq[i],n=seq[i+1],after=seq[i+2],key=keyOf(x.t);
  if(x.t.degree!==1||x.t.acc!==0||x.afterRest||n.afterRest||after.afterRest||x.t.grace||n.t.grace||after.t.grace||keyOf(n.t)!==key||keyOf(after.t)!==key||x.t.midi-p.t.midi<2||n.t.midi<=x.t.midi)continue;
  const home=candidates(x.t.midi,tuning,key).filter(c=>c.a===c.nat&&c.f>=3),targets=[n,after];
  const fits=(c,z)=>(hasTrill(z.t)?trillCandidates(z.t,tuning,key):candidates(z.t.midi,tuning,key)).some(v=>v.s===c.s&&v.a===c.a&&(!v.ext||isolatedPeaks.has(z.t)));
  if(home.length&&!home.some(c=>targets.every(z=>fits(c,z)))&&candidates(x.t.midi,tuning,key).some(c=>c.f===1&&targets.every(z=>fits(c,z))))x.preparedEntry=true;
 }
 // Approach a tonic/high-peak gesture from an outer open-string neighbour with the middle finger.
 // This avoids an early inner-string shift just to reach the impending peak.
 for(let i=1;i<seq.length-2;i++){
  const p=seq[i-1],x=seq[i],n=seq[i+1],peak=seq[i+2];
  if(p.attackGroup===x.attackGroup&&x.attackGroup===n.attackGroup&&n.attackGroup===peak.attackGroup&&!p.t.grace&&!x.t.grace&&!n.t.grace&&keyOf(p.t)===keyOf(x.t)&&keyOf(x.t)===keyOf(n.t)&&keyOf(n.t)===keyOf(peak.t)&&p.t.midi===tuning[1]&&x.t.midi-p.t.midi===2&&n.t.degree===1&&n.t.acc===0&&isolatedPeaks.has(peak.t)&&n.t.midi>x.t.midi)x.outerApproach=true;
 }
 // A high trill followed by its upper neighbour and a lower pair can land on the index:
 // the lower pair is then reached on the inner string in the same hand position.
 for(let i=0;i<seq.length-3;i++){
  const x=seq[i],key=keyOf(x.t);let exit=i+1;while(exit<seq.length&&exit<i+8&&seq[exit].t.midi===x.t.midi&&!seq[exit].afterRest&&!hasTrill(seq[exit].t))exit++;
  const next=seq.slice(exit,exit+3);
  if(!hasTrill(x.t)||next.length!==3||next.some(z=>z.afterRest||z.t.grace||keyOf(z.t)!==key)||next[0].t.midi!==trillUpper(x.t,key))continue;
  const frames=trillCandidates(x.t,tuning,key).filter(c=>c.f===1&&c.s===1&&next.every(z=>candidates(z.t.midi,tuning,key).some(v=>sameHand(c,v)&&!v.ext))&&next.slice(1).every(z=>z.t.midi<x.t.midi));
  if(frames.length){x.trillExitAnchors=frames.map(c=>c.a);for(const z of next.slice(1))z.settledPositions=frames.map(c=>c.a-c.nat)}
 }
 // A repeated tonic can shift on its last new attack to prepare 2–3 and a held pentatonic crest.
 // Preserve the first three attacks in their home frame; keep tied copies of the crest together,
 // then shift on the rearticulated crest before its next ascending run.
 for(let i=3;i<seq.length-5;i++){
  const x=seq[i],approach=seq.slice(i-3,i),key=keyOf(x.t),n=seq[i+1],third=seq[i+2];
  if(x.t.degree!==1||x.t.acc!==0||x.t.grace||x.afterRest||x.heldRepeat||approach.some((z,j)=>z.t.midi!==x.t.midi||j>0&&z.afterRest||z.t.grace||z.heldRepeat||keyOf(z.t)!==key)||n.t.degree!==2||third.t.degree!==3||n.t.midi<=x.t.midi||third.t.midi<=n.t.midi)continue;
  let peak=i+3;while(peak<seq.length&&seq[peak].t.midi===third.t.midi&&!seq[peak].afterRest)peak++;
  if(peak>=seq.length||seq[peak].t.degree!==5||seq[peak].t.midi<=third.t.midi)continue;
  let exit=peak+1;while(exit<seq.length&&seq[exit].t.midi===seq[peak].t.midi&&!seq[exit].afterRest)exit++;
  const climb=seq.slice(exit,exit+3),span=seq.slice(i,exit);
  if(exit-peak<3||seq[exit-1].heldRepeat||climb.length!==3||span.concat(climb).some(z=>z.t.grace||z.afterRest||hasTrill(z.t)||keyOf(z.t)!==key)||!climb.every((z,j)=>z.t.midi>(j?climb[j-1].t.midi:seq[peak].t.midi)))continue;
  const frames=candidates(x.t.midi,tuning,key).filter(c=>c.f===1&&span.slice(1,-1).every(z=>candidates(z.t.midi,tuning,key).some(v=>v.s===c.s&&v.a===c.a&&(!v.ext||v.f===4&&z.t.midi===seq[peak].t.midi))));
  const landing=candidates(seq[exit-1].t.midi,tuning,key).filter(c=>c.f===1&&candidates(climb[0].t.midi,tuning,key).some(v=>v.s===c.s&&v.a===c.a&&v.f===2&&!v.ext));
  if(!frames.length||!landing.length)continue;
  for(const z of approach)z.homeApproach=true;
  x.repeatEntry=frames;x.preparedEntry=true;
  for(const z of span.slice(0,-1))z.preparedFrames=frames;
  seq[exit-1].repeatEntry=landing;seq[exit-1].preparedEntry=true;
  climb[0].preparedFrames=landing;
 }
 // Coming off an open string, a run that fits first position uses its natural index note.
 // A coming high peak is excluded: it may legitimately prepare a different frame on finger 2.
 for(let i=1;i<seq.length-3;i++){
  const p=seq[i-1],x=seq[i],key=keyOf(x.t),next=seq.slice(i+1,i+4);
  if(x.afterRest||x.t.grace||!tuning.includes(p.t.midi)||next.some(z=>z.afterRest||z.t.grace||keyOf(z.t)!==key))continue;
  const home=candidates(x.t.midi,tuning,key).filter(c=>c.f===1&&c.a===c.nat&&next.every(z=>(hasTrill(z.t)?trillCandidates(z.t,tuning,key):candidates(z.t.midi,tuning,key)).some(v=>sameHand(c,v)&&!v.ext)));
  if(home.length)x.homeEntry=home;
 }
 const result=new Map();let unplayable=0,trillUnavailable=0;
 const cache=new Map(),manualIssues=new Map();
 const fingerings=x=>{
  const t=x.t,key=keyOf(t),trill=hasTrill(t),id=`${t.midi}|${key}|${trill?trillUpper(t,key):'plain'}|${isolatedPeaks.has(t)}|${x.unisonRole||''}|${!!x.preparedEntry}|${!!x.outerApproach}|${x.trillExitAnchors?.join(",")||""}|${x.settledPositions?.join(",")||""}|${!!x.homeApproach}|${x.preparedFrames?.map(c=>c.s+':'+c.a).join(',')||''}|${x.repeatEntry?.map(c=>c.s+':'+c.a).join(',')||''}|${x.homeEntry?.map(c=>c.s+':'+c.a).join(',')||''}`;
  if(!cache.has(id))cache.set(id,(trill?trillCandidates(t,tuning,key):candidates(t.midi,tuning,key)).map(c=>{
   let cost=c.cost;
   if(c.ext&&isolatedPeaks.has(t))cost-=5;
   if(x.unisonRole){const preferred=x.unisonRole==='open'?c.s===1&&c.f===0:c.s===0&&c.f===4&&c.a===c.nat;if(!preferred)cost+=8}
   if(x.preparedEntry&&c.f!==1)cost+=3;
   if(x.outerApproach&&!(c.s===1&&c.f===2))cost+=6;
   if(x.trillExitAnchors&&!(c.s===1&&c.f===1&&x.trillExitAnchors.includes(c.a)))cost+=4;
   if(x.settledPositions&&!x.settledPositions.includes(c.a-c.nat))cost+=4;
   if(x.homeApproach&&c.a!==c.nat)cost+=3;
   if(x.preparedFrames){if(!x.preparedFrames.some(v=>v.s===c.s&&v.a===c.a))cost+=6;else if(c.ext)cost-=5}
   if(x.repeatEntry&&!x.repeatEntry.some(v=>sameHand(v,c)))cost+=4;
   if(x.homeEntry&&!x.homeEntry.some(v=>sameHand(v,c)))cost+=3;
   return {...c,cost};
  }));
  const all=cache.get(id),o=respectManual&&t.erhu?parseOverride(t.erhu):{};
  if(!o.hide&&('finger' in o||'string' in o)){
   const matches=c=>!('finger' in o&&c.f!==o.finger)&&!('string' in o&&c.s!==o.string),locked=all.filter(matches);
   if(locked.length)return locked;
   const reason=trill&&candidates(t.midi,tuning,key).some(matches)?'手动指法没有可用的同弦同把位颤音辅助指':'手动指法与此音高无法组成可用手型';
   manualIssues.set(t,reason);
  }
  // An impossible manual choice remains visible for correction; it cannot lock the entire phrase out.
  return all;
 };
 // Viterbi over runs of playable notes (a note outside the range splits the run).
 let run=[];
 // States are (candidate, arrived-by-shift); a shift right after another shift costs extra (the hand should settle).
 const moved=(p,c)=>c.f>0&&p.f>0&&p.a!==c.a&&!(p.s!==c.s&&p.a-p.nat===c.a-c.nat);
 const flush=()=>{
  if(!run.length)return;
  const cands=run.map(x=>fingerings(x));
  // A phrase starts in first position when it can (no reason to begin high and stay there).
  let prev=[];cands[0].forEach(c=>{prev.push({cost:c.cost+(c.high?2:0),back:-1},{cost:Infinity,back:-1})});const backs=[prev];
  for(let i=1;i<run.length;i++){
   const restart=run[i].afterRest?(c=>c.high?2:0):(()=>0),cur=[];
   cands[i].forEach(c=>{
    const best=[{cost:Infinity,back:-1},{cost:Infinity,back:-1}];
    cands[i-1].forEach((p,j)=>{const m=moved(p,c),t=transition(p,c,run[i]);for(const f of [0,1]){const from=prev[2*j+f];if(from.cost===Infinity)continue;
     const v=from.cost+t+(m&&f?1.2:0),slot=best[m?1:0];if(v<slot.cost){slot.cost=v;slot.back=2*j+f}}});
    for(const x of best)if(x.back>=0)x.cost+=c.cost+restart(c);
    cur.push(best[0],best[1]);
   });
   backs.push(cur);prev=cur;
  }
  let k=prev.reduce((b,x,i)=>x.cost<prev[b].cost?i:b,0);
  const chosen=[];for(let i=run.length-1;i>=0;i--){chosen[i]=cands[i][k>>1];k=backs[i][k].back}
  chosen.forEach((c,i)=>result.set(run[i].t,{finger:c.f,string:c.s,anchor:c.a,anchorMidi:tuning[c.s]+c.a,extended:!!c.ext,...(c.trill?{trill:c.trill}:{})}));
  run=[];
 };
 for(const x of seq){if(!fingerings(x).length){
  unplayable++;const trill=hasTrill(x.t)&&candidates(x.t.midi,tuning,keyOf(x.t)).length>0;if(trill)trillUnavailable++;
  flush();result.set(x.t,{finger:null,reason:trill?'trill':'range'});continue;
 }run.push(x)}
 flush();
 for(const [t,message] of manualIssues){const r=result.get(t);if(r){r.review=[message];r.manualConflict=true}}
 // Shift and string-change marks relative to the previous note.
 let last=null,shifts=0;
 for(const x of seq){const r=result.get(x.t);if(!r||r.finger==null){last=null;continue}
  r.stringChange=!last||last.string!==r.string;
  const da=last?Math.abs(last.anchor-r.anchor):0;
  if(last&&(da>=2||(da===1&&last.string===r.string))){r.shift=r.anchor>last.anchor?'up':'down';if(last.string===r.string&&last.finger===r.finger&&r.finger>0)r.guideFinger=r.finger;shifts++}
  if(x.unisonRole==='stopped'&&last?.finger===0&&last.string===1&&r.finger===4&&r.string===0)r.technique='unisonCrossing';
  last=r;
 }
 // Bowing: one bow per slur group, alternate, back to 拉弓 after a rest; mark phrase starts and slur starts.
 let dir='down',lineStart=true,resetNext=true,restBeats=0;
 for(const l of lines){if(l.kind!=='music')continue;lineStart=true;let depth=0,groupOpen=false;
  for(const t of l.tokens){
   if(t.t==='open'){depth++;groupOpen=true;continue}
   if(t.t==='close'){depth=Math.max(0,depth-1);continue}
   // Only a rest of a beat or more resets to a down bow; after short rests (5/ 0/ 5/ 0/) bows keep alternating.
   if(t.t==='rest'){restBeats+=Math.pow(0.5,t.under||0)*(t.dot?1.5:1);if(restBeats>=1)resetNext=true;continue}
   if(t.t==='dash'){continue}
   if(t.t!=='note'||t.grace)continue;
   restBeats=0;
   const r=result.get(t)||{};result.set(t,r);
   const continuing=depth>0&&!groupOpen;
   if(!continuing){
    if(resetNext){dir='down'}else dir=dir==='down'?'up':'down';
    if(resetNext||lineStart||groupOpen)r.bow=dir;
    resetNext=false;
   }
   groupOpen=false;lineStart=false;
  }
 }
 return {map:result,shifts,unplayable,trillUnavailable};
}

const NAMES=['C','C♯','D','E♭','E','F','F♯','G','G♯','A','B♭','B'];
// Annotation element for a note (used by the renderer).
// Two rows above the note: bow / shift on top, string + finger (e.g. 外一) next to the note.
function label(r){
 if(!r)return null;
 const box=document.createElement('span'),row=document.createElement('span'),low=document.createElement('span');
 box.className='jp-anno'+(r.manual?' anno-manual':'')+(r.review?.length||r.finger==null?' anno-review':'');if(r.review?.length)box.title='指法需核对：'+r.review.join('；');row.className='anno-top';low.className='anno-low';
 const add=(parent,cls,text,title)=>{const e=document.createElement('span');e.className=cls;e.textContent=text;if(title)e.title=title;parent.append(e)};
 if(r.bow)add(row,'anno-bow',r.bow==='down'?'⊓':'V',r.bow==='down'?'拉弓':'推弓');
 if(r.finger==null){add(low,'anno-bad','?',r.reason==='trill'?'没有可用的同弦同把位颤音手型，请人工核对辅助音或演奏方式':'超出二胡音域');box.append(row,low);return box}
 // Arrow follows the hand: to a higher position the hand slides down the neck (↓), back up for lower ones (↑).
 if(r.shift)add(row,'anno-shift',r.shift==='up'?'↓':'↑',`${r.shift==='up'?'往下换把（音变高）':'往上换把（音变低）'}：食指移到 ${NAMES[r.anchorMidi%12]}${Math.floor(r.anchorMidi/12)-1}`);
 if(r.stringChange)add(low,'anno-string',r.string===0?'内':'外');
 const hints=[];
 if(r.technique==='unisonCrossing')hints.push('同音换弦：外弦空弦与内弦四指音高相同，用音色对比连接两个相邻音');
 if(r.guideFinger)hints.push(`${FINGERS[r.guideFinger]}指带指换把，${r.shift==='up'?'手向下移、音高上升':'手向上移、音高下降'}，指法建议不改变原谱音高或播放`);
 if(r.trill)hints.push(`颤音：${FINGERS[r.finger]}指与${FINGERS[r.trill.finger]}指交替；上邻音 ${NAMES[r.trill.midi%12]}${Math.floor(r.trill.midi/12)-1}，同弦同把位（按当前调内上邻音推算）`);
 if(r.extended)hints.push('四指延伸：仅在避免额外换把更合适时采用，需按个人手型核对');
 // Trills show only the stopped finger (the alternating one is in the tooltip).
 // With a shift arrow already drawn, 「滑」 would only repeat it (and crowd neighbours); the tooltip keeps the hint.
 add(low,'anno-finger',FINGERS[r.finger]+(r.guideFinger&&!r.shift?'滑':'')+(r.extended?'伸':''),hints.join('；')||undefined);
 box.append(row,low);return box;
}
// Tuning for a key: the six common keys keep the standard D–A strings (named by scale degree); other keys use the
// 1–5 or 5–2 string pair whose inner string lies closest to D4.
const COMMON=[2,7,5,10,0,9];
const DEG=['1','♭2','2','♭3','3','4','♯4','5','♭6','6','♭7','7'];
function degreeName(pc,key){return DEG[((pc-key)%12+12)%12]}
function autoTuning(key){
 if(COMMON.includes(((key%12)+12)%12))return [62,69];
 const near=pc=>{let m=60+pc;while(m<59)m+=12;while(m>65)m-=12;return m};
 const one=near(key),five=near(key+7);
 return Math.abs(one-62)<=Math.abs(five-62)?[one,one+7]:[five,five+7];
}
// "15 弦（D4–A4）": the open strings named by scale degree in the key (inner first), as erhu players say.
function stringDegrees(t,key){return t.map(m=>degreeName(m%12,key))}
function stringsName(t,key){return stringDegrees(t,key).join('')+' 弦'}
function tuningLabel(t,key){const n=m=>NAMES[m%12]+(Math.floor(m/12)-1);return `${stringsName(t,key)}（${n(t[0])}–${n(t[1])}）`}
// Hand-edited markings: ⊓ / V bow, 内 / 外 string, 〇 一 二 三 四 finger, ↓ / ↑ shift (as drawn), 滑, 伸,
// 无弓 / 无换 to drop a mark, and "-" to hide the note's markings. Only what is written replaces the automatic result.
const OV_FINGER={'〇':0,'○':0,'O':0,'o':0,'一':1,'二':2,'三':3,'四':4};
function parseOverride(text){
 let s=String(text||'').trim();const o={};if(s==='-')return {hide:true};
 if(s.includes('无弓')){o.bow=null;s=s.replace('无弓','')}if(s.includes('无换')){o.shift=null;s=s.replace('无换','')}
 for(const ch of s){
  if('⊓∏П'.includes(ch))o.bow='down';else if('Vv∨'.includes(ch))o.bow='up';
  else if(ch==='↓')o.shift='up';else if(ch==='↑')o.shift='down';
  else if(ch==='内')o.string=0;else if(ch==='外')o.string=1;
  else if(ch in OV_FINGER)o.finger=OV_FINGER[ch];else if(ch==='滑')o.guide=true;else if(ch==='伸')o.extended=true;
 }
 return o;
}
function applyOverride(r,text){
 const o=parseOverride(text);if(o.hide)return null;const x={...(r||{}),manual:true};
 if('bow' in o)x.bow=o.bow;if('shift' in o)x.shift=o.shift;if('string' in o){x.string=o.string;x.stringChange=true}
 if('finger' in o){x.finger=o.finger;x.reason=undefined;x.guideFinger=o.guide?o.finger||x.finger:0;x.extended=!!o.extended||(o.finger===r?.finger&&!!r?.extended);x.trill=o.finger===r?.finger&&(!('string' in o)||o.string===r?.string)?r?.trill:null}
 else{if(o.guide)x.guideFinger=x.finger||1;if(o.extended)x.extended=true}
 return x;
}
// Reconcile displayed string changes after manual overrides. Context belongs to each part,
// and the cached inferred map stays immutable across filtered/printed/editor views.
function applyOverrides(lines,map){
 const out=new Map(map),last=new Map();
 for(const line of lines){if(line.kind!=='music')continue;const id=line.part||'';
  for(const t of line.tokens){if(t.t!=='note'||!map.has(t))continue;
   const auto=map.get(t),o=t.erhu?parseOverride(t.erhu):{},r=t.erhu?applyOverride(auto,t.erhu):auto?{...auto}:null;
   const effective=r||auto,previous=last.get(id),review=[...(r?.review||[])];
   if(r&&r.finger!=null){
    r.stringChange=!previous||previous.string!==r.string;
    if(previous&&'shift' in o&&o.shift!==(auto?.shift||null))review.push(o.shift?'手动换把方向与推算的把位变化不一致':'已隐藏换把标记，但这里的手型仍需要换把');
    if(previous?.manualConflict)review.push('前一音的手动指法无法匹配手型，请核对这两个音的连接');
    if(review.length)r.review=[...new Set(review)];
   }
   out.set(t,r);
   if(effective?.finger!=null&&[0,1].includes(effective.string))last.set(id,effective);else last.delete(id);
  }
 }
 return out;
}
window.ErhuFingering={annotate,label,parseOverride,applyOverride,applyOverrides,autoTuning,tuningLabel,stringsName,stringDegrees,TUNINGS:[['D–A（标准定弦）',[62,69]],['C–G',[60,67]],['E♭–B♭',[63,70]],['E–B',[64,71]],['F–C',[65,72]],['G–D（二泉调 / 中胡）',[55,62]]]};
})();
// Modified by AI on 2026-12-08 21:08:46
