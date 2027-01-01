'use strict';
// 乐谱文本格式 v1 — parser, serializer and renderer. The format itself is documented for people and for
// vision models in score-ocr.js (NOTATION_RULES); keep both in step when changing the syntax.
(() => {
// Spacing is in engraving units for abcjs and CSS pixels between printed systems.
const editions={
 classic:{name:'出版刻谱',gap:10,systemSep:48,staffSep:24,staffScale:1,minSpacing:1.3,stroke:0},
 compact:{name:'紧凑合奏',gap:2,systemSep:34,staffSep:15,staffScale:.88,jianpuScale:.9,minSpacing:1.2,stroke:-.08},
 dense:{name:'极致紧凑',gap:0,systemSep:26,staffSep:11,staffScale:.72,jianpuScale:.78,minSpacing:1.15,stroke:-.1}
};
const ACC={'#':1,'♯':1,'b':-1,'♭':-1,'♮':0};
const LEVELS={ppp:.27,pp:.39,p:.54,mp:.72,mf:.9,f:1.12,ff:1.34,fff:1.55};
const HAIRPINS=['cresc','dim','endcresc','enddim'];
const ORNAMENTS={tr:'tr',tremolo:'≡','~':'∽',fermata:'𝄐',stacc:'▾',accent:'>',breath:'V',...Object.fromEntries([...Object.keys(LEVELS),...HAIRPINS].map(key=>[key,key]))};
const KEY_PC={C:0,D:2,E:4,F:5,G:7,A:9,B:11},LETTERS='CDEFGAB',MAJOR=[0,2,4,5,7,9,11];
// Tempo words (Italian and Chinese) -> a typical quarter-note speed, used when no number is given.
const TEMPO_WORDS=[['prestissimo',208],['presto',184],['vivacissimo',176],['vivace',160],['allegro assai',152],['allegro moderato',120],['allegretto',116],['allegro',132],['moderato',108],['andantino',96],['andante',84],['adagietto',72],['adagio',66],['larghetto',60],['lento',54],['largo',50],['grave',40],
 ['小快板',116],['中快板',120],['急板',184],['快板',132],['中板',104],['中速',96],['小行板',96],['行板',84],['慢板',60],['柔板',66],['广板',50],['庄板',40]];
// Pitch names instead of digits (models often write C D E for staff notation): an absolute letter name becomes the
// scale degree of the current key. Unmarked letters lie in the @octave group (C4–B4 by default); a digit right after
// the letter gives the octave directly (C5 = C in octave 5); ' and , work as for digits.
function letterNote(letter,acc,sciOctave,marks,key){
 const L=LETTERS.indexOf(letter.toUpperCase()),o=(sciOctave?Number(sciOctave)-key.octave:0)+marks;
 const d=L+7*o-key.letter,degree=((d%7)+7)%7+1,octave=Math.floor(d/7);
 const noteSemi=KEY_PC[LETTERS[L]]+acc+12*o,degSemi=key.pc0+MAJOR[degree-1]+12*octave;
 return {degree,acc:noteSemi-degSemi,octave};
}

function normalize(text){
 return text.replace(/\r\n?/g,'\n').replace(/[’′‘`]/g,"'").replace(/，/g,',').replace(/｜/g,'|').replace(/＃/g,'#').replace(/（/g,'(').replace(/）/g,')').replace(/。/g,'.').replace(/[—–－]/g,'-').replace(/／/g,'/').replace(/：/g,':').replace(/｛/g,'{').replace(/｝/g,'}').replace(/［/g,'[').replace(/！/g,'!').replace(/％/g,'%').replace(/＝/g,'=');
}

// "F", "bB", "♭B", "B♭", "#F" -> {pc, label}
function parseKey(value){
 const m=value.replace(/^\s*1\s*=\s*/,'').trim().match(/^([#b♯♭]?)([A-Ga-g])([#b♯♭]?)$/);
 if(!m)return null;
 const acc=m[1]||m[3],shift=['#','♯'].includes(acc)?1:['b','♭'].includes(acc)?-1:0;
 const letter=m[2].toUpperCase();
 return {pc:(KEY_PC[letter]+shift+12)%12,label:(shift>0?'♯':shift<0?'♭':'')+letter};
}

function parseDirective(name,value,fail){
 name=name.toLowerCase();
 if(name==='title')return {kind:'meta',name,value:value.trim()};
 if(name==='key'){const k=parseKey(value);if(!k)fail(`调号「${value}」写法不对，应为 1=F、1=bB 这样的形式。`);return {kind:'meta',name,value:k.label,pc:k.pc}}
 if(name==='octave'){const n=Number(value);if(!Number.isInteger(n)||n<2||n>6)fail('@octave 后应为 2–6 的整数（中央 C 所在为第 4 组）。');return {kind:'meta',name,value:n}}
 if(name==='time'){if(!/^\d{1,2}\/\d{1,2}$/.test(value.trim()))fail('@time 后应为 2/4、3/4、6/8 这样的拍号。');return {kind:'meta',name,value:value.trim()}}
 if(name==='tempo'){
  // Any expression is valid; only a supported word or an explicit 20–300 BPM sets playback speed.
  const v=value.trim(),num=/(?<![\d.])\d+(?:\.\d+)?(?![\d.])/.exec(v);
  const word=TEMPO_WORDS.find(([w])=>v.toLowerCase()===w),n=num?Number(num[0]):word?.[1];
  if(!(n>=20&&n<=300))return {kind:'meta',name,value:null,text:v,exact:false};
  const text=v.replace(/[(（]?\s*[♩=≈约\s]*\d+(?:\.\d+)?\s*[)）]?/g,'').replace(/[♩=≈]/g,'').trim();
  return {kind:'meta',name,value:n,text:text||null,exact:!!num};
 }
 if(name==='measure'){
  if(!/^\d{1,6}$/.test(value.trim()))fail('@measure 后写下一小节的编号，例如 @measure 17。');
  return {kind:'meta',name,value:Number(value)};
 }
 if(name==='page'){
  const page=value.trim();
  if(page&&(!/^[1-9]\d*$/.test(page)||!Number.isSafeInteger(Number(page))))fail('@page 应单独占一行，只写页码，例如 @page 1。请把音符或声部移到下一行。');
  return {kind:'page',value:page?Number(page):null};
 }
 // @part 简称 · 全名 (or "简称 全名" / "简称"): declares a part of a full score.
 if(name==='part'){const m=/^\s*([^\s·=:：]+)\s*[·=:：]?\s*(.*)$/.exec(value);if(!m)fail('@part 后写声部简称，如 @part 笛 · 竹笛。');return {kind:'meta',name:'part',value:{id:m[1],name:(m[2]||m[1]).trim()}}}
 fail(`不认识的指令 @${name}。可用：@title @key @octave @time @tempo @page @part @measure。`);
}

// Match the longest defined mark, leaving an adjacent flat (e.g. !accentb7) for the next pitch.
// Require a boundary so a misspelling such as !accentbad cannot become a sequence of notes.
const ornamentNames=Object.keys(ORNAMENTS).sort((a,b)=>b.length-a.length);
const ornamentPattern=new RegExp('^!('+ornamentNames.join('|')+')(?=b(?:[1-7A-G]|[a-g](?![a-z~]))|[^a-z~]|$)');
function readOrnaments(src,len,fail){
 const orns=[];
 while(src[len]==='!'){
  const tail=src.slice(len),match=ornamentPattern.exec(tail);
  if(!match)fail(`不认识的装饰记号 ${/^![a-z~]*/.exec(tail)[0]}。请检查音符后的奏法或力度记号。`);
  orns.push(match[1]);len+=match[0].length;
 }
 return {orns,len};
}

function parseMusic(src,lineNo,notes,fail,key={letter:0,pc0:0,octave:4},offset=0){
 // Every token remembers its text line and starting column (for the side-by-side editor).
 const tokens=[];let i=0,slur=0;const tup=[];
 {const push=tokens.push.bind(tokens);tokens.push=t=>{t.line??=lineNo;t.col??=i+offset;return push(t)}}
 while(i<src.length){
  const rest=src.slice(i);let m;
  if((m=rest.match(/^[ \t　]+/))){tokens.push({t:'space'});i+=m[0].length;continue}
  if((m=rest.match(/^(:\|\|:|\|\||\|:|:\||\|)/))){tokens.push({t:'bar',text:m[0]});i+=m[0].length;continue}
  if(rest[0]==='-'){tokens.push({t:'dash'});i++;continue}
  if(rest[0]==='('){tokens.push({t:'open'});slur++;i++;continue}
  if(rest[0]===')'){if(!slur)fail('连线的右括号「)」没有对应的左括号。');tokens.push({t:'close'});slur--;i++;continue}
  if((m=rest.match(/^(\d{1,2})\{/))){const n=Number(m[1]);if(n<2)fail('连音符的数字至少为 2，如 3{1/2/3/}。');tokens.push({t:'tupOpen',n});tup.push(n);i+=m[0].length;continue}
  if(rest[0]==='}'){if(!tup.length)fail('「}」没有对应的连音符开头，如 3{。');tokens.push({t:'tupClose'});tup.pop();i++;continue}
  if((m=rest.match(/^\[(\d)\.?/))){tokens.push({t:'volta',text:m[1]+'.'});i+=m[0].length;continue}
  // Chord: several notes sounding together, <1 3 5>; rhythm and ornaments after '>' apply to the whole chord.
  if(rest[0]==='<'){
   const end=rest.indexOf('>');if(end<0)fail('和弦「<」没有对应的「>」，写法如 <1 3 5>。');
   const inner=rest.slice(1,end).trim().split(/\s+/).filter(Boolean),chordNotes=[];
   for(const part of inner){const nm=/^([#b♯♭♮]?)([1-7]|[A-Ga-g][#♯♭b]?[1-8]?)([',̣̇̈]*)$/.exec(part);if(!nm)fail(`和弦里的「${part}」写法不对，只写音、升降号和八度，如 <1 3 5'>。`);
    let octave=0;for(const ch of nm[3])octave+=ch==="'"||ch==='̇'?1:ch==='̈'?2:-1;
    let degree=Number(nm[2]),acc=ACC[nm[1]]||0;
    if(/^[A-Ga-g]/.test(nm[2])){const lm=/^([A-Ga-g])([#♯♭b]?)(\d?)$/.exec(nm[2]);const r=letterNote(lm[1],acc+(ACC[lm[2]]||0),lm[3],octave,key);degree=r.degree;acc=r.acc;octave=r.octave}
    chordNotes.push({t:'note',degree,acc,natural:nm[1]==='♮',octave,under:0,dot:0,orns:[],line:lineNo,inChord:true})}
   if(chordNotes.length<2)fail('和弦至少要有两个音，如 <1 3>。');
   const suf=/^([\/_]*)(\.*)([\/_]*)/.exec(rest.slice(end+1));
   const under=suf[1].length+suf[3].length,dot=suf[2].length;
   const {orns,len}=readOrnaments(rest,end+1+suf[0].length,fail);
   const chord={len,t:'chord',notes:chordNotes,under,dot,orns,line:lineNo};for(const n of chordNotes){n.chord=chord;notes.push(n)}
   tokens.push(chord);i+=len;continue;
  }
  if((m=rest.match(/^(\^?)([#b♯♭♮]?)([0-7Xx]|[A-Ga-g][#♯♭b]?[1-8]?)([',̣̇̈]*)([\/_]*)(\.*)([\/_]*)/))){
   const [raw,grace,acc,n,marks,u1,dots,u2]=m;
   const percussion=/^[Xx]$/.test(n);
   if(percussion&&(acc||marks||grace))fail('敲击音 X 没有固定音高，不应带升降号、高低音点或倚音标记。');
   if(n==='0'&&(acc||marks||grace))fail('休止符 0 不应带升降号、高低音点或倚音标记。');
   let octave=0;for(const ch of marks)octave+=ch==="'"||ch==='̇'?1:ch==='̈'?2:-1;
   if(Math.abs(octave)>4)fail('单个音的八度标记超过 4 个，请检查是否把节奏符号当成了高低音点。');
   const under=u1.length+u2.length,dot=dots.length;
   if(under>4)fail('减时线最多 4 条。');if(dot>2)fail('附点最多 2 个。');
   const {orns,len}=readOrnaments(rest,raw.length,fail);
   if(orns.includes('tremolo')&&(n==='0'||percussion||grace))fail('颤弓 !tremolo 只能写在主音或和弦后。');
   let degree=Number(n),accN=ACC[acc]||0,natural=acc==='♮';
   if(/^[A-Ga-g]/.test(n)){const lm=/^([A-Ga-g])([#♯♭b]?)(\d?)$/.exec(n);if(acc&&lm[2])fail(`「${raw}」的升降号写了两次。`);
    const r=letterNote(lm[1],(ACC[acc]||0)+(ACC[lm[2]]||0),lm[3],octave,key);degree=r.degree;accN=r.acc;octave=r.octave;natural=false;
    if(Math.abs(accN)>2)fail(`「${raw}」换算成 ${r.degree} 级时升降超过两个半音，请检查调号。`)}
   const token=n==='0'?{t:'rest',under,dot,orns}:percussion?{t:'percussion',under,dot,orns}:{t:'note',degree,acc:accN,natural,octave,under,dot,orns,grace:!!grace,line:lineNo};
   // A hand-edited erhu marking right after a note, e.g. 3'/[外二⊓]; kept in the text so it is saved, shared and printed.
   let used=len;token.len=len;
   if(token.t==='note'){const em=rest.slice(len).match(/^\[([^\]\d\s][^\]\s]{0,15})\]/);if(em){token.erhu=em[1];token.erhuLen=em[0].length;used+=em[0].length}}
   tokens.push(token);if(token.t==='note')notes.push(token);i+=used;continue;
  }
  if((m=rest.match(/^[.\]:_\/]+/))){tokens.push({t:'text',text:m[0]});i+=m[0].length;continue}
  if(rest[0]==='?')fail('有看不清的音「?」，请对照原图补上。');
  fail(`有不能识别的字符「${rest[0]}」。请只写 0–7、音名、敲击音 X 和格式中的记号；歌词、和弦请删除，标题写成 @title。`);
 }
 if(slur)fail('有连线的左括号「(」没有在本行闭合。');
 if(tup.length)fail('有连音符「{」没有在本行闭合。');
 return tokens;
}

// Returns {lines:[{kind:'music',tokens}|{kind:'meta',name,value}|{kind:'page',value}|{kind:'blank'}], notes, meta}
function parse(text,{key:initialKey='C',octave=4}={}){
 const lines=[],notes=[],meta={},parts=[];
 const key={letter:0,pc0:0,octave};
 const setKey=d=>{if(d.kind!=='meta')return;if(d.name==='key'){const L=LETTERS.indexOf(d.value.slice(-1));key.letter=L;key.pc0=KEY_PC[LETTERS[L]]+(d.value[0]==='♯'?1:d.value[0]==='♭'?-1:0)}if(d.name==='octave')key.octave=d.value};
 setKey(parseDirective('key',initialKey,()=>{throw new Error('无效的起始调号。')}));
 const addPart=(id,name)=>{let p=parts.find(p=>p.id===id);if(!p){p={id,name:name||id};parts.push(p)}else if(name)p.name=name;return p};
 normalize(text).split('\n').forEach((raw,index)=>{
  const lineNo=index+1,fail=msg=>{throw new Error(`第 ${lineNo} 行：${msg}`)};
  const src=raw.replace(/%.*$/,'');
  if(!src.trim()){lines.push({kind:'blank'});return}
  let m;
  if((m=src.match(/^\s*@([A-Za-z]+)\s*(.*)$/))){
   const nested=/\s@(key|octave|time|part|page|tempo|title|measure)\s+(?=\S)/i.exec(m[2]);
   if(nested)fail(`@${m[1]} 和 @${nested[1]} 挤在同一行，请在 @${nested[1]} 前换行，每条指令单独一行。`);
   const d=parseDirective(m[1],m[2],fail);lines.push(d);setKey(d);
   if(d.kind==='meta'&&d.name==='part')addPart(d.value.id,d.value.name);
   else if(d.kind==='meta'&&!(d.name in meta))meta[d.name]=d;
   return;
  }
  // [声部] at the start of a line assigns it to a part of a full score.
  if((m=src.match(/^\s*\[([^\]\s\d.][^\]\s]{0,11}|\d{1,2})\]\s*(.*)$/))){addPart(m[1]);lines.push({kind:'music',part:m[1],tokens:parseMusic(m[2],lineNo,notes,fail,key,src.length-m[2].length)});return}
  if((m=src.match(/^\s*1\s*=\s*([#b♯♭]?[A-Ga-g][#b♯♭]?)\s*$/))){const d=parseDirective('key',m[1],fail);lines.push(d);setKey(d);if(!meta.key)meta.key=d;return}
  const word=src.trimStart().split(/\s+/,1)[0];
  if(parts.some(p=>p.id===word)&&!/^[0-9A-GXb#',.]+$/i.test(word))fail(`声部「${word}」应写成 [${word}]，每个声部的音符单独一行。`);
  lines.push({kind:'music',tokens:parseMusic(src,lineNo,notes,fail,key)});
 });
 const firstMusic=lines.findIndex(line=>line.kind==='music');
 const header=firstMusic<0?lines:lines.slice(0,firstMusic);
 for(const name of ['key','octave']){
  const initial=header.findLast(line=>line.kind==='meta'&&line.name===name);
  if(initial)meta[name]=initial;else delete meta[name];
 }
 if(/[!！](?:[pmf]|cresc|dim|end)/.test(text))applyDynamics(lines);
 return {lines,notes,meta,parts,warnings:tempoWarnings(lines)};
}

// Resolve wedges per written voice so excerpts, repeats and reflow retain their dynamics.
function applyDynamics(lines){
 const voices=new Map();
 for(const line of lines){
  if(line.kind!=='music')continue;
  const id=line.part||'';
  if(!voices.has(id))voices.set(id,{level:1,span:null});
  const voice=voices.get(id);
  for(const t of line.tokens){
   if(!['note','rest','chord','percussion','dash'].includes(t.t))continue;
   const marks=t.orns||[],level=marks.find(o=>Object.hasOwn(LEVELS,o));
   const start=marks.find(o=>o==='dim'||o==='cresc'),stop=marks.find(o=>o==='enddim'||o==='endcresc');
   if(level)voice.level=LEVELS[level];
   if(start){
    if(voice.span)throw Error(`第 ${t.line} 行：渐强或渐弱范围重叠，请先结束前一段。`);
    voice.span={kind:start,key:t.line+'-'+t.col,level:voice.level,tokens:[],line:t.line};
   }
   const span=voice.span;
   if(span)span.tokens.push(t);
   if(voice.level!==1)t.volume=voice.level;
   if(stop){
    if(!span||stop!=='end'+span.kind)throw Error(`第 ${t.line} 行：力度结束记号没有对应的起点。`);
    const end=level?LEVELS[level]:Math.max(.18,Math.min(1.65,span.level*(span.kind==='dim'?.60:1.55)));
    const ticks=span.tokens.map(n=>Math.pow(.5,n.under||0)*(n.dot===1?1.5:n.dot===2?1.75:1));
    const total=ticks.reduce((a,b)=>a+b,0);let time=0;
    for(const [i,n] of span.tokens.entries()){
     const from=time/total;time+=ticks[i];const to=time/total;
     n.wedge={key:span.key,kind:span.kind,from,to};
     n.volume=span.level+(end-span.level)*from;n.endVolume=span.level+(end-span.level)*to;
    }
    voice.level=end;voice.span=null;
   }
  }
 }
 for(const {span} of voices.values())if(span)throw Error(`第 ${span.line} 行：${span.kind==='dim'?'渐弱':'渐强'}缺少结束记号 !end${span.kind}。`);
}

// Select complete musical events even when the text selection cuts through an octave mark or a chord.
function markSelection(text,start,end,mark){
 const score=parse(text),source=text.split('\n');let offset=0;const selected=[];
 for(const [i,line] of score.lines.entries()){
  for(const t of line.tokens||[]){
   if(!t.len||t.grace)continue;
   if(mark==='tremolo'&&t.t!=='note'&&t.t!=='chord')continue;
   const a=offset+t.col,b=a+t.len,tail=b+(t.erhuLen||0);
   if(start===end?(start>=a&&start<tail):(a<end&&tail>start))selected.push({a,b,part:line.part,t});
  }
  offset+=source[i].length+1;
 }
 if(!selected.length&&start===end&&start>0)return markSelection(text,start-1,start,mark);
 if(!selected.length)throw Error('请先在谱文中选中要标记的音符。');
 const first=selected[0],last=selected.at(-1),range=mark==='cresc'||mark==='dim';
 if(first.part!==last.part)throw Error('选区的起止音符应在同一声部。');
 if(range&&first===last&&start===end)throw Error('请先选中渐强或渐弱覆盖的音符。');
 const pieces=new Map();
 const add=(at,value)=>pieces.set(at,(pieces.get(at)||'')+value);
 if(range){add(first.b,'!'+mark);add(last.b,'!end'+mark)}
 else if(Object.hasOwn(LEVELS,mark)){
  const raw=text.slice(first.a,first.b).replace(/!(?:ppp|fff|pp|ff|mp|mf|p|f)(?![a-z~])/g,'');
  const result=text.slice(0,first.a)+raw+'!'+mark+text.slice(first.b);
  parse(result);return result;
 }else if(Object.hasOwn(ORNAMENTS,mark)){
  for(const n of selected)if(n.part===first.part&&!n.t.orns.includes(mark))add(n.b,'!'+mark);
 }else throw Error('未知的谱面记号。');
 let result=text;
 for(const [at,value] of [...pieces].reverse())result=result.slice(0,at)+value+result.slice(at);
 parse(result);return result;
}

// Only rewrite pasted layout if the whole result parses. Editor token positions then
// refer to the actual textarea, including the new lines and part brackets.
function repairPastedLayout(text){
 if(!/(?:^|\s)@(title|key|time|tempo|octave|page|part|measure)\b/im.test(text))return text;
 const hasMusic=p=>p.lines.some(l=>l.kind==='music'&&l.tokens.some(t=>['note','rest','chord','percussion'].includes(t.t)));
 try{if(hasMusic(parse(text)))return text}catch{}
 const ids=new Set(),lines=[];
 for(const raw of text.split(/\r\n?|\n/)){
  const commentAt=raw.indexOf('%'),comment=commentAt<0?'':raw.slice(commentAt);
  const body=(commentAt<0?raw:raw.slice(0,commentAt)).replace(/\\[ \t]*$/,'');
  for(const segment of body.split(/[ \t]+(?=@(?:title|key|octave|time|tempo|part|page|measure)\b)/i)){
   const decl=/^\s*@part\s+([^\s·=:：]+)/i.exec(segment);
   if(decl){ids.add(decl[1]);lines.push(segment);continue}
   const page=/^(\s*@page\s+[1-9]\d*)[ \t]+(\S.*)$/i.exec(segment);
   if(page)lines.push(page[1]);
   const row=page?page[2]:segment;
   if(/^\s*@/.test(row)&&!/^\s*@tempo\b/i.test(row)){lines.push(row);continue}
   let start=0,part='';
   for(const m of row.matchAll(/\S+/g)){
    const word=m[0],bracketed=word.startsWith('[')&&word.endsWith(']'),id=bracketed?word.slice(1,-1):word;
    if(!ids.has(id)||(!bracketed&&/^[0-9A-GXb#',.]+$/i.test(id)))continue;
    const before=row.slice(start,m.index).trimEnd();
    if(before.trim()&&!/[|｜]:?$/.test(before)&&!(/^\s*@tempo\s+/i.test(before)&&/[|｜]/.test(row.slice(m.index))))continue;
    if(!/^\s+[([|:0-7A-Ga-gXx#♯♭♮b^<\-]/.test(row.slice(m.index+word.length)))continue;
    if(part||before.trim())lines.push(part?part+before.trimStart():before);
    part='['+id+'] ';start=m.index+word.length;
   }
   lines.push(part?part+row.slice(start).trimStart():row);
  }
  if(comment)lines[lines.length-1]+=(body.trim()?' ':'')+comment;
 }
 const result=lines.join('\n');
 if(result!==text){try{if(hasMusic(parse(result)))return result}catch{}}
 return text;
}

// Advisory only: arbitrary tempo expressions remain importable and never invent a BPM.
function tempoWarnings(lines){
 return lines.flatMap((l,i)=>l.kind==='meta'&&l.name==='tempo'&&l.value==null?[{code:'TEMPO_MANUAL',line:i+1,message:`第 ${i+1} 行：速度标记「${l.text||'空白'}」未指定可用 BPM，已保留原文；播放沿用当前设置，请在播放设置中手动调整速度。`}]:[]);
}

function noteText(t){
 const tail='/'.repeat(t.under)+'.'.repeat(t.dot)+(t.orns||[]).map(o=>'!'+o).join('');
 if(t.t==='rest')return '0'+tail;
 if(t.t==='percussion')return 'X'+tail;
 const label=t.label??((t.natural?'♮':t.acc>0?'#':t.acc<0?'b':'')+t.degree);
 return (t.grace?'^':'')+label.replace('♯','#').replace('♭','b')+(t.octave>0?"'".repeat(t.octave):','.repeat(-t.octave))+tail+(t.erhu?`[${t.erhu}]`:'');
}
function serialize(lines){
 return lines.map(line=>{
  if(line.kind==='blank')return '';
  if(line.kind==='page')return '@page'+(line.value?' '+line.value:'');
  if(line.kind==='meta'&&line.name==='part')return `@part ${line.value.id}${line.value.name&&line.value.name!==line.value.id?' · '+line.value.name:''}`;
  if(line.kind==='meta'&&line.name==='origKey')return `% 原谱 1=${String(line.value).replace('♯','#').replace('♭','b')}`;
  if(line.kind==='meta'&&line.name==='tempo')return line.value==null?`@tempo${line.text?' '+line.text:''}`:`@tempo ${line.text?line.text+(line.exact?' '+line.value:''):line.value}`;
  if(line.kind==='meta')return line.name==='key'?`@key 1=${String(line.value).replace('♯','#').replace('♭','b')}`:`@${line.name} ${line.value}`;
  return (line.part?`[${line.part}] `:'')+line.tokens.map(t=>{
   if(t.t==='space')return ' ';if(t.t==='bar')return t.text;if(t.t==='dash')return '-';if(t.t==='open')return '(';if(t.t==='close')return ')';
   if(t.t==='tupOpen')return t.n+'{';if(t.t==='tupClose')return '}';if(t.t==='volta')return '['+t.text;if(t.t==='text')return t.text;
   if(t.t==='chord')return '<'+t.notes.map(n=>noteText({...n,under:0,dot:0,orns:[]})).join(' ')+'>'+'/'.repeat(t.under)+'.'.repeat(t.dot)+(t.orns||[]).map(o=>'!'+o).join('');
   return noteText(t);
  }).join('');
 }).join('\n').replace(/\n{3,}/g,'\n\n');
}

// A system contains at most one line per part. Repeated part IDs begin the next system even
// when copied text has no blank separator. Explicit blank/meta/page lines also end a system.
function groupSystems(lines){
 const blocks=[];let current=null,seen=new Set();
 for(const line of lines){
  if(line.kind==='music'&&line.part){
   if(!current||seen.has(line.part)){current={kind:'system',lines:[]};blocks.push(current);seen=new Set()}
   current.lines.push(line);seen.add(line.part);
  }else{current=null;seen=new Set();blocks.push({kind:'line',lines:[line]})}
 }
 return blocks;
}
// Retain system boundaries even when filtering removes the first or last instrument in a group.
function filterParts(lines,ids){
 const selected=new Set(ids),out=[];let priorParts=[];
 for(const block of groupSystems(lines)){
  const kept=block.lines.filter(l=>l.kind!=='music'||!l.part||selected.has(l.part));
  if(!kept.length)continue;
  if(block.kind==='system'&&priorParts.length&&!priorParts.includes(kept[0].part))out.push({kind:'blank'});
  priorParts=block.kind==='system'?kept.map(line=>line.part):[];
  out.push(...kept);
 }
 return out;
}
// Only explicit staff/voice names imply a shared staff. Similar instrument names alone do not.
function staffIdentity(name){
 const m=/^(.+?)(上|下)谱表\s*声部\s*([一二三四1234])$/.exec(name||'');
 return m?{instrument:m[1],staff:m[2],voice:'一二三四'.includes(m[3])?'一二三四'.indexOf(m[3])+1:Number(m[3]),name:m[1]+m[2]+'谱表'}:null;
}
function measureTimeline(tokens){
 const measures=[];let current={events:[],duration:0,bar:null},ratios=[];
 for(const t of tokens){
  if(t.t==='tupOpen'){ratios.push(2**Math.floor(Math.log2(t.n-1))/t.n);continue}
  if(t.t==='tupClose'){ratios.pop();continue}
  if(t.t==='bar'){if(current.events.length){current.bar=t;measures.push(current);current={events:[],duration:0,bar:null}}continue}
  if(!['note','chord','rest','percussion','dash'].includes(t.t))continue;
  if(t.grace)continue;
  const duration=t.duration??(t.t==='dash'?1:2**-(t.under||0)*(2-2**-(t.dot||0)))*ratios.reduce((a,b)=>a*b,1);
  current.events.push({token:t,start:current.duration,duration});current.duration+=duration;
 }
 if(current.events.length)measures.push(current);return measures;
}
// Match written boundaries once for both playback and display. A closing bar
// without an explicit opener repeats from the start of that voice.
function matchRepeats(stream){
 const starts=new Map(),ends=new Map(),openings=[];
 for(let i=0;i<stream.length;i++)if(stream[i].t==='bar'){
  const text=stream[i].text;
  if(text.startsWith(':')){
   const start=openings.pop()??0,region={start,end:i};
   ends.set(i,region);if(start>0)starts.set(start-1,region);
  }
  if(text.endsWith(':'))openings.push(i+1);
 }
 return {starts,ends};
}
function repeatHighlights(lines){
 const voices=new Map(),marks=new Map(),colors=new Map();
 for(const line of lines)if(line.kind==='music'){
  if(!voices.has(line.part))voices.set(line.part,[]);
  const stream=voices.get(line.part);
  for(const token of line.tokens)stream.push(token);
 }
 function mark(token,side,hue){
  marks.set(token,{...marks.get(token),[side]:hue});
 }
 for(const stream of voices.values()){
  const {starts,ends}=matchRepeats(stream);
  if(!ends.size)continue;
  const durations=new Map(),positions=[];
  for(const measure of measureTimeline(stream))for(const e of measure.events)durations.set(e.token,e.duration);
  let beats=0;
  for(const token of stream){positions.push(Math.round(beats*1e7));beats+=durations.get(token)||0}
  for(const region of ends.values()){
   const key=positions[region.start]+':'+positions[region.end];
   if(!colors.has(key))colors.set(key,(235+colors.size*137.508)%360);
   region.hue=colors.get(key);
   mark(stream[region.end],'close',region.hue);
   if(region.start>0)mark(stream[region.start-1],'open',region.hue);
  }
  const active=[],implicit=[...ends.values()].filter(region=>region.start===0);
  let previous,implicitIndex=0;
  for(let i=0;i<stream.length;i++){
   const token=stream[i],ending=ends.get(i);
   if(ending?.start===0)implicitIndex++;
   if(ending&&ending===active.at(-1))active.pop();
   if(starts.has(i))active.push(starts.get(i));
   if(token.t==='volta'){
    const region=ends.get(previous)||active.at(-1)||implicit[implicitIndex];
    if(region)mark(token,'volta',region.hue);
   }
   if(token.t!=='space')previous=i;
  }
 }
 return marks;
}

// Keep the written phase for each voice across line and page breaks. Both a bar and a new meter start a fresh beat.
function beatGuides(lines){
 const spans=new Map(),carry=new Map();let unit=1;
 for(const line of lines){
  if(line.kind==='meta'&&line.name==='time'){unit=4/(Number(line.value.split('/')[1])||4);carry.clear();continue}
  if(line.kind!=='music')continue;
  const part=line.part||'',measures=measureTimeline(line.tokens);
  if(!measures.length){if(line.tokens.some(t=>t.t==='bar'))carry.delete(part);continue}
  const first=measures[0].events[0].token;
  let offset=line.tokens.find(t=>t===first||t.t==='bar')===first?(carry.get(part)||0):0;
  for(const measure of measures){
   for(const {token,start,duration} of measure.events){
    spans.set(token,{phase:((offset+start)/unit)%1,beats:duration/unit});
   }
   offset=measure.bar?0:(offset+measure.duration)%unit;
  }
  carry.set(part,offset);
 }
 return spans;
}
// Crop the repeating down/up stroke to this note’s exact interval, leaving a gap at each new note.
function beatGuideMark({phase,beats}){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
 const end=phase+beats,points=[];
 const point=t=>{
  const fraction=t%1;
  points.push((points.length?'L':'M')+((t-phase)*20).toFixed(4)+' '+(1+8*(1-Math.abs(2*fraction-1))).toFixed(4));
 };
 point(phase);
 for(let half=Math.floor(phase*2)+1;half/2<end-1e-8;half++)point(half/2);
 point(end);
 svg.setAttribute('class','jp-beat-guide');svg.setAttribute('viewBox',`0 0 ${20*beats} 10`);svg.setAttribute('preserveAspectRatio','none');svg.setAttribute('aria-hidden','true');
 path.setAttribute('d',points.join(' '));svg.append(path);return svg;
}
// Written measures count once, independently in each voice. Pages, tempo changes and repeats do not reset them.
function numberMeasures(lines){
 const numbers=new Map(),next=new Map();
 numbers.anchors=new Set();numbers.meters=new Map();
 let start=1,explicit=false,beats=4;
 for(const line of lines){
  if(line.name==='measure'){start=line.value;explicit=true;next.clear()}
  if(line.name==='time'){const [n,d]=line.value.split('/').map(Number);beats=n*4/d}
  if(line.kind!=='music')continue;
  const part=line.part||'';let n=next.get(part)??start;
  for(const m of measureTimeline(line.tokens)){
   const first=m.events[0].token;
   if(explicit&&!next.has(part))numbers.anchors.add(first);
   numbers.meters.set(first,beats);
   for(const e of m.events)numbers.set(e.token,n);
   n+=first.multiRest||1;next.set(part,n);
  }
 }
 return numbers;
}
function measureLabel(token,numbers,every){
 const first=token?.members?.[0]||token,n=numbers.get(first);
 return n!=null&&(numbers.anchors?.has(first)||token?.multiRest||(n-1)%every===0)?n:null;
}
// Only collapse complete, undecorated rests shared by every visible voice. The source
// tokens stay in the playback timeline and point to the shared glyph for highlighting.
function mergeRestMeasures(lines,numbers){
 const replacements=new Map(),blocks=groupSystems(lines);
 let run=[],voices=[];
 function flush(){
  if(run.length>1)for(let v=0;v<voices.length;v++){
   const spans=run.map(col=>col[v]),members=spans.flatMap(m=>m.events.map(e=>e.token));
   const proxy={...members[0],under:0,dot:0,multiRest:run.length,members,duration:spans.reduce((n,m)=>n+m.duration,0)};
   for(const m of spans)for(const t of m.chunk)replacements.set(t,null);
   replacements.set(members[0],proxy);
   const bar=spans.at(-1).bar;
   if(bar)replacements.set(spans[0].bar,bar);
  }
  run=[];
 }
 for(const block of blocks){
  const rows=block.lines;
  if(rows[0].kind==='blank')continue;
  if(rows[0].kind!=='music'){flush();voices=[];continue}
  const ids=rows.map(l=>l.part||'');
  if(ids.length!==voices.length||ids.some((p,i)=>p!==voices[i]))flush();
  voices=ids;
  const tracks=rows.map(line=>{
   let pos=0,depth=0;
   return measureTimeline(line.tokens).map(m=>{
    const end=m.bar?line.tokens.indexOf(m.bar,pos)+1:line.tokens.length;
    const chunk=line.tokens.slice(pos,end);pos=end;
    const bare=depth===0&&chunk.every(t=>t===m.bar||['space','rest','dash'].includes(t.t)&&!t.orns?.length&&!t.multiRest);
    for(const t of chunk){if(t.t==='open'||t.t==='tupOpen')depth++;if(t.t==='close'||t.t==='tupClose')depth--}
    const first=m.events[0].token;
    return {...m,chunk,first,eligible:bare&&first.t==='rest'&&m.duration===numbers.meters?.get(first)};
   });
  });
  if(tracks.some(t=>t.length!==tracks[0].length)){flush();continue}
  for(let k=0;k<tracks[0].length;k++){
   const col=tracks.map(t=>t[k]),n=numbers.get(col[0].first);
   if(col.some(m=>!m.eligible||numbers.get(m.first)!==n||m.bar?.text!==col[0].bar?.text)){flush();continue}
   if(run.length&&(numbers.anchors?.has(col[0].first)||n!==numbers.get(run.at(-1)[0].first)+1))flush();
   run.push(col);if(col[0].bar?.text!=='|')flush();
  }
 }
 flush();
 if(!replacements.size)return lines;
 return lines.flatMap(line=>{
  if(line.kind!=='music'||!line.tokens.some(t=>replacements.has(t)))return [line];
  const tokens=line.tokens.map(t=>replacements.has(t)?replacements.get(t):t).filter(Boolean);
  return tokens.some(t=>t.t!=='space')?[{...line,tokens}]:[];
 });
}
// Preserve explicit sections while letting screen previews pack an opening repeat with its bar.
function flowSolo(lines,joinRepeats=false,inlineTempo=false){
 if(new Set(lines.filter(l=>l.kind==='music').map(l=>l.part)).size!==1)return lines;
 const out=[];let previous=null,pending=[];
 for(const line of lines){
  // A short expression belongs to the following measure. Keep real tempo
  // changes and section headings as boundaries, and never edit source tokens.
  const expression=inlineTempo&&line.name==='tempo'&&line.value==null&&/^(?:rit(?:ard(?:ando)?)?|rall(?:entando)?|accel(?:erando)?|a tempo|渐慢|渐快|原速)\.?$/iu.test(line.text);
  if(line.kind==='blank'||(previous&&line.kind==='meta'&&(line.name==='time'||expression))){
   pending.push(line);continue;
  }
  const meter=pending.findLast(l=>l.name==='time');
  const first=line.tokens?.find(t=>t.t!=='space'),end=previous?.tokens.findLast(t=>t.t!=='space');
  const join=line.kind==='music'&&previous&&(first?.t!=='bar'||joinRepeats&&first.text==='|:')&&end?.t==='bar'&&
   (end.text==='|'||end.text==='||'||end.text===':|'&&first?.t==='volta')&&previous.tokens.length+line.tokens.length<=2048;
  if(join){
   const prefix=meter?[{t:'meter',text:meter.value}]:[];
   for(const mark of pending)if(mark.name==='tempo')prefix.push({t:'tempoLabel',text:mark.text});
   let head=previous.tokens;
   // When joining across a line break, an opening repeat replaces the previous line's plain closing barline.
   if(!prefix.length&&end.text==='|'&&first?.t==='bar'&&first.text==='|:'){
    const cut=head.findLastIndex(t=>t.t==='bar');
    if(cut>=0)head=head.slice(0,cut);
   }
   previous.tokens=head.concat(prefix,line.tokens);
  }else{
   out.push(...pending);
   previous=line.kind==='music'?{...line}:null;out.push(previous||line);
  }
  pending=[];
 }
 out.push(...pending.filter(l=>l.kind!=='blank'));
 return out;
}

function continuousLines(lines){
 if(!lines.some(line=>line.kind==='page'))return lines;
 // A scanned page edge divides source systems but has no width in a continuous preview.
 const seen=new Map();let atPageStart=false;
 return lines.flatMap(line=>{
  if(line.kind==='page'){atPageStart=true;return [{kind:'blank'}]}
  if(line.kind==='music')atPageStart=false;
  if(line.kind!=='meta'||!['title','key','origKey','octave','tempo','time','part'].includes(line.name))return [line];
  const id=line.name==='part'?'part:'+line.value.id:line.name;
  const value=JSON.stringify([line.value,line.text,line.exact]),same=seen.get(id)===value;
  seen.set(id,value);
  return atPageStart&&same?[]:[line];
 });
}

function flowPreviewLines(lines,joinRepeats=false,inlineTempo=false){
 lines=continuousLines(lines);
 if(new Set(lines.filter(l=>l.kind==='music').map(l=>l.part)).size<=1)return flowSolo(lines,joinRepeats,inlineTempo);
 const out=[];let previous=null;
 for(const block of groupSystems(lines)){
  if(block.kind!=='system'){
   out.push(...block.lines);
   if(block.lines[0].kind!=='blank')previous=null;
   continue;
  }
  const rows=block.lines,counts=rows.map(row=>measureTimeline(row.tokens).length);
  const aligned=counts[0]>0&&counts.every(n=>n===counts[0]);
  if(aligned&&previous?.length===rows.length&&rows.every((r,i)=>
   r.part===previous[i].part&&['|','||'].includes(previous[i].tokens.findLast(t=>t.t!=='space')?.text)&&
   r.tokens.find(t=>t.t!=='space')?.t!=='bar'&&previous[i].tokens.length+r.tokens.length<=2048)){
   while(out.at(-1)?.kind==='blank')out.pop();
   rows.forEach((r,i)=>{previous[i].tokens=previous[i].tokens.concat(r.tokens)});
  }else{
   const group=rows.map(row=>({...row}));
   out.push(...group);previous=aligned?group:null;
  }
 }
 return out;
}

// Choose the fewest feasible rows, then distribute their spare space as evenly as possible.
function measureBreaks(columns,available){
 const count=columns.length,plans=Array(count+1);
 plans[count]={rows:0,cost:0};
 for(let start=count-1;start>=0;start--){
  let used=0;
  for(let end=start+1;end<=count;end++){
   used+=columns[end-1];
   if(end>start+1&&used>available)break;
   const rows=1+plans[end].rows,spare=Math.max(0,available-used);
   const singlePenalty=end===start+1?spare*spare:0;
   const cost=spare*spare+singlePenalty+plans[end].cost,best=plans[start];
   if(!best||rows<best.rows||rows===best.rows&&cost<best.cost)plans[start]={rows,cost,end};
  }
 }
 const breaks=[0];
 while(breaks.at(-1)<count)breaks.push(plans[breaks.at(-1)].end);
 return breaks;
}

// Work with engraved cells so beams, grace groups and compact ensemble staves stay intact.
function wrapMeasures(sheet,printing,annotations,highlightOnly){
 const sizeOf=node=>{
  const style=getComputedStyle(node);
  return node.getBoundingClientRect().width+(parseFloat(style.marginLeft)||0)+(parseFloat(style.marginRight)||0);
 };
 function measureBlocks(){
  alignSystems(sheet,true);
  return [...sheet.children].filter(block=>block.matches('.jp-system,.jp-line')).map(block=>{
   const ensemble=block.matches('.jp-system');
   const rows=ensemble?[...block.children]:[block];
   const voices=rows.map(row=>{
    const prefix=[],measures=[];
    if(ensemble){
     for(const node of row.children){
      if(node.matches('.jp-measure'))measures.push({nodes:[node],width:parseFloat(node.style.flexBasis)||sizeOf(node)});
      else prefix.push(node);
     }
    }else{
     let nodes=[],hasNote=false,extent=0;
     const finish=()=>{measures.push({nodes,width:extent});nodes=[];hasNote=false;extent=0};
     for(const node of row.children){
      const bar=node.matches('.jp-bar-cell');
      if(bar&&node._token?.text==='|:'&&hasNote)finish();
      nodes.push(node);extent+=sizeOf(node);
      if(!bar)hasNote=true;
      if(bar&&hasNote)finish();
     }
     if(nodes.length)finish();
    }
    return {row,prefix,measures,continuations:[]};
   });
   const count=Math.max(...voices.map(v=>v.measures.length));
   const inset=node=>{const css=getComputedStyle(node);return ['paddingLeft','paddingRight','borderLeftWidth','borderRightWidth'].reduce((n,key)=>n+(parseFloat(css[key])||0),0)};
   const css=getComputedStyle(sheet);
   const available=sheet.clientWidth-(parseFloat(css.paddingLeft)||0)-(parseFloat(css.paddingRight)||0)-(ensemble?inset(block):0)-Math.max(...voices.map(v=>inset(v.row)+v.prefix.reduce((n,item)=>n+sizeOf(item),0)));
   const columns=Array.from({length:count},(_,i)=>Math.max(...voices.map(v=>v.measures[i]?.width||0)));
   return {block,ensemble,voices,columns,available};
  });
 }
 let blocks=measureBlocks();
 if(!printing){
  // Pick a readable size that accommodates the widest indivisible bar before
  // packing rows. Measuring in the oversized base font wastes space on phones.
  const ratios=blocks.filter(b=>b.columns.length).map(b=>b.available/Math.max(1,...b.columns));
  const scale=Math.min(1,...ratios);
  if(scale<1){
   sheet._flowFont=Math.max(sheet._minFont,Math.floor(parseFloat(getComputedStyle(sheet).fontSize)*scale*10)/10)+'px';
   sheet.style.fontSize=sheet._flowFont;blocks=measureBlocks();
  }
 }
 // Keep the original measures and their intrinsic widths for subsequent window sizes.
 const measuredWidth=sheet.clientWidth;
 const css=getComputedStyle(sheet);
 const horizontalPadding=()=>parseFloat(css.paddingLeft||0)+parseFloat(css.paddingRight||0);
 const initialPadding=horizontalPadding(),initialFont=css.fontSize;
 const compactLabels=window.matchMedia?.('(max-width:600px)');
 const measuredCompact=compactLabels?.matches;
 for(const b of blocks)b.mounted=[b.block];
 function arrange(b,available){
  const {block,ensemble,voices,columns}=b;
  const ragged=(start,end,isLast)=>end-start===1||(isLast&&end-start<=3&&columns.slice(start,end).reduce((sum,w)=>sum+w,0)<available*0.55);
  if(columns.length<2){block.classList.toggle('print-single-measure',columns.length===1);return}
  const breaks=measureBreaks(columns,available);
  const previous=b.breaks||[0,columns.length],old=b.mounted;
  if(breaks.length===previous.length&&breaks.every((n,i)=>n===previous[i])){
   b.mounted.forEach((node,i)=>node.classList.toggle('print-single-measure',ragged(breaks[i],breaks[i+1],i===breaks.length-2)));
   return;
  }
  b.breaks=breaks;
  const retained=new Set(),next=[];
  for(const voice of voices)voice.continuations=[];
  let oldIndex=0;
  for(let i=0;i<breaks.length-1;i++){
   const start=breaks[i],end=breaks[i+1],shortRow=ragged(start,end,i===breaks.length-2);
   while(previous[oldIndex]<start)oldIndex++;
   const existing=previous[oldIndex]===start&&previous[oldIndex+1]===end?old[oldIndex]:null;
   if(existing){retained.add(existing);existing.classList.toggle('print-single-measure',shortRow)}
   const system=ensemble?(existing||block.cloneNode(false)):null;
   for(const [v,{row,prefix,measures,continuations}] of voices.entries()){
    const part=existing?(ensemble?existing.children[v]:existing):row.cloneNode(false);
    part._printLines=continuations;continuations.push(part);
    if(!existing){
     (system||part).classList.toggle('print-single-measure',shortRow);
     part._musicLine=row._musicLine;
     for(const item of prefix)if(!i||item.matches('.jp-part-label'))part.append(item.cloneNode(true));
     for(const m of measures.slice(start,end))part.append(...m.nodes);
     // If a wrap splits right before an opening repeat (which absorbed the previous barline), close this row cleanly.
     if(end<measures.length){
      const nextFirst=measures[end]?.nodes[0],lastNode=part.lastElementChild;
      const nextStartsRepeat=nextFirst?.matches?.('.jp-bar-cell')?nextFirst._token?.text==='|:':nextFirst?.firstElementChild?._token?.text==='|:';
      const endsWithBar=lastNode?.matches?.('.jp-bar-cell')||lastNode?.lastElementChild?.matches?.('.jp-bar-cell');
      if(nextStartsRepeat&&!endsWithBar){
       const close=el('span','jp-bar-cell jp-wrap-bar');close.append(el('span','jp-bar'));
       part.append(close);
      }
     }
     if(system)system.append(part);
    }
    if(!ensemble)next.push(part);
   }
   if(system)next.push(system);
  }
  // Rows with identical breaks stay mounted, including their active playback cells.
  const parent=old[0].parentNode;
  let anchor=old.at(-1).nextSibling;
  for(let i=next.length-1;i>=0;i--){
   if(!retained.has(next[i]))parent.insertBefore(next[i],anchor);
   anchor=next[i];
  }
  for(const node of old)if(!retained.has(node))node.remove();
  b.mounted=next;
 }
 for(const b of blocks)arrange(b,b.available);
 // Printed numbers use local clearance instead of a permanent lane above every wrapped row.
 if(printing)for(const row of sheet.querySelectorAll('.jp-numbered-line'))row.classList.remove('jp-numbered-line');
 function updateWrappedRows(){
  for(const label of sheet._measureLabels)label.row=label.anchor.closest('.jp-line')||label.row;
  const numbered=new Set(sheet._measureLabels.map(label=>label.row));
  const tuplets=new Set(sheet._tuplets.map(([start])=>start.closest('.jp-line')));
  const slurs=new Set();
  for(const [start,end] of sheet._arcs){
   const first=start.closest('.jp-line'),last=end.closest('.jp-line');
   if(!first||!last)continue;
   const rows=first._printLines;
   const covered=rows&&rows===last._printLines?rows.slice(rows.indexOf(first),rows.indexOf(last)+1):[first,last];
   for(const row of covered)slurs.add(row);
  }
  for(const block of blocks)for(const voice of block.voices)for(const row of voice.continuations){
   row.classList.toggle('jp-numbered-line',!printing&&numbered.has(row));
   if(row.closest('.jp-compact-staves'))continue;
   const tokens=Array.from(row.querySelectorAll('.jp-n'),cell=>cell._token).filter(Boolean);
   sizeMusicRow(row,tokens,highlightOnly&&!row.classList.contains('jp-part-highlight')?null:annotations,slurs.has(row),tuplets.has(row),sheet._curved);
  }
 }
 updateWrappedRows();
 if(!printing)return width=>{
  const delta=width-measuredWidth-horizontalPadding()+initialPadding;
  if(css.fontSize!==initialFont||compactLabels?.matches!==measuredCompact||sheet._flowFont||
   blocks.some(b=>b.columns.some(column=>column>b.available+delta)))return false;
  for(const b of blocks)arrange(b,b.available+delta);
  updateWrappedRows();
  return true;
 };
}

function prepareMeasureLabels(host,lines,opts){
 host._measureLabels=[];
 const every=Math.floor(Number(opts.measureEvery)||0);if(every<1)return;
 const numbers=opts.measureNumbers||numberMeasures(lines);
 const selector=opts.highlightOnly?'.jp-line.jp-part-highlight':'.jp-line';
 const rows=[...host.querySelectorAll(':scope>'+selector),...Array.from(host.querySelectorAll('.jp-system'),s=>s.querySelector(selector)).filter(Boolean)];
 for(const row of rows){const measures=measureTimeline(row._musicLine.tokens),containers=[...row.querySelectorAll(':scope>.jp-measure')];
  measures.forEach((m,i)=>{const n=measureLabel(m.events[0]?.token,numbers,every);if(n===null)return;
   host._measureLabels.push({number:n,row,anchor:containers[i]||m.events[0].token._cell});row.classList.add('jp-numbered-line');
  });
 }
}
function drawMeasureLabels(host){
 for(const e of host.querySelectorAll('.jp-measure-numbers'))e.remove();if(!host._measureLabels?.length)return;
 const overlays=new Map();
 for(const {number,row,anchor} of host._measureLabels){const a=anchor.getBoundingClientRect(),r=row.getBoundingClientRect(),label=el('span','jp-measure-number',String(number));
  let overlay=overlays.get(row);if(!overlay){overlay=el('div','jp-measure-numbers');overlay.setAttribute('aria-label','小节号');overlays.set(row,overlay)}
  label.style.left=(a.left-r.left)+'px';label.style.top='0px';label.title='第 '+number+' 小节';overlay.append(label);
 }
 for(const [row,overlay] of overlays)row.append(overlay);
}
function silentMeasure(m){return m.events.length>0&&m.events.every(e=>['rest','dash'].includes(e.token.t)&&!e.token.orns?.length)}
function chordOrder(t){return [...t.notes].sort((a,b)=>((b.midi??(b.octave*12+b.degree))-(a.midi??(a.octave*12+a.degree))))}
function chordInnerDots(ordered,i){const o=ordered[i].octave||0;return (i===0&&o>0)||(i===ordered.length-1&&o<0)?0:Math.abs(o)}
function chordHeight(t){
 const ordered=chordOrder(t),scale=ordered.length>=3?.78:.88;
 const h=ordered.reduce((sum,_,i)=>{const d=chordInnerDots(ordered,i);return sum+.96+(d?d*.22+.18:0)},0)+Math.max(0,ordered.length-1)*.08;
 return +(Math.max(1.1,h*scale+.06)).toFixed(3);
}
function mainHeight(tokens){return Math.max(1.1,...tokens.filter(t=>t.t==='chord').map(chordHeight))}
function hasVisibleOrnament(t){return !!t.orns?.some(o=>o!=='breath'&&o!=='tremolo')}
function guideExtraFor(tokens,rowMain,curve=0,curved=null){
 const ownHeight=t=>t.t==='chord'?chordHeight(t):1.1;
 const ornTop=Math.max(0,...tokens.filter(hasVisibleOrnament).map(t=>ownHeight(t)+.52));
 const curvedTokens=curved?tokens.filter(t=>curved.has(t)):[];
 const curveHost=curvedTokens.length?Math.max(1.1,...curvedTokens.map(ownHeight)):rowMain;
 const needed=Math.max(ornTop,curve?curveHost+.38+curve:0);
 return +(Math.max(0,needed-rowMain)).toFixed(3);
}
function sizeMusicRow(row,tokens,annotations,hasSlur,hasTuplet,curved){
 const pitched=tokens.flatMap(t=>t.t==='chord'?t.notes:[t]);
 const upper=Math.max(0,...pitched.map(t=>t.octave||0)),lower=Math.max(0,...pitched.map(t=>-(t.octave||0))),under=Math.max(0,...tokens.map(t=>t.under||0));
 const rowMain=mainHeight(tokens),curve=hasSlur&&hasTuplet?1.35:hasTuplet?.9:hasSlur?.75:0;
 row.style.setProperty('--jp-up',Math.max(.44,upper*.22+.06)+'em');row.style.setProperty('--jp-down',Math.max(.28,lower*.22+.04)+'em');row.style.setProperty('--jp-under',under?`max(.26em, calc(${under} * max(.07em, 1.5px) + ${Math.max(0,under-1)*.1+.06}em))`:'.26em');
 row.style.setProperty('--jp-main',rowMain+'em');
 row.style.setProperty('--jp-guide-extra',guideExtraFor(tokens,rowMain,curve,curved)+'em');
 row.classList.toggle('jp-decorated',hasSlur||hasTuplet||tokens.some(hasVisibleOrnament));
 row.classList.toggle('jp-erhu-line',tokens.some(t=>t.t==='note'&&annotations?.has(t)));
 row.style.setProperty('--jp-curve',curve+'em');
 row.style.setProperty('--jp-anno',tokens.some(t=>annotations?.has(t)&&hasVisibleOrnament(t))?'1.55em':'1.15em');
}
// Reuse the original cells/tokens, so editor navigation, playback cursors and per-voice sound stay intact.
function compactStaves(host,partNames,repeatMarks){
 for(const sys of host.querySelectorAll('.jp-system')){
  const rows=[...sys.querySelectorAll(':scope>.jp-line')],groups=new Map();
  for(const row of rows){const id=staffIdentity(partNames.get(row._musicLine.part));if(!id)continue;row._staff=id;
   const key=id.name;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row)}
  let compact=false;
  for(const members of groups.values()){
   if(members.length<2||members.some(r=>r.classList.contains('jp-erhu-line')||r.classList.contains('jp-part-highlight')))continue;
   // Nonmatching bars are intentionally left separate; never conceal a transcription timing error.
   const timelines=members.map(r=>measureTimeline(r._musicLine.tokens)),base=timelines[0];
   if(timelines.some(ms=>ms.length!==base.length||ms.some((m,i)=>Math.abs(m.duration-base[i].duration)>1e-7||m.bar?.text!==base[i].bar?.text)))continue;
   if(members.some(r=>r.querySelectorAll(':scope>.jp-measure').length!==base.length))continue;
   const ordered=members.slice().sort((a,b)=>a._staff.voice-b._staff.voice),first=members[0];
   const measures=ordered.map(r=>[...r.querySelectorAll(':scope>.jp-measure')]);
   const times=ordered.map(r=>measureTimeline(r._musicLine.tokens));
   const label=first.querySelector('.jp-part-label');label.textContent=first._staff.name;label.title=ordered.map(r=>partNames.get(r._musicLine.part)).join(' / ');
   first.classList.add('jp-staff-row');first._staffVoices=ordered.map(r=>r._musicLine.part);
   if(ordered.some(r=>r.classList.contains('jp-decorated')))first.classList.add('jp-decorated');
   const containers=[];
   for(let k=0;k<base.length;k++){
    const active=times.map((ms,v)=>!silentMeasure(ms[k])?v:-1).filter(v=>v>=0),visible=active.length?active:[0];
    const measure=el('span','jp-measure jp-staff-measure');measure._lanes=[];
    for(const v of visible){
     const lane=measures[v][k];lane.classList.remove('jp-measure');lane.classList.add('jp-voice-lane');lane.style.cssText=ordered[v].style.cssText;
     const laneTokens=times[v][k].events.map(e=>e.token),laneMain=mainHeight(laneTokens);
     lane._timeline=times[v][k];lane.style.setProperty('--jp-main',laneMain+'em');lane.setAttribute('aria-label',partNames.get(ordered[v]._musicLine.part));
     // Recompute ornament clearance against this measure's local --jp-main so accents never collide with beat guides.
     const laneExtra=guideExtraFor(laneTokens,laneMain,parseFloat(ordered[v].style.getPropertyValue?.('--jp-curve')??ordered[v].style['--jp-curve'])||0);
     if(laneExtra>0){lane.style.setProperty('--jp-guide-extra',laneExtra+'em');lane.style.setProperty('--jp-guide-gap',Math.max(.08,laneExtra)+'em')}
     for(const b of lane.querySelectorAll(':scope>.jp-bar-cell'))b.remove();
     measure.append(lane);measure._lanes.push(lane);
    }
    if(visible.length>1)measure.classList.add('jp-polyphonic');
    // One shared bar line spans the two voices; repeats keep their original symbol.
    if(base[k].bar){const bar=noteCell(base[k].bar,repeatMarks);bar.classList.add('jp-staff-bar');measure.append(bar)}
    containers.push(measure);
   }
   const leading=[...first.children].filter(e=>e.classList.contains('jp-bar-cell'));
   first.replaceChildren(label,...leading,...containers);for(const row of members)if(row!==first)row.remove();compact=true;
  }
  if(!compact)continue;
  sys.classList.add('jp-compact-staves');
  // A shared beat grid applies to all visible instruments in this system, not just to the keyboard voices.
  const visibleRows=[...sys.querySelectorAll(':scope>.jp-line')];
  const allMeasures=visibleRows.map(row=>{const ms=[...row.querySelectorAll(':scope>.jp-measure')],time=measureTimeline(row._musicLine.tokens);
   ms.forEach((m,k)=>{if(!m._lanes){
    const lane=el('span','jp-voice-lane'),bars=[...m.querySelectorAll(':scope>.jp-bar-cell')];
    for(const child of [...m.children])if(!bars.includes(child))lane.append(child);
    lane._timeline=time[k];m.classList.add('jp-staff-measure');m.replaceChildren(lane,...bars);for(const b of bars)b.classList.add('jp-staff-bar');m._lanes=[lane];
   }});return ms});
  const count=Math.max(...allMeasures.map(ms=>ms.length));
  for(let k=0;k<count;k++){
   const ms=allMeasures.map(ms=>ms[k]).filter(Boolean),lanes=ms.flatMap(m=>m._lanes),starts=[0];
   for(const lane of lanes)for(const e of lane._timeline?.events||[])starts.push(e.start,e.start+e.duration);
   const ticks=[...new Set(starts.map(t=>Math.round(t*1e7)/1e7))].sort((a,b)=>a-b);if(ticks.length<2)continue;
   for(const lane of lanes)layoutBeatGrid(lane,ticks);
   const denseAcc=lanes.some(l=>l._timeline?.events.some(({token:t})=>t.acc||t.natural||t.notes?.some(n=>n.acc||n.natural)));
   for(const m of ms)m.style.minWidth=(ticks.length-1)*(denseAcc?1.08:.92)+.8+'em';
  }
 }
}
function layoutBeatGrid(lane,ticks){
 const timeline=lane._timeline;if(!timeline)return;
 const events=new Map(timeline.events.map(e=>[e.token,e])),col=t=>ticks.findIndex(x=>Math.abs(x-t)<1e-6)+1;
 lane.classList.add('jp-beat-grid');lane.style.gridTemplateColumns=`repeat(${ticks.length-1}, minmax(0, 1fr))`;
 function place(item,parentStart=1){
  const cells=item._token?[item]:[...item.querySelectorAll('.jp-n')],list=cells.map(c=>events.get(c._token)).filter(Boolean);
  if(!list.length)return;
  const start=Math.min(...list.map(e=>col(e.start))),end=Math.max(...list.map(e=>col(e.start+e.duration)));
  item.style.gridColumn=`${start-parentStart+1} / ${end-parentStart+1}`;item.style.gridRow='1';
  if(item.classList.contains('jp-beam')){item.classList.add('jp-beat-beam');item.style.gridTemplateColumns=`repeat(${end-start}, minmax(0, 1fr))`;for(const child of item.children)place(child,start)}
 }
 for(const item of lane.children){if(item.classList.contains('jp-bar-cell')){item.style.gridColumn=String(ticks.length);item.style.gridRow='1'}else place(item)}
}
function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
function ornamentMark(name){
 const mark=el('span','jp-orn'+(name==='~'?' jp-mordent':''));
 if(name!=='~'){mark.textContent=ORNAMENTS[name];return mark}
 // An open musical zigzag stays legible across fonts; the mathematical ∽ glyph can look like infinity.
 mark.setAttribute('role','img');mark.setAttribute('aria-label','波音');mark.title='波音';
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS('http://www.w3.org/2000/svg','path');
 svg.setAttribute('viewBox','0 0 32 14');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
 path.setAttribute('d','M2 10 L7 3 L12 10 L17 3 L22 10 L29 3');svg.append(path);mark.append(svg);return mark;
}
// Use the same geometry in both directions, independent of the score's text font.
// Adjacent repeats share one heavy rule, with one half in each region's colour.
function repeatBar(text){
 const bar=el('span','jp-bar jp-repeat-bar');
 const close=text.startsWith(':'),open=text.endsWith(':');
 bar.setAttribute('role','img');
 bar.setAttribute('aria-label',close&&open?'反复结束并开始下一段':open?'反复开始':'反复结束');
 if(close&&open)bar.classList.add('jp-repeat-joined');
 for(const side of [close&&'close',open&&'open']){
  if(!side)continue;
  const half=el('span','jp-repeat jp-repeat-'+side),dots=el('span','jp-repeat-dots');
  dots.append(el('i'),el('i'));
  half.append(el('i','jp-repeat-heavy'),el('i','jp-repeat-thin'),dots);
  bar.append(half);
 }
 return bar;
}
function noteCell(t,repeatMarks){
 const cell=el('span','jp-n');
 const up=el('span','jp-up'),main=el('span','jp-main'),lines=el('span','jp-lines'),down=el('span','jp-down');
 if(t.t==='note'){
  const label=t.label??((t.natural?'♮':t.acc>0?'♯':t.acc<0?'♭':'')+t.degree);
  const acc=label.length>1?label.slice(0,-1):'';if(acc)main.append(el('span','jp-acc',acc));
  main.append(el('span','jp-digit',label.slice(-1)));
  for(let k=0;k<t.octave;k++)up.append(el('i'));for(let k=0;k<-t.octave;k++)down.append(el('i'));
  if(t.grace)cell.classList.add('jp-grace');
 }else if(t.t==='chord'){
  cell.style.setProperty('--jp-own-main',chordHeight(t)+'em');
  // Stacked digits, highest pitch on top; outer octave dots share the cell's up/down lanes so the bottom note aligns with the row baseline.
  const ordered=chordOrder(t),stack=el('span','jp-chord'+(ordered.length>=3?' jp-chord-tall':''));
  ordered.forEach((n,i)=>{const lab=n.label??((n.natural?'♮':n.acc>0?'♯':n.acc<0?'♭':'')+n.degree),one=el('span','jp-cnote');
   if(lab.length>1)one.append(el('span','jp-acc',lab.slice(0,-1)));const d=el('span','jp-digit',lab.slice(-1));
   if(i===0&&n.octave>0)for(let k=0;k<n.octave;k++)up.append(el('i'));
   else if(i===ordered.length-1&&n.octave<0)for(let k=0;k<-n.octave;k++)down.append(el('i'));
   else if(n.octave){one.style[n.octave>0?'paddingTop':'paddingBottom']=(Math.abs(n.octave)*.22+.18)+'em';const dots=el('span','jp-cdots '+(n.octave>0?'up':'down'));for(let k=0;k<Math.abs(n.octave);k++)dots.append(el('i'));d.append(dots)}
   one.append(d);if(t.dot)one.append(el('span','jp-aug','·'.repeat(t.dot)));stack.append(one);n._cell=cell});
  main.append(stack);
 }else if(t.t==='percussion'){main.append(el('span','jp-digit','X'));cell.classList.add('jp-percussion');cell.title='敲击音（无固定音高）'}
 else if(t.multiRest){
  const mark=el('span','jp-multirest'),count=el('span','jp-rest-count',String(t.multiRest));
  mark.append(count);main.append(mark);cell.setAttribute('aria-label','休止 '+t.multiRest+' 小节');
 }else if(t.t==='rest')main.append(el('span','jp-digit','0'));
 else if(t.t==='dash')main.append(el('span','jp-digit jp-dash','−'));
 else if(t.t==='tempoLabel')main.append(el('span','jp-tempo-label',t.text));
 else if(t.t==='meter'){const meter=el('span','jp-inline-meter',t.text);meter.setAttribute('aria-label','拍号 '+t.text);main.append(meter)}
 else if(t.t==='bar'){
  cell.classList.add('jp-bar-cell');
  main.append(t.text.includes(':')?repeatBar(t.text):el('span','jp-bar'+(t.text==='||'?' jp-bar-double':'')));
 }
 else if(t.t==='volta')main.append(el('span','jp-volta',t.text));
 else main.append(el('span','jp-digit jp-text',t.text));
 const repeat=repeatMarks?.get(t);
 if(repeat){
  cell.classList.add('jp-repeat-colored');
  for(const [side,hue] of Object.entries(repeat))cell.style.setProperty('--repeat-'+side,'oklch(var(--repeat-lightness) .15 '+hue+')');
 }
 if(t.dot&&t.t!=='chord')main.append(el('span','jp-aug','·'.repeat(t.dot)));
 if(t.wedge){cell.dataset.wedge=t.wedge.key;cell._wedge=t.wedge}
 for(const o of t.orns||[]){if(HAIRPINS.includes(o))continue;
  if(Object.hasOwn(LEVELS,o)){cell.append(el('span','jp-dynamic',o));continue}
  if(o==='tremolo'){
   if(!cell.classList.contains('jp-has-tremolo')){
    const mark=el('span','jp-tremolo');
    mark.title='颤弓（三斜线）';mark.setAttribute('role','img');mark.setAttribute('aria-label',mark.title);
    main.append(mark);cell.classList.add('jp-has-tremolo');
   }
   continue;
  }
  if(o==='breath')main.append(el('span','jp-breath','V'));else cell.append(ornamentMark(o))}
 for(let k=0;k<(t.under||0);k++)lines.append(el('i'));
 cell.prepend(up,main,lines,down);t._cell=cell;cell._token=t.members?.[0]||t;if(t.members)cell._members=t.members;for(const member of t.members||[])member._cell=cell;return cell;
}

// Draws parsed lines as numbered notation: octave dots, beamed underlines, augmentation dots, slurs,
// tuplet numbers, grace notes, ornaments, meta rows (title / key / time / tempo) and page separators.
function render(host,lines,opts={}){
 const originalLines=lines,originalOpts=opts;
 if(opts.engraving){
  const {edition,names,rules,gap}=opts.engraving;
  host.classList.add('screen-engraving');
  host.dataset.edition=edition;
  host.classList.toggle('hide-part-names',!names);
  host.classList.toggle('hide-system-rules',!rules);
  host.style.setProperty('--system-gap',gap+'px');
 }
 const reflow=!!opts.reflowPreview;
 host._observer?.disconnect();
 if(host._resizeFrame)cancelAnimationFrame(host._resizeFrame);
 host._resizeFrame=0;
 host._flowFont='';host.classList.toggle('jp-flow-preview',!!reflow);
 if(reflow)host.style.fontSize=opts.reflowFont||'';
 host.replaceChildren();host.classList.add('jp-score');host.classList.toggle('jp-annotated',!!opts.annotations);host._fit=opts.fit!==false;host._minFont=opts.minFont||11;
 if(opts.implicitKey){
  const index=lines.indexOf(opts.implicitKey.before);
  if(index>=0&&!lines.slice(0,index).some(l=>l.kind==='meta'&&l.name==='key'))lines=[...lines.slice(0,index),opts.implicitKey.line,...lines.slice(index)];
 }
 if(opts.mergeRests){const numbers=opts.measureNumbers||numberMeasures(lines);lines=mergeRestMeasures(lines,numbers);opts={...opts,measureNumbers:numbers}}
 if(reflow||opts.printFlow)lines=flowPreviewLines(lines,reflow,true);
 const arcs=[],tuplets=[],curved=new Set();
 let first=0,last=lines.length-1;while(first<=last&&lines[first].kind==='blank')first++;while(last>=first&&lines[last].kind==='blank')last--;
 let metaRow=null,system=null;const partNames=new Map();for(const l of lines)if(l.kind==='meta'&&l.name==='part')partNames.set(l.value.id,l.value.name||l.value.id);
 for(const p of opts.partNames||[])partNames.set(p.id,p.name||p.id);
 const systemStarts=new Set(groupSystems(lines).filter(b=>b.kind==='system').map(b=>b.lines[0]));
 host.classList.toggle('jp-full-score',new Set(lines.filter(l=>l.kind==='music'&&l.part).map(l=>l.part)).size>1);
 let inHeader=true;
 for(const line of lines.slice(first,last+1)){
  if(line.kind==='music')inHeader=false;
  if(inHeader&&line.kind==='blank')continue;
  if(line.kind!=='meta')metaRow=null;
  if(!(line.kind==='music'&&line.part))system=null;
  const add=row=>{row._src=[line];host.append(row);return row};
  if(line.kind==='blank'){add(el('div','jp-gap'));continue}
  if(line.kind==='page'){add(el('div','jp-page',line.value?`第 ${line.value} 页`:'换页'));continue}
  if(line.kind==='meta'){
   if(['part','measure','octave'].includes(line.name))continue;
   if(line.name==='title'){metaRow=null;add(el('div','jp-title',line.value));continue}
   const openingTempo=opts.openingTempos?.has(line);
   if(openingTempo&&!line.text)continue;
   if(!metaRow){metaRow=add(el('div','jp-meta'))}else metaRow._src.push(line)
   const text=line.name==='key'?`1=${line.value}`:line.name==='origKey'?`原谱 1=${line.value}`:line.name==='note'?String(line.value):line.name==='time'?line.value:line.name==='tempo'?(openingTempo||line.value==null?line.text:`${line.text?line.text+' ':''}♩${line.exact||!line.text?'=':'≈'}${line.value}`):String(line.value);
   const pc=line.name==='key'?line.pc:line.displayKeyPc;
   const strings=opts.erhuKey&&Number.isFinite(pc)?opts.erhuKey(pc):'';
   const item=el('span','jp-meta-item'+(['time','tempo'].includes(line.name)?' jp-rhythm':['key','origKey'].includes(line.name)||Number.isFinite(line.displayKeyPc)?' jp-key':''),text+strings);
   if(inHeader&&line.name==='key'&&metaRow.firstChild&&!metaRow.querySelector('.jp-key'))metaRow.prepend(item);
   else metaRow.append(item);
   continue;
  }
  const row=el('div','jp-line');
  row._musicLine=line;
  const highlight=opts.partHighlights?.get(line.part);
  if(highlight){
   row.classList.add('jp-part-highlight');
   row.style.setProperty('--part-highlight',highlight);
  }
  const showAuxiliary=!opts.highlightOnly||!!highlight;
  const beatGuides=showAuxiliary?opts.beatGuides:null,annotations=showAuxiliary?opts.annotations:null;
  if(beatGuides)row.classList.add('jp-guided');
  const hasSlur=line.tokens.some(t=>t.t==='open'||t.t==='close'),hasTuplet=line.tokens.some(t=>t.t==='tupOpen'||t.t==='tupClose');
  let slurDepth=0,tupDepth=0;
  for(const t of line.tokens){
   if(t.t==='open')slurDepth++;
   else if(t.t==='close')slurDepth=Math.max(0,slurDepth-1);
   else if(t.t==='tupOpen')tupDepth++;
   else if(t.t==='tupClose')tupDepth=Math.max(0,tupDepth-1);
   else if((slurDepth>0||tupDepth>0)&&['note','rest','chord','percussion','dash'].includes(t.t))curved.add(t);
  }
  sizeMusicRow(row,line.tokens,annotations,hasSlur,hasTuplet,curved);
  let beam=null,prevUnder=false,glued=false,open=0,tupOpen=[],lastNote=null,graces=[];const starts=[],tupStarts=[];
  for(const t of line.tokens){
   if(t.t==='space'){glued=false;prevUnder=false;beam=null;continue}
   if(t.t==='open'){open++;continue}
   if(t.t==='close'){const s=starts.pop();if(s&&lastNote&&s!==lastNote)arcs.push([s,lastNote]);continue}
   if(t.t==='tupOpen'){tupOpen.push(t.n);continue}
   if(t.t==='tupClose'){const s=tupStarts.pop();if(s&&lastNote)tuplets.push([s.cell,lastNote,s.n]);continue}
   const cell=noteCell(t,opts.repeatMarks),change=opts.developerChanges?.get(t);if(change){cell.classList.add('jp-dev-change');cell._developerChange=change;cell.tabIndex=0;cell.setAttribute('role','button');cell.setAttribute('aria-label',`修改前 ${change[4]}；修改后 ${change[5]}`);cell.title=`改前：${change[4]}\n改后：${change[5]}\n${change[6]}`;cell.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();cell.click()}})}
   const isNote=t.t==='note'||t.t==='rest'||t.t==='chord'||t.t==='percussion',under=isNote&&!t.grace&&t.under>0;
   const review=t.t==='note'&&annotations?.get(t);if(review&&(review.review?.length||review.finger==null)){cell.classList.add('jp-review');cell.title='指法需核对：'+(review.review?.join('；')||'没有可用的指法手型')}
   if(annotations&&t.t==='note'){const lab=opts.label?.(annotations.get(t));if(lab){const orns=[...cell.querySelectorAll(':scope>.jp-orn')];if(orns.length){const row=document.createElement('span');row.className='anno-orn';for(const o of orns)row.append(o);lab.prepend(row)}cell.append(lab)}}
   const span=beatGuides?.get(t);
   if(span&&span.beats>0){
    cell.style.setProperty('--jp-beat-width',Math.max(.18,span.beats*.86)+'em');
    cell.append(beatGuideMark(span));
   }
   if(t.grace){graces.push(cell);continue}
   // Keep the small notes beside their following main note, including inside a shared beam.
   // Appending grace cells directly to the row used to put them AFTER an already-open beam's next note.
   let item=cell;
   if(graces.length){item=el('span','jp-grace-group');const small=el('span','jp-graces');small.append(...graces);item.append(small,cell);graces=[]}
   if(under&&prevUnder&&glued&&beam)beam.append(item);
   else if(under){beam=el('span','jp-beam');beam.append(item);row.append(beam)}
   else{beam=null;row.append(item)}
   prevUnder=under;glued=true;
   if(isNote){while(open>0){starts.push(cell);open--}while(tupOpen.length){tupStarts.push({cell,n:tupOpen.shift()})}lastNote=cell}
  }
  if(graces.length){const small=el('span','jp-graces');small.append(...graces);row.append(small)}
  if(!row.childNodes.length)row.append(el('span','jp-empty'));
  if(line.part){
   // Full score: wrap each bar's content (ending with its bar line) so bars can be aligned across parts.
   const kids=[...row.childNodes],label=el('span','jp-part-label',partNames.get(line.part)||line.part);label.title=line.part;row.replaceChildren(label);row.classList.add('jp-part-line');
   let measure=null;kids.forEach((k,idx)=>{const isBar=k.classList?.contains('jp-bar-cell');
    if(isBar&&idx===0){row.append(k);return}
    const openingRepeat=isBar&&k._token?.text==='|:';
    if(openingRepeat&&measure)measure=null;
    if(!measure){measure=el('span','jp-measure');row.append(measure)}measure.append(k);if(isBar&&!openingRepeat)measure=null});
   if(!system||systemStarts.has(line)){system=el('div','jp-system');system._src=[];system.setAttribute('role','group');system.setAttribute('aria-label','总谱谱组');host.append(system)}
   system.append(row);system._src.push(line);continue;
  }
  add(row);
 }
 compactStaves(host,partNames,opts.repeatMarks);
 prepareMeasureLabels(host,lines,opts);
 spaceAnnotations(host);
 host._arcs=arcs;host._tuplets=tuplets;host._curved=curved;
 const rewrap=(reflow||opts.printFlow)&&host.clientWidth?wrapMeasures(host,!!opts.printFlow,opts.annotations,opts.highlightOnly):null;
 if(!rewrap)fitWidth(host);
 justify(host,host._endsPiece!==false,!rewrap);
 // The comparison editor owns resizing and draws overlays once its text rows are aligned.
 if(opts.manualOverlay)return;
 drawOverlay(host);
 if('ResizeObserver' in window){
  let layoutWidth=host.clientWidth;
  let firstRow=host.firstChild;
  function resize(){
   host._resizeFrame=0;
   const width=host.clientWidth;
   if(!host.isConnected||!width||host.firstChild!==firstRow)return;
   if(width!==layoutWidth){
    layoutWidth=width;
    if(reflow&&rewrap?.(width)){
     firstRow=host.firstChild;
     justify(host,host._endsPiece!==false,false);
    }else if(reflow){
     render(host,originalLines,originalOpts);
     originalOpts.onReflow?.();
     return;
    }else{fitWidth(host);justify(host)}
   }
   drawOverlay(host);
  }
  host._observer=new ResizeObserver(()=>{
   if(!originalOpts.reflowPreview){resize();return}
   if(!host._resizeFrame&&host.clientWidth&&host.clientWidth!==layoutWidth)host._resizeFrame=requestAnimationFrame(resize);
  });
  host._observer.observe(host);
 }
}

// Engraved look: every music line is stretched edge to edge except a very short final line (under 25% of the width),
// so lines full of rests line up with the others.
// endsPiece=false when the host shows only part of the score (a viewer page that is not the last).
function justify(host,endsPiece=host._endsPiece!==false,align=true){
 if(align)alignSystems(host);
 const rows=[...host.querySelectorAll(':scope>.jp-line')];if(!rows.length)return;
 for(const r of rows){r.classList.remove('jp-justify');r.style.minWidth=''}
 const cs=getComputedStyle(host),avail=host.clientWidth-parseFloat(cs.paddingLeft||0)-parseFloat(cs.paddingRight||0);
 if(avail<=0)return;
 const naturals=rows.map(r=>{const kids=[...r.children].filter(c=>!c.classList.contains('jp-measure-numbers')&&!c.classList.contains('jp-slurs'));return kids.length<3?0:kids[kids.length-1].getBoundingClientRect().right-kids[0].getBoundingClientRect().left});
 // A line still too wide at the minimum font scrolls; the others stretch to the same width so bar lines stay aligned.
 const width=Math.max(avail,...naturals);
 rows.forEach((r,i)=>{const natural=naturals[i];if(!natural)return;
  if(width>avail+1)r.style.minWidth=Math.ceil(width)+'px';
  if(endsPiece&&i===rows.length-1&&natural<avail*0.65)return; // keep short final lines naturally spaced instead of stretching edge to edge
  r.classList.add('jp-justify')});
}
// Erhu labels do not widen their notes; only where two neighbouring labels would touch does the later note get
// just enough extra left padding (in em, so it scales with the fitted font). Moving one note shifts all after it
// equally, so every gap can be measured once from the original layout.
function spaceAnnotations(host){
 for(const row of host.querySelectorAll('.jp-erhu-line')){
  const cells=[...row.querySelectorAll('.jp-n')].filter(c=>c.querySelector(':scope>.jp-anno'));if(cells.length<2)continue;
  const em=parseFloat(getComputedStyle(row).fontSize)||20,gap=0.12*em;
  const info=cells.map(c=>{let l=Infinity,r=-Infinity;for(const k of c.querySelector(':scope>.jp-anno').children){const b=k.getBoundingClientRect();if(b.width){l=Math.min(l,b.left);r=Math.max(r,b.right)}}const cb=c.getBoundingClientRect();return {c,l:l===Infinity?cb.left:l,r:r===-Infinity?cb.right:r,pad:parseFloat(getComputedStyle(c).paddingLeft)||0,top:cb.top}});
  for(let i=1;i<info.length;i++){const a=info[i-1],b=info[i];if(Math.abs(a.top-b.top)>4)continue;const need=a.r+gap-b.l;if(need>0.5)b.c.style.paddingLeft=((b.pad+need)/em).toFixed(3)+'em'}
 }
}
// Size each column from its densest part before fitting the complete system.
function alignSystems(host,intrinsic=false){
 let widest=0;
 // Reset every system before measuring any of them, then apply all column
 // widths together so each row does not force another synchronous layout.
 const naturalFlex=intrinsic?'0 0 max-content':'0 0 auto';
 const systems=Array.from(host.querySelectorAll('.jp-system'),sys=>{
  const rows=[...sys.querySelectorAll(':scope>.jp-line')],measures=rows.map(r=>[...r.querySelectorAll(':scope>.jp-measure')]);
  for(const ms of measures)for(const m of ms)m.style.flex=naturalFlex;
  return {sys,rows,measures};
 });
 for(const system of systems){
  const {sys,rows,measures}=system;
  const count=Math.max(0,...measures.map(ms=>ms.length));
  const widths=Array.from({length:count},(_,k)=>Math.max(0,...measures.map(ms=>ms[k]?.getBoundingClientRect().width||0)));
  const insets=el=>{
   const css=getComputedStyle(el);
   return ['paddingLeft','paddingRight','borderLeftWidth','borderRightWidth'].reduce((sum,key)=>sum+(parseFloat(css[key])||0),0);
  };
  const systemInset=insets(sys);
  rows.forEach((row,i)=>{
   const leading=[...row.children].filter(c=>!['jp-measure','jp-measure-numbers','jp-slurs'].some(name=>c.classList.contains(name)));
   const fixed=leading.reduce((total,el)=>{
    const css=getComputedStyle(el);
    return total+el.getBoundingClientRect().width+(parseFloat(css.marginLeft)||0)+(parseFloat(css.marginRight)||0);
   },0);
   const width=widths.slice(0,measures[i].length).reduce((a,b)=>a+b,fixed);
   widest=Math.max(widest,width+insets(row)+systemInset);
  });
  system.widths=widths;
 }
 // Never compress a measure below its contents. An unusually wide system remains horizontally scrollable.
 for(const {measures,widths} of systems){
  for(const ms of measures)ms.forEach((m,i)=>{m.style.flex=`1 0 ${widths[i]}px`});
 }
 return widest;
}
// Use the aligned system width, since the densest measure can come from a different part in each column.
function fitWidth(host){
 if(!host._fit)return;
 host.style.fontSize=host._flowFont||'';const base=parseFloat(getComputedStyle(host).fontSize)||24;
 const style=getComputedStyle(host),avail=host.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
 if(avail<=0)return;
 const solos=[...host.querySelectorAll(':scope>.jp-line')];
 const widest=Math.max(alignSystems(host),...solos.map(row=>row.scrollWidth));
 if(widest>avail)host.style.fontSize=Math.max(host._minFont,Math.floor(base*avail/widest*10)/10)+'px';
}

function drawOverlay(host){
 drawMeasureLabels(host);
 for(const old of host.querySelectorAll('svg.jp-slurs'))old.remove();
 const arcs=host._arcs||[],tuplets=host._tuplets||[],wedges=host.querySelectorAll('[data-wedge]');if(!arcs.length&&!tuplets.length&&!wedges.length)return;
 const ns='http://www.w3.org/2000/svg',layers=new Map();
 const bounds=new Map();
 const rect=node=>{
  let value=bounds.get(node);
  if(!value){value=node.getBoundingClientRect();bounds.set(node,value)}
  return value;
 };
 const rowOf=cell=>cell.closest?.('.jp-line')||host;
 // Each curve belongs to its music row, so it travels with the notes through
 // native print pagination. A score-wide SVG cannot follow page/row breaks.
 const layer=row=>{
  if(layers.has(row))return layers.get(row);
  const box=rect(row),svg=document.createElementNS(ns,'svg');
  svg.setAttribute('class','jp-slurs jp-overlay');svg.setAttribute('aria-hidden','true');
  svg.setAttribute('width',row.clientWidth);svg.setAttribute('height',row.clientHeight);
  const em=parseFloat(getComputedStyle(row).fontSize)||20;
  const X=r=>r.left+r.width/2-box.left+row.scrollLeft,Y=v=>v-box.top+row.scrollTop;
  const top=cell=>{const heads=['.jp-orn','.jp-up i','.jp-cdots.up i','.jp-digit','.jp-bar','.jp-multirest','.jp-inline-meter'].flatMap(s=>[...cell.querySelectorAll(s)]);return Y(Math.min(...(heads.length?heads:[cell]).map(e=>rect(e).top)))-0.12*em};
  // A continued slur starts in the music area, beyond the actual part label
  // (including its padding). Hidden labels have no box and reserve no space.
  const label=row.querySelector('.jp-part-label');
  const left=label&&rect(label).width?Math.max(4,rect(label).right-box.left+row.scrollLeft+em*.08):4;
  const value={svg,em,X,top,left};layers.set(row,value);return value;
 };
 const sameRow=(a,b)=>rowOf(a)===rowOf(b)&&Math.abs(rect(a).top-rect(b).top)<4;
 const spanTop=(a,b,L)=>{
  if(!sameRow(a,b))return Math.min(L.top(a),L.top(b));
  const lane=a.closest?.('.jp-voice-lane')||rowOf(a),left=Math.min(L.X(rect(a)),L.X(rect(b))),right=Math.max(L.X(rect(a)),L.X(rect(b)));
  const cells=[...lane.querySelectorAll('.jp-n')].filter(c=>sameRow(a,c)&&L.X(rect(c))>=left&&L.X(rect(c))<=right);
  return Math.min(L.top(a),L.top(b),...cells.map(L.top));
 };
 const arc=(L,x1,x2,y)=>{const p=document.createElementNS(ns,'path'),h=Math.min(0.45*L.em,0.12*Math.abs(x2-x1)+0.2*L.em);p.setAttribute('d',`M${x1} ${y} Q${(x1+x2)/2} ${y-h*2} ${x2} ${y}`);L.svg.append(p)};
 const inHost=node=>!host.contains||host.contains(node);
 for(const [a,b] of arcs){
  const ra=rowOf(a),rb=rowOf(b),hasA=inHost(ra),hasB=inHost(rb);
  if(!hasA&&!hasB)continue;
  const A=hasA?layer(ra):null,B=hasB?layer(rb):null;
  if(hasA&&hasB&&sameRow(a,b)){
   const xa=A.X(a.querySelector('.jp-main').getBoundingClientRect()),xb=B.X(b.querySelector('.jp-main').getBoundingClientRect());
   arc(A,xa,xb,spanTop(a,b,A));
  }else{
   if(hasA){const xa=A.X(a.querySelector('.jp-main').getBoundingClientRect());arc(A,xa,ra.clientWidth-4,A.top(a))}
   if(hasB){const xb=B.X(b.querySelector('.jp-main').getBoundingClientRect());arc(B,B.left,xb,B.top(b))}
   const rows=ra._printLines;
   if(rows&&rows===rb._printLines)for(const row of rows.slice(rows.indexOf(ra)+1,rows.indexOf(rb))){
    if(!inHost(row))continue;
    const cells=row.querySelectorAll('.jp-n');if(!cells.length)continue;
    const middle=layer(row);arc(middle,middle.left,row.clientWidth-4,Math.min(...Array.from(cells,middle.top)));
   }
  }
 }
 for(const [a,b,n] of tuplets){
  const L=layer(rowOf(a)),xa=L.X(a.getBoundingClientRect()),xb=L.X(b.getBoundingClientRect()),y=spanTop(a,b,L)-(arcs.some(p=>p[0]===a||p[1]===b)?0.55*L.em:0.05*L.em);
  const t=document.createElementNS(ns,'text');t.setAttribute('x',sameRow(a,b)?(xa+xb)/2:xa);t.setAttribute('y',y);t.setAttribute('text-anchor','middle');t.setAttribute('class','jp-tuplet');t.textContent=n;L.svg.append(t);
 }
 // Draw each printed row independently, retaining the opening angle at a line or page break.
 const segments=new Map();
 for(const cell of wedges){
  const w=cell._wedge;if(!w)continue;
  const row=rowOf(cell);if(!segments.has(row))segments.set(row,new Map());
  const groups=segments.get(row),group=groups.get(w.key)||[];group.push(cell);groups.set(w.key,group);
 }
 for(const [row,groups] of segments)for(const cells of groups.values()){
  const L=layer(row),first=cells[0],last=cells.at(-1),w=first._wedge,v=last._wedge;
  const box=row.getBoundingClientRect(),a=first.getBoundingClientRect(),b=last.getBoundingClientRect();
  const x1=a.left-box.left+row.scrollLeft,x2=Math.max(x1+L.em*.6,b.right-box.left+row.scrollLeft);
  const y=Math.max(...cells.map(c=>c.querySelector('.jp-down').getBoundingClientRect().bottom))-box.top+row.scrollTop+L.em*.34;
  const height=k=>(w.kind==='dim'?1-k:k)*L.em*.18;
  const path=document.createElementNS(ns,'path');
  path.setAttribute('class','jp-wedge');path.setAttribute('d',`M${x1} ${y-height(w.from)} L${x2} ${y-height(v.to)} M${x1} ${y+height(w.from)} L${x2} ${y+height(v.to)}`);L.svg.append(path);
 }
 for(const [row,L] of layers)if(inHost(row))row.append(L.svg);
}

window.Jianpu={editions,parse,markSelection,repairPastedLayout,tempoWarnings,serialize,render,normalize,parseKey,ORNAMENTS,redraw:drawOverlay,fitWidth,justify,alignSystems,groupSystems,filterParts,staffIdentity,measureTimeline,beatGuides,matchRepeats,repeatHighlights,numberMeasures,measureLabel,mergeRestMeasures,flowSolo,measureBreaks,continuousLines,flowPreviewLines};
})();
// Modified by AI on 2027-01-01 11:46:54
