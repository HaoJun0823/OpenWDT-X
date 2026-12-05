// Geographic navigation groups and versioned, deterministic GAME terrain inputs.
import {createHash} from 'node:crypto';
const rad=x=>x*Math.PI/180;
const proximity=(r,[lat,lon])=>Math.sin(rad(r.lat))*Math.sin(rad(lat))+Math.cos(rad(r.lat))*Math.cos(rad(lat))*Math.cos(rad(r.lon-lon));
const land={
 'north-america':[[46,-102],[68,-110],[72,-41],[19,-100],[13,-86],[21,-77],[57,-154]],
 'south-america':[[5,-67],[-13,-58],[-38,-62],[-52,-70],[-18,-76]],
 'europe':[[58,19],[51,0],[40,15],[65,40],[51,30],[55,53],[44,38]],
 'africa':[[10,19],[29,10],[25,33],[0,31],[-27,26],[-20,47],[12,-14]],
 'asia':[[51,91],[67,99],[62,164],[30,105],[24,55],[28,77],[40,127],[10,106],[7,125],[0,110],[-6,110]],
 'oceania':[[-25,135],[-40,174],[-9,147],[-21,166],[7,155],[-15,-150],[-26,-109]],
 'antarctica':[[-80,20],[-80,120],[-80,-120],[-66,-65]]
};
const water={
 'pacific':[[24,-155],[-33,-125],[49,-170],[2,167],[-40,163],[-64,-145],[32,145]],
 'atlantic':[[23,-43],[-33,-24],[58,-32],[33,-69],[36,15],[-59,-30],[67,-10]],
 'indian':[[-24,77],[10,65],[16,89],[-43,90],[-64,75],[-8,111]],
 'arctic':[[83,-30],[86,100],[77,160],[76,-110],[76,55]]
};
export const GROUPS=[
 ['north-america','北美洲','North America'],['south-america','南美洲','South America'],
 ['europe','欧洲','Europe'],['africa','非洲','Africa'],['asia','亚洲','Asia'],
 ['oceania','大洋洲','Oceania'],['antarctica','南极洲','Antarctica'],
 ['pacific','太平洋','Pacific Ocean'],['atlantic','大西洋','Atlantic Ocean'],
 ['indian','印度洋','Indian Ocean'],['arctic','北冰洋','Arctic Ocean']
];
export function sectorGroup(r){
 if(r.domain==='land'&&r.lat<=-60)return 'antarctica';
 if(r.domain==='water'&&r.lat>=75)return 'arctic';
 const anchors=r.domain==='water'?water:land;
 return Object.entries(anchors).map(([k,pts])=>[k,Math.max(...pts.map(p=>proximity(r,p)))]).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0][0]
}
export function sectorProfile(r,byId){
 const sea=r.domain==='water',coastal=!sea&&r.neighbors.some(k=>byId.get(k)?.domain==='water'),island=!sea&&r.terrain==='island';
 const seed=createHash('sha256').update('owdt-earth-profile-v1:'+r.id).digest(),cold=Math.abs(r.lat)>65;
 // Generated game indices, NOT surveyed elevation, fresh water or census statistics.
 // Coast adjacency and land/water type alone come from the physical source.
 return {groupId:sectorGroup(r),terrain:sea?'ocean':island?'island':coastal?'coastal':'inland',
  coastal,profile:{version:1,source:'game-defaults',waterPercent:sea?100:(coastal||island?15+seed[0]%41:seed[0]%21),
   hillPercent:sea?0:seed[1]%71,populationDensityIndex:sea||r.lat<=-60?0:cold?seed[2]%16:seed[2]%101,
   prosperity:sea||r.lat<=-60?0:20+seed[3]%81,support:sea?null:50,integrity:100}};
}
