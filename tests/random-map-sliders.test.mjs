import test from 'node:test';
import assert from 'node:assert/strict';
import {regionSliders,randomSed} from '../packages/adapters/vera20k/random-map.mjs';

const profile=(over={})=>({domain:'land',populationDensityIndex:50,prosperity:50,...over});

test('dense prosperous regions get civilians, guards and tech buildings',()=>{
 const s=regionSliders(profile({populationDensityIndex:90,prosperity:80}));
 assert.equal(s.VeraCivilians,63);
 assert.equal(s.VeraTechBuildings,64);
 assert.equal(s.VeraWild,36);
 assert.equal(s.VeraDerelicts,8);
 assert.equal(s.VeraDamage,5);
 assert.equal(s.VeraAnimals,4);
});

test('poor sparse regions get derelicts, damage and animals instead',()=>{
 const s=regionSliders(profile({populationDensityIndex:10,prosperity:5}));
 assert.equal(s.VeraDerelicts,38);
 assert.equal(s.VeraDamage,24);
 assert.equal(s.VeraAnimals,31);
 assert.equal(s.VeraCivilians,7);
 assert.equal(s.VeraTechBuildings,4);
 assert.ok(!('VeraWild' in s));
});

test('water and uninhabited regions keep the original generator',()=>{
 assert.equal(regionSliders(profile({domain:'water',populationDensityIndex:80})),null);
 assert.equal(regionSliders(profile({populationDensityIndex:0})),null);
 assert.equal(regionSliders(null),null);
});

test('sliders are bounded and written into the SED as VERA Advanced keys',()=>{
 const s=regionSliders(profile({populationDensityIndex:1000,prosperity:-20}));
 assert.equal(s.VeraCivilians,70);
 assert.ok(!('VeraTechBuildings' in s));
 assert.ok(!('VeraAnimals' in s));
 const sed=randomSed(1234,2,s);
 assert.match(sed,/^Seed=1234$/m);
 assert.match(sed,/^VeraCivilians=70$/m);
 assert.equal((sed.match(/^Vera(TechBuildings|Derelicts|Damage|Civilians|Animals|Wild)=/gm)||[]).length,Object.keys(s).length);
});

test('without region sliders the SED stays byte-identical to the original contract',()=>{
 assert.equal(randomSed(7,3),'[RandomMap]\nWidth=1\nHeight=1\nNumPlayers=3\nSeed=7\nMapType=1\nTheater=0\nVeraFair=yes\n');
 assert.throws(()=>randomSed(7,2,{VeraUrban:50}));
 assert.throws(()=>randomSed(7,2,{VeraCivilians:101}));
});
