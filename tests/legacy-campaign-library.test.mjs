
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {CampaignEngine} from '../legacy/packages/core/engine.mjs';
import {loadScenarioPackages} from '../legacy/packages/content/scenario-packages.mjs';
import {CampaignLibrary} from '../legacy/packages/content/campaign-library.mjs';
import {createParameters,scenarioForParameters} from '../legacy/packages/content/campaign-setup.mjs';
const root=fileURLToPath(new URL('../content/',import.meta.url));
const {worlds}=loadScenarioPackages(root),w=worlds['signal-relay-solo'];
const config=(difficulty='standard',aegis=100,vanguard=100)=>({difficulty,factionStrengths:{aegis,vanguard}});
function battle(e,id,outcome='win'){
 const offer=e.dashboard('black-crab').missions[0];
 assert.ok(offer,'Expected an available mission');
 const b=e.claim('black-crab',offer.id,id);
 const result=e.settle('black-crab',b.id,{battleId:b.id,outcome,trustClass:'mock-local'});
 return {offer,b,result};
}
test('named campaigns: isolated saves, original settings on load, read-only history and legacy compatibility',()=>{
 const dir=mkdtempSync(join(tmpdir(),'owdt-saves-'));
 try{
  const lib=new CampaignLibrary(dir,worlds);
  const a=lib.create('signal-relay-solo','Standard relay',config());
  const b=lib.create('signal-relay-solo','Reinforced enemy',config('hard',100,200));
  assert.notEqual(a.id,b.id);
  assert.equal(lib.list().length,2);
  const A=battle(a.engine,'standard-win'),B=battle(b.engine,'hard-win');
  assert.equal(A.result.contribution,10);
  assert.equal(B.result.contribution,3); // round(5 * 100 / 200)
  assert.equal(B.offer.contributionMultiplier,B.b.configSnapshot.contributionMultiplier);
  assert.equal(B.offer.contribution,B.result.contribution);
  assert.equal(A.result.reward,B.result.reward);
  assert.equal(a.engine.state.tick,b.engine.state.tick);
  const first=readFileSync(lib.file(a.id));
  const history=lib.history(a.id,{limit:1});
  assert.equal(history.summary.battles,1);
  assert.ok(history.next>0);
  assert.ok(lib.history(a.id,{before:history.next}).events.every(e=>e.sequence<history.next));
  assert.deepEqual(readFileSync(lib.file(a.id)),first);
  const reopened=lib.instantiate(lib.read(b.id));
  assert.deepEqual(reopened.parameters,b.parameters);
  assert.deepEqual(reopened.engine.state,b.engine.state);
  assert.equal(battle(reopened.engine,'second-hard-win').result.contribution,3);
  assert.deepEqual(readFileSync(lib.file(a.id)),first);
  assert.throws(()=>lib.create('signal-relay-solo','Invalid',config('hard',100,300)),/strength/);
  assert.throws(()=>lib.read('../outside'),/Unknown save/);
  assert.throws(()=>lib.create('earth-coop','Not solo',config()),/offline/);
  const legacy=new CampaignEngine({map:w.map,scenario:w.scenario});
  battle(legacy,'legacy-win');
  writeFileSync(lib.legacyFile('signal-relay-solo'),JSON.stringify(legacy.state));
  const migrated=lib.instantiate(lib.read('legacy:signal-relay-solo'));
  assert.deepEqual(migrated.engine.state,legacy.state);
  assert.equal(migrated.parameters,null);
  assert.equal(lib.list().length,3);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
test('relative strength scales only rule pressure and effective contribution, not operator adjustments',()=>{
 const p=createParameters(w,config('easy',150,75)),scenario=scenarioForParameters(w,p);
 const e=new CampaignEngine({map:w.map,scenario});
 assert.equal(e.dashboard('black-crab').missions[0].contribution,30);
 const a=battle(e,'easy-attack');
 assert.equal(a.result.contribution,30);assert.equal(a.result.appliedContestDelta,30);
 assert.equal(e.state.flags.phase,2);
 const r=Object.values(e.state.regions).find(x=>x.contest?.id==='front-reserve');
 assert.ok(r);
 const before=r.contest.progress;
 e.command({commandId:'operator-adjust',type:'contest.adjust',args:{regionId:r.regionId,contestId:'front-reserve',delta:3}},'local-owner');
 assert.equal(e.state.regions[r.regionId].contest.progress,before+3);
 // On tick 2 scripted attacker pressure 2 * 75 / 150 = 1.
 const base=e.state.regions[r.regionId].contest.progress;
 battle(e,'defense-loss','loss');
 assert.equal(e.state.tick,2);
 assert.equal(e.state.regions[r.regionId].contest.progress,base+1);
});
test('short scenario deadline matches mission expiration, including a weak losing campaign',()=>{
 const p=createParameters(w,config('hard',50,200));
 const e=new CampaignEngine({map:w.map,scenario:scenarioForParameters(w,p)});
 for(let i=0;i<24;i++)battle(e,'loss-'+i,'loss');
 assert.equal(e.state.tick,24);assert.equal(e.state.flags.phase,2);
 assert.ok(e.dashboard('black-crab').missions.some(m=>m.id==='reserve-aegis'));
 for(let i=0;i<24&&e.state.status==='active';i++)battle(e,'reserve-loss-'+i,'loss');
 assert.equal(e.state.status,'finished');
});
