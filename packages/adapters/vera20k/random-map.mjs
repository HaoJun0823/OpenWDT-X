const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const clamp=x=>Number.isFinite(x)?Math.max(0,Math.min(100,Math.round(x))):0;
const sliderKeys=['VeraTechBuildings','VeraDerelicts','VeraDamage','VeraCivilians','VeraAnimals','VeraWild'];
// VERA's Advanced sliders are 0..100 and 0 means the generator's own
// behaviour. A strategic region's public game profile (a deterministic game
// index, not a census) drives the neutral content of its tactical map: dense
// regions get civilians and guards, prosperous ones get more tech buildings,
// while poor ones get derelicts and war damage, and sparse ones get animals.
// Water and uninhabited regions stay with the original generator.
export function regionSliders(profile){
 if(!profile||profile.domain==='water'||!(profile.populationDensityIndex>0))return null;
 const pop=clamp(profile.populationDensityIndex),pros=clamp(profile.prosperity);
 const values={
  VeraTechBuildings:Math.round(pros*0.8),
  VeraCivilians:Math.round(pop*0.7),
  VeraWild:Math.round(pop*pros/100*0.5),
  VeraDerelicts:Math.round((100-pros)*0.4),
  VeraDamage:Math.round((100-pros)*0.25),
  VeraAnimals:Math.round((100-pop)*0.35)
 };
 const out={};
 for(const [k,v] of Object.entries(values))if(v>0)out[k]=v;
 return Object.keys(out).length?out:null
}
export function randomSed(seed,players=2,sliders=null){
 check(Number.isSafeInteger(seed)&&seed>=0&&seed<=0xffffffff,'Invalid battle seed');
 check([2,3].includes(players),'Unsupported player count');
 let text=`[RandomMap]\nWidth=1\nHeight=1\nNumPlayers=${players}\nSeed=${seed&65535}\nMapType=1\nTheater=0\nVeraFair=yes\n`;
 if(sliders!==null){
  check(sliders&&typeof sliders==='object'&&!Array.isArray(sliders),'Invalid map sliders');
  for(const [k,v] of Object.entries(sliders)){
   check(sliderKeys.includes(k)&&Number.isInteger(v)&&v>=0&&v<=100,'Invalid map slider: '+k);
   text+=`${k}=${v}\n`
  }
 }
 return text
}
