
import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {CampaignEngine} from '../legacy/packages/core/engine.mjs';
import {virtualOutcome} from '../legacy/packages/core/forces.mjs';
import {loadScenarioPackages} from '../legacy/packages/content/scenario-packages.mjs';
import {createParameters,scenarioForParameters,worldForSavedRevision} from '../legacy/packages/content/campaign-setup.mjs';
import {CampaignLibrary} from '../legacy/packages/content/campaign-library.mjs';
const lib=loadScenarioPackages(fileURLToPath(new URL('../content/',import.meta.url)));
const w=lib.worlds['yr-solo'];
const params={difficulty:'standard',factionStrengths:{allied:100,soviet:100,yuri:100}};
const scenario=scenarioForParameters(w,createParameters(w,params));
const clock=()=>1700000000000;
const make=(saved=null,persist=()=>{})=>new CampaignEngine({map:w.map,scenario,saved,clock,persist});
const command=(e,commandId,type,args,role='local-owner')=>e.command({commandId,type,args},role);
function human(e,i,outcome='win'){
 const m=e.dashboard('black-crab').missions[0],b=e.claim('black-crab',m.id,'forces-human-'+i);
 return [b,e.settle('black-crab',b.id,{battleId:b.id,outcome,trustClass:'mock-local'})];
}
const simulated=e=>Object.values(e.state.battles).filter(b=>b.settlement?.trustClass==='simulated');
test('force module validates symmetric complete relation pairs, command membership and virtual assignments',()=>{
 for(const mutate of [
  s=>s.forces.relations.pop(),
  s=>s.forces.relations[0].status='alliance',
  s=>s.forces.commands[0].memberIds.push('iron-wolf'),
  s=>s.forces.simulation.assignments[0].offerIds=['defend-command'],
  s=>s.forces.simulation.assignments[0].actorId='black-crab',
  s=>s.forces.simulation.maxActionsPerTick=100
 ]){
  const bad=structuredClone(scenario);mutate(bad);
  assert.throws(()=>new CampaignEngine({map:w.map,scenario:bad}));
 }
});
test('nonhostile factions cannot open a contest; ceasefire requires explicit front resolution',()=>{
 const e=make();
 const allied=Object.values(e.state.regions).find(r=>r.ownerFactionId==='allied'&&!r.contest);
 assert.throws(()=>command(e,'forbidden-war','contest.open',{regionId:allied.regionId,contestId:'bad-war',attackerFactionId:'soviet',target:10}),/Invalid contest/);
 assert.throws(()=>command(e,'bad-ceasefire','faction.set_relation',{a:'allied',b:'yuri',status:'ceasefire'}),/Resolve active contests/);
 assert.equal(e.state.forces.relations['allied:yuri'],'hostile');
 for(let i=0;i<3;i++)human(e,i);
 assert.equal(e.state.forces.relations['allied:soviet'],'cooperative');
 assert.equal(e.state.events.filter(x=>x.type==='faction.relation_changed').length,1);
 assert.ok(e.activity({type:'faction.relation_changed'}).items.length===1);
 assert.equal(e.dashboard('black-crab').forces.relations.find(r=>r.b==='soviet').status,'cooperative');
});
test('human actions advance one cycle and at most four virtual actors settle once in the same transaction',()=>{
 const e=make();
 const [b,r]=human(e,0);
 assert.equal(e.state.tick,1);assert.equal(simulated(e).length,4);
 assert.equal(r.contributionMultiplier,10);
 assert.ok(simulated(e).every(b=>b.settlement.actorKind==='virtual'&&b.settlement.contributionMultiplier===1&&b.settlement.tick===1));
 assert.equal(e.state.players['black-crab'].stats.wins,1);
 const saved=structuredClone(e.state);
 assert.deepEqual(e.settle('black-crab',b.id,{battleId:b.id,outcome:'win',trustClass:'mock-local'}),r);
 assert.deepEqual(e.state,saved);
 const restored=make(structuredClone(saved));
 human(e,1);human(restored,1);
 const projection=x=>simulated(x).map(b=>[b.playerId,b.offerId,b.settlement.tick,b.settlement.outcome,b.settlement.appliedContestDelta]);
 assert.deepEqual(projection(e),projection(restored));
 assert.equal(restored.state.tick,2);
 assert.equal(restored.state.forces.lastSimulationTick,2);
 assert.ok(restored.dashboard('black-crab').forces.roster.every(a=>a.stats.wins+a.stats.losses+a.stats.draws<=2));
});
test('pause stops implicit virtual cycles; explicit manual advance remains possible',()=>{
 const e=make();command(e,'pause','world.pause',{});
 human(e,0);assert.equal(e.state.tick,0);assert.equal(simulated(e).length,0);
 command(e,'step','world.advance',{ticks:1});
 assert.equal(e.state.tick,1);assert.equal(simulated(e).length,4);
 command(e,'step','world.advance',{ticks:1});
 assert.equal(e.state.tick,1);assert.equal(simulated(e).length,4);
});
test('virtual outcome is stable and increasing own strength never reduces wins in a fixed sample',()=>{
 let weak=0,strong=0,drawWeak=0,drawStrong=0;
 for(let i=0;i<1000;i++){
  const a=virtualOutcome('campaign',i,'actor','offer',50,200),b=virtualOutcome('campaign',i,'actor','offer',200,50);
  weak+=a==='win';strong+=b==='win';drawWeak+=a==='draw';drawStrong+=b==='draw';
  if(a==='win')assert.equal(b,'win');
 }
 assert.ok(strong>weak);assert.equal(drawWeak,drawStrong);
});
test('simulation changes real control using existing settlement; no hidden writes on persist failure',()=>{
 // Select a deterministic campaign seed giving the first Soviet actor a
 // win, then place the real authored front one point from its threshold.
 const e=make();
 const soviet=w.scenario.forces.simulation.assignments[0];
 let seed='seed-0';for(let i=0;virtualOutcome(seed,1,soviet.actorId,'eastern-offensive',100,100)!=='win';i++)seed='seed-'+(i+1);
 const snapshot=structuredClone(e.state);snapshot.campaignId=seed;
 const front=Object.values(snapshot.regions).find(r=>r.contest?.id==='eastern-relay');
 front.contest.progress=front.contest.target-1;
 const next=make(snapshot);human(next,0);
 assert.equal(next.state.regions[front.regionId].ownerFactionId,'soviet');
 assert.equal(next.state.regions[front.regionId].contest,null);
 assert.ok(next.state.events.some(e=>e.type==='region.captured'&&e.payload.regionId===front.regionId));
 assert.equal(simulated(next).length,1);
 const bad=make(structuredClone(e.state),()=>{throw Error('disk error')});
 const before=structuredClone(bad.state);
 assert.throws(()=>command(bad,'no-save','world.pause',{}),/disk error/);
 assert.deepEqual(bad.state,before);
});
test('exact YR v1.0.0 revision remains loadable and never acquires virtual actors or new rules',()=>{
 const previous=worldForSavedRevision(w,{scenarioId:w.scenario.id,scenarioVersion:'1.0.0',mapVersion:w.map.version});
 assert.ok(previous);assert.equal(previous.scenario.forces,undefined);
 const prior=new CampaignEngine({map:w.map,scenario:scenarioForParameters(previous,createParameters(previous,params)),clock});
 human(prior,0);
 const dir=mkdtempSync(join(tmpdir(),'owdt-previous-'));
 try{
  const library=new CampaignLibrary(dir,lib.worlds),id='11111111-1111-4111-8111-111111111111';
  const envelope={schemaVersion:1,id,presetId:'yr-solo',name:'Original YR',parameters:createParameters(previous,params),packageVersion:'0.1.0',createdAt:'2025-01-01T00:00:00Z',updatedAt:'2025-01-01T00:00:00Z',state:prior.state};
  writeFileSync(library.file(id),JSON.stringify(envelope));
  assert.equal(library.list()[0].compatible,true);
  const loaded=library.instantiate(library.read(id));
  assert.deepEqual(loaded.engine.state,prior.state);
  human(loaded.engine,1);human(loaded.engine,2);
  assert.equal(loaded.engine.state.scenarioVersion,'1.0.0');assert.equal(loaded.engine.state.forces,undefined);
  assert.equal(loaded.engine.state.players['iron-wolf'],undefined);
  assert.equal(simulated(loaded.engine).length,0);
  assert.equal(library.history(id).summary.simulatedBattles,0);
  assert.equal(library.create('yr-solo','New YR',params).engine.state.scenarioVersion,'1.1.0');
 }finally{rmSync(dir,{recursive:true,force:true})}
});
