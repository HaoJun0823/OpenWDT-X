
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,cpSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {CampaignEngine} from '../legacy/packages/core/engine.mjs';
import {loadScenarioPackages} from '../legacy/packages/content/scenario-packages.mjs';
const root=fileURLToPath(new URL('../content/',import.meta.url));
const read=p=>JSON.parse(readFileSync(join(root,p),'utf8'));
const library=loadScenarioPackages(root);
test('scenario packages discover all variants and preserve existing save and atlas identities',()=>{
 assert.equal(library.defaultId,'earth');
 assert.deepEqual(library.packages.map(p=>p.id),['yuris-revenge','signal-relay','operation-zero','lunar-watch']);
 const earth=library.worlds.earth,coop=library.worlds['earth-coop'],moon=library.worlds.moon;
 assert.equal(earth.map,coop.map);
 for(const [w,p] of [[earth,'operation-zero'],[moon,'lunar-watch']]){
  const old=read('legacy/scenarios/'+p+'.json');
  assert.equal(w.scenario.id,old.id);
  assert.equal(w.scenario.version,old.version);
  assert.equal(w.scenario.mapId,old.mapId);
  assert.deepEqual(w.scenario.initialOwners,old.initialOwners);
  assert.deepEqual(w.scenario.templates,old.templates);
  assert.deepEqual(w.scenario.siteBonuses,old.siteBonuses);
  assert.deepEqual(w.map.sites.map(s=>s.id),read(p==='operation-zero'?'maps/earth/planet.json':'maps/moon/planet.json').sites.map(s=>s.id));
 }
 const oldEngine=new CampaignEngine({map:read('maps/earth/planet.json'),scenario:read('legacy/scenarios/operation-zero.json')});
 const b=oldEngine.claim('black-crab','east-aegis','old-save');
 oldEngine.settle('black-crab',b.id,{battleId:b.id,outcome:'win',trustClass:'mock-local'});
 const restored=new CampaignEngine({map:earth.map,scenario:earth.scenario,saved:structuredClone(oldEngine.state)});
 assert.deepEqual(restored.state,oldEngine.state);
 assert.equal(restored.dashboard('black-crab').player.supply,120);
});
test('short scenario is independent content: two strategic nodes, five-win route, actual terminal rule',()=>{
 const {map,scenario}=library.worlds['signal-relay-solo'];
 const pkg=library.packages.find(p=>p.id==='signal-relay');
 assert.equal(map.regions,library.worlds.earth.map.regions);
 assert.equal(map.sites.length,2);assert.equal(pkg.strategicNodes,2);
 assert.equal(pkg.fronts.length,2);assert.equal(pkg.fronts.filter(f=>f.initial).length,1);
 assert.deepEqual(pkg.fronts.map(f=>f.target),[30,50]);
 assert.equal(pkg.themeId,'allied-blue');
 const e=new CampaignEngine({map,scenario});
 for(let i=0;i<5;i++){
  const b=e.claim('black-crab',i<3?'east-aegis':'reserve-aegis','relay-'+i);
  const result=e.settle('black-crab',b.id,{battleId:b.id,outcome:'win',trustClass:'mock-local'});
  assert.equal(result.contribution,10);
  if(i===2)assert.equal(e.state.flags.phase,2);
 }
 assert.equal(e.state.status,'finished');
 assert.equal(e.state.outcome,'completed');
 assert.equal(e.state.players['black-crab'].supply,600);
});
test('a new data-only scenario folder is discovered without editing a central catalog or JS',()=>{
 const temp=mkdtempSync(join(tmpdir(),'owdt-packages-'));
 try{
  for(const folder of ['locales','themes','legacy/packages'])cpSync(join(root,folder),join(temp,folder),{recursive:true});
  for(const body of ['earth','moon']){
   mkdirSync(join(temp,'maps',body),{recursive:true});
   cpSync(join(root,'maps',body,'planet.json'),join(temp,'maps',body,'planet.json'));
  }
  const original=join(temp,'legacy','packages','signal-relay'),newDir=join(temp,'legacy','packages','test-relay');
  cpSync(original,newDir,{recursive:true});
  const change=p=>{
   const file=join(newDir,p),data=readFileSync(file,'utf8').replaceAll('signal-relay','test-relay');
   writeFileSync(file,data);
  };
  for(const p of ['manifest.json','world.json','actors.json','rules.json','briefing.json','events.json','news.json','locales/en.json','locales/zh-CN.json'])change(p);
  const fresh=loadScenarioPackages(temp);
  assert.equal(fresh.packages.length,5);assert.ok(fresh.worlds['test-relay-solo']);
  const manifest=JSON.parse(readFileSync(join(newDir,'manifest.json'),'utf8'));
  manifest.files.world='../world.json';
  writeFileSync(join(newDir,'manifest.json'),JSON.stringify(manifest));
  assert.throws(()=>loadScenarioPackages(temp),/Scenario package test-relay: Invalid package JSON path/);
  manifest.files.world='world.json';manifest.variants[0].id='earth';
  writeFileSync(join(newDir,'manifest.json'),JSON.stringify(manifest));
  assert.throws(()=>loadScenarioPackages(temp),/Invalid or duplicate preset/);
 }finally{rmSync(temp,{recursive:true,force:true})}
});
