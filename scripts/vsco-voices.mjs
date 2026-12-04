const root='https://raw.githubusercontent.com/sgossner/VSCO-2-CE/440300901dfe9275fd84e0b7763af1f8443ae62e/';
const winds=[
 ['piccolo','短笛','Woodwinds/Piccolo/Sus',['G4','C5','G5','C6','G6'],n=>'piccolo_'+n+'_sustain1.wav'],
 ['bassoon','巴松','Woodwinds/Bassoon/sus',['A#0','F1','C2','G2','C3','A3'],n=>'PSBassoon_'+n+'_v2_1.wav'],
 ['horn','圆号','Brass/F Horn/sus',['C1','A#1','F2','A2','C3'],n=>'MOHorn_sus_'+n+'_v2_1.wav'],
 ['trumpet','小号','Brass/Trumpet/sus',['A2','C3','G3','D4','A4','C5'],n=>'Sum_SHTrumpet_sus_'+n+'_v3_rr1.wav'],
 ['trombone','长号','Brass/Tenor Trombone/sus',['A#0','F1','D2','F2','C3'],n=>'tenortbn_sus_'+n+'_v2_1.wav'],
 ['tuba','大号','Brass/Tuba/sus',['A#0','F1','A#1','F2','A#2'],n=>'Tuba3_sus_'+n+'_v2_rr1_Mid.wav'],
 ['violins','小提琴组','Strings/Violin Section/susVib',['G2','D3','A3','E4','D5'],n=>'VlnEns_susVib_'+n+'_v2.wav'],
 ['violas','中提琴组','Strings/Viola Section/susvib',['C2','G2','D3','A3','E4'],n=>'ViolaEns_susvib_'+n+'_v2_1.wav'],
 ['cellos','大提琴组','Strings/Cello Section/susvib',['C1','G1','D2','A2','E3','B3'],n=>'susvib_'+n+'_v3_1.wav'],
];
const plucks=[
 ['harp','竖琴','Strings/Harp',['D2','C3','D4','C5','A6'],n=>'KSHarp_'+n+'_mf.wav'],
 ['marimba','马林巴','Percussion/Marimba',['F1','C2','F3','C4','F5','C6'],n=>'Marimba_hit_Outrigger_'+n+'_loud_01.wav'],
 ['timpani','定音鼓','Percussion/Timpani',['1','2','3','4','5'],n=>'Timpani'+n+'_Hit_v3_rr1_Sum.wav']
];
const extra=[
 ...winds.map(([id,label,folder,names,file])=>({id,label,folder,names,file,pluck:false})),
 ...plucks.map(([id,label,folder,names,file])=>({id,label,folder,names,file,pluck:true}))
];
// Root pitches follow the recordings, including VSCO's C3 middle-C labels.
const pitchFor=(note,octaveOffset)=>12*(Number(note.at(-1))+1+octaveOffset)+'C C# D D# E F F# G G# A A# B'.split(' ').indexOf(note.slice(0,-1));
const timpaniPitches=[29.84,34.52,37.34,40.33,42.68];
function pitches(id,names){
 if(id==='timpani')return timpaniPitches;
 const octaveOffset=id==='harp'?0:1;
 return names.map(note=>pitchFor(note,octaveOffset));
}

export const vscoVoices=extra.map(({id,label,folder,names,file,pluck})=>({
 id,label,pluck,
 notes:pitches(id,names).map((pitch,i)=>[
  pitch,root+folder.split('/').concat(file(names[i])).map(encodeURIComponent).join('/')
 ])
}));
// Modified by AI on 2026-12-04 16:36:59
