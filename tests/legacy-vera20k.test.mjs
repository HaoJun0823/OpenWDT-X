
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,copyFile,chmod,mkdir,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {probeInstallation,prepareBattle,executePrepared,interpretResult,randomSed,spawnIni} from '../legacy/packages/adapters/vera20k/index.mjs';
import {CampaignEngine} from '../legacy/packages/core/engine.mjs';
const fixture=fileURLToPath(new URL('./fixtures/vera20k-contract-double.mjs',import.meta.url));
test('VERA documented result codes: only won/lost/draw settle',()=>{
 for(const [result,exit_code,outcome] of [['won',10,'win'],['lost',11,'loss'],['draw',12,'draw'],['quit',0,null],['failed',1,null],['disconnected',13,null]]){
  const report={result,exit_code,mode:'single',frames:10,duration_seconds:1};
  assert.equal(interpretResult(report,exit_code).outcome,outcome);
  assert.throws(()=>interpretResult(report,99),/mismatch/);
  assert.throws(()=>interpretResult({...report,watch:true},exit_code),/identity/);
  assert.throws(()=>interpretResult({...report,mode:'relay'},exit_code),/transport/);
 }
 assert.throws(()=>interpretResult({},0),/result/);
 assert.match(randomSed(65537),/Seed=1\n/);
});
test('executable contract double: probe, deterministic map, isolated spawn, valid and abnormal reports',{skip:process.platform==='win32',timeout:15000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'owdt-vera-'));
 try{
  const exe=join(dir,'vera20k'),ra2=join(dir,'retail');await mkdir(ra2);await copyFile(fixture,exe);await chmod(exe,0o755);
  const settings={vera20kPath:exe,ra2Path:ra2};
  const report=await probeInstallation(settings,join(dir,'probe'));
  assert.ok(report.version.startsWith('0.4.4:'));assert.equal(report.generateMap,true);
  const battle={id:'test-battle',adapterId:'vera20k',seed:65537};
  let first=null;
  for(const kind of ['won','lost','draw','quit','failed','disconnected','mismatch','missing']){
   await writeFile(join(ra2,'fixture-outcome.txt'),kind);
   const work=join(dir,kind),prepared=await prepareBattle(settings,battle,work);
   if(first===null)first=prepared.manifest.mapDigest;else assert.equal(prepared.manifest.mapDigest,first);
   assert.match(await readFile(join(work,'spawn.ini'),'utf8'),/GameMode=1/);
   if(kind==='mismatch'||kind==='missing')await assert.rejects(executePrepared(prepared,{timeout:5000}));
   else{
    const result=await executePrepared(prepared,{timeout:5000});
    assert.equal(result.status,kind);
    assert.equal(result.outcome,{won:'win',lost:'loss',draw:'draw'}[kind]??null);
   }
   await assert.rejects(prepareBattle(settings,battle,work),/EEXIST/);
  }
 }finally{await rm(dir,{recursive:true,force:true})}
});
test('core: server-selected VERA backend is immutable and cannot be settled as mock',async()=>{
 const read=async p=>JSON.parse(await readFile(new URL('../'+p,import.meta.url),'utf8'));
 const map=await read('content/maps/earth/planet.json'),scenario=await read('content/legacy/scenarios/operation-zero.json');
 const engine=new CampaignEngine({map,scenario});
 const b=engine.claim('black-crab','east-aegis','real-claim','vera20k');
 assert.equal(b.adapterId,'vera20k');assert.equal(engine.claim('black-crab','east-aegis','real-claim').adapterId,'vera20k');
 assert.throws(()=>engine.settle('black-crab',b.id,{battleId:b.id,outcome:'win',trustClass:'mock-local'}),/adapter/);
 const r={battleId:b.id,outcome:'win',trustClass:'vera20k-local',frames:42,durationSeconds:2};
 const result=engine.settleVera('black-crab',b.id,r);
 assert.equal(result.contribution,10);assert.equal(result.reward,120);
 assert.deepEqual(engine.settleVera('black-crab',b.id,r),result);
 assert.equal(engine.state.players['black-crab'].stats.wins,1);
 const b2=engine.claim('black-crab','east-aegis','mock-claim');
 assert.throws(()=>engine.settleVera('black-crab',b2.id,{...r,battleId:b2.id}),/adapter/);
});
