import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,copyFileSync,chmodSync,mkdirSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {LocalSession} from '../packages/local/session.mjs';
import {VeraJobs} from '../packages/local/vera-jobs.mjs';
import {spawnIniV2,interpretOfflineResult,supportsRequest,versionReport} from '../packages/adapters/vera20k/index.mjs';
import {createLocalServer} from '../apps/server/server.mjs';
const packageDir=fileURLToPath(new URL('../content/packages/',import.meta.url));
const fixtureFile=fileURLToPath(new URL('./fixtures/vera20k-045-contract-double.mjs',import.meta.url));
const c='30000000-0000-4000-8000-000000000001',u='30000000-0000-4000-8000-000000000002';
const skip=process.platform==='win32'?'POSIX executable contract double; real Windows acceptance separate':false;
const report=(result,exit_code,frames=42)=>({result,exit_code,mode:'single',match_id:null,source_index:null,frames,duration_seconds:frames?2:0});
const until=async(fn)=>{for(let i=0;i<300;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,25))}throw Error('Timed out waiting for job')};
function fixture(t,kind='won'){
 const dir=mkdtempSync(join(tmpdir(),'owdt-vera-v2-')),dataDir=join(dir,'data'),retail=join(dir,'Retail 数据');
 mkdirSync(retail);const exe=join(dir,'vera20k');copyFileSync(fixtureFile,exe);chmodSync(exe,0o700);
 writeFileSync(join(retail,'fixture-outcome.txt'),kind);
 const settings={vera20kPath:exe,ra2Path:retail},options={dataDir,packageDir};
 const s=new LocalSession(options),jobs=new VeraJobs({dataDir,session:s});
 t.after(async()=>{await jobs.shutdown();rmSync(dir,{recursive:true,force:true})});
 s.createUser({id:u,name:'Trainee',callsign:'Black Crab'});
 const initial=s.create({id:c,userId:u,name:'Training',packageId:'tutorial'});
 jobs.configure(settings);
 const claim=(battleId='b')=>jobs.claim({campaignId:c,id:'claim-'+battleId,battleId,missionId:'training-strike'});
 const start=(battleId='b')=>jobs.start({campaignId:c,battleId});
 const view=()=>jobs.view(s.view(c));
 const done=async()=>until(()=>{const v=view();return !v.vera.job?.live?v:null});
 const saved=()=>JSON.parse(readFileSync(join(dataDir,'campaigns',c+'.json'),'utf8')).state;
 return {dir,dataDir,retail,settings,options,s,jobs,initial,claim,start,view,done,saved,journal:b=>join(dataDir,'vera20k-battles',c,b,'job.json')}
}
test('launch contract accepts self-consistent 0.4.5+ builds and rejects stale or malformed identities',()=>{
 const identity=(version,network_build)=>({version:version+':'+network_build,build_identity:{package_version:version,network_build}});
 for(const v of ['0.4.5','0.4.8','0.5.0','1.0.0']){
  const id='a'.repeat(64),value=v+':'+id;
  assert.equal(versionReport(identity(v,id)),value);
  const ini=spawnIniV2({version:value,rulesDigest:'b'.repeat(64),mapDigest:'c'.repeat(64),seed:1,slots:{human:0,ai:8,humanColor:2,aiColor:1}});
  assert.match(ini,new RegExp('^ExpectedVersion='+value.replace(/\./g,'\\.')+'$','m'));
 }
 for(const r of [identity('0.4.4','a'.repeat(64)),identity('0.4.8','x'.repeat(64)),identity('0.4.8','a'.repeat(63)),{version:'0.4.8:'+'a'.repeat(64),build_identity:{package_version:'0.4.5',network_build:'a'.repeat(64)}},{version:'0.4.8:'+'a'.repeat(64),build_identity:{package_version:'0.4.8'}},null])
  assert.throws(()=>versionReport(r));
 assert.throws(()=>spawnIniV2({version:'0.4.4:'+'a'.repeat(64),rulesDigest:'b'.repeat(64),mapDigest:'c'.repeat(64),seed:1,slots:{human:0,ai:8,humanColor:2,aiColor:1}}));
 assert.throws(()=>spawnIniV2({version:'0.4.8:'+'a'.repeat(63),rulesDigest:'b'.repeat(64),mapDigest:'c'.repeat(64),seed:1,slots:{human:0,ai:8,humanColor:2,aiColor:1}}));
});
test('source-compatible signed seeds, required spawn flag and strict offline exit/result mapping',()=>{
 const ini=spawnIniV2({version:'0.4.5:'+'a'.repeat(64),rulesDigest:'b'.repeat(64),mapDigest:'c'.repeat(64),seed:0xffffffff,slots:{human:0,ai:8,humanColor:2,aiColor:1}});
 assert.match(ini,/^Seed=-1$/m);assert.match(ini,/^SpecialHouseIsAlly=No$/m);
 for(const [r,code,out] of [['won',10,'win'],['lost',11,'loss'],['draw',12,'draw'],['quit',0,'loss'],['disconnected',13,'loss'],['failed',1,'loss']])assert.equal(interpretOfflineResult(report(r,code),code).outcome,out);
 assert.equal(interpretOfflineResult(report('failed',1,0),1).outcome,null);
 assert.equal(interpretOfflineResult(report('quit',0,0),0).outcome,'loss');
 assert.throws(()=>interpretOfflineResult(report('won',10),0));
 assert.throws(()=>interpretOfflineResult({...report('won',10),mode:'direct'},10));
 assert.throws(()=>interpretOfflineResult({...report('won',10),watch:true},10))
});
test('real process contract: issued and running autosaves precede one validated win; restart preserves tutorial progress',{skip},async t=>{
 const f=fixture(t,'hold');
 const probe=await f.jobs.probe();assert.match(probe.version,/^0\.4\.5:/);
 assert.deepEqual(f.view().vera.missionIds,['training-strike']);
 f.claim();assert.equal(f.saved().war.battles.b.status,'issued');
 f.start();f.start(); // no duplicate process
 await until(()=>f.view().vera.job?.phase==='running');
 assert.equal(f.saved().war.battles.b.status,'running');
 assert.equal(f.saved().tick,0);
 assert.throws(()=>f.s.action({campaignId:c,id:'skip',type:'world.wait',args:{}}),e=>e.code==='CONFLICT');
 assert.throws(()=>f.s.action({campaignId:c,id:'forge',type:'local.mock_result',args:{battleId:'b',outcome:'win'}}));
 assert.throws(()=>f.s.action({campaignId:c,id:'abort',type:'battle.abort',args:{battleId:'b',reason:'error'}}));
 assert.throws(()=>f.jobs.recover({campaignId:c,battleId:'b',confirmClosed:true}));
 writeFileSync(join(f.retail,'release.txt'),'release');
 const v=await f.done();assert.equal(v.tutorial.step,2);assert.equal(v.view.tick,1);
 assert.equal(v.view.commander.funds,f.initial.view.commander.funds+120);
 assert.equal(v.view.personalBattles.find(x=>x.battleId==='b').source,'external');
 assert.equal(v.vera.lastResult.result.outcome,'win');
 assert.equal(JSON.parse(readFileSync(f.journal('b'),'utf8')).phase,'done');
 const next=new LocalSession(f.options);assert.deepEqual(next.load(c),f.s.view(c));
 assert.throws(()=>f.start());
});
for(const [kind,outcome,tick] of [['quit','loss',1],['failed',null,0],['probe-error',null,0],['missing','loss',1],['mismatch','loss',1]]){
 test(`external ${kind}: exactly the required settlement / no-result behavior`,{skip},async t=>{
  const f=fixture(t,kind);f.claim();f.start();const v=await f.done();
  assert.equal(v.view.tick,tick);assert.equal(v.tutorial.step,1);
  const b=f.saved().war.battles.b;assert.equal(b.status,outcome?'settled':'error');
  assert.equal(b.settlement?.outcome??null,outcome);
  assert.equal(v.vera.lastResult.result.outcome,outcome);
  assert.equal(v.view.commander.funds,f.initial.view.commander.funds+(outcome?20:0));
  assert.equal(v.view.activeBattles.length,0);
  const before=f.saved();f.jobs.recover({campaignId:c,battleId:'b',confirmClosed:true});assert.deepEqual(f.saved(),before)
 })
}
test('durable validated result survives interruption before settlement, then replays exactly once',{skip},async t=>{
 const f=fixture(t,'won');f.claim();
 const real=f.s.externalResolve.bind(f.s);
 f.s.externalResolve=()=>{throw Error('injected settlement persistence interruption')};
 f.start();const pending=await f.done();
 assert.equal(pending.vera.job.phase,'decided');assert.equal(pending.vera.job.result.outcome,'win');
 assert.equal(f.saved().war.battles.b.status,'running');assert.equal(f.saved().tick,0);
 f.s.externalResolve=real;
 const next=new LocalSession(f.options);next.load(c);
 const jobs=new VeraJobs({dataDir:f.dataDir,session:next});
 const v=jobs.recover({campaignId:c,battleId:'b',confirmClosed:true});
 assert.equal(v.view.tick,1);assert.equal(v.tutorial.step,2);
 assert.equal(jobs.recover({campaignId:c,battleId:'b',confirmClosed:true}).view.tick,1);
 assert.equal(v.view.commander.funds,f.initial.view.commander.funds+120)
});
test('restart recovery without verified receipt forfeits running battle; unstarted cancellation does not settle',{skip},t=>{
 const f=fixture(t);f.claim('unstarted');
 let v=f.jobs.recover({campaignId:c,battleId:'unstarted',confirmClosed:true});
 assert.equal(v.view.tick,0);assert.equal(f.saved().war.battles.unstarted.status,'error');
 f.claim('interrupted');const b=f.s.externalBattle(c,'interrupted');
 f.s.externalStart(c,b.id,b.requestDigest);
 const next=new LocalSession(f.options);next.load(c);
 const jobs=new VeraJobs({dataDir:f.dataDir,session:next});
 assert.throws(()=>jobs.recover({campaignId:c,battleId:b.id,confirmClosed:false}));
 v=jobs.recover({campaignId:c,battleId:b.id,confirmClosed:true});
 assert.equal(v.view.tick,1);assert.equal(v.view.personalBattles.find(x=>x.battleId===b.id).outcome,'loss');
 assert.equal(v.tutorial.step,1);
 assert.equal(jobs.recover({campaignId:c,battleId:b.id,confirmClosed:true}).view.tick,1)
});
test('orderly server shutdown of started process persists loss and releases battle',{skip},async t=>{
 const f=fixture(t,'hold');f.claim();f.start();await until(()=>f.view().vera.job?.phase==='running');
 await f.jobs.shutdown();
 const v=f.s.view(c);assert.equal(v.view.tick,1);assert.equal(f.saved().war.battles.b.settlement.outcome,'loss');
 assert.deepEqual(new LocalSession(f.options).load(c),v)
});
test('local Mock forfeit after start is loss; issued cancellation releases gear without progression',t=>{
 const f=fixture(t),act=(id,type,args)=>f.s.action({campaignId:c,id,type,args});
 act('claim-a','battle.claim',{battleId:'a',missionId:'training-strike',source:'mock',teammates:[],mcvId:'red-mcv'});
 let v=act('abort-a','battle.abort',{battleId:'a',reason:'canceled'});
 assert.equal(v.view.tick,0);assert.equal(v.view.commander.stock['red-mcv'],2);
 act('claim-b','battle.claim',{battleId:'b',missionId:'training-strike',source:'mock',teammates:[],mcvId:'red-mcv'});
 act('start-b','local.mock_start',{battleId:'b'});
 v=act('abort-b','battle.abort',{battleId:'b',reason:'canceled'});
 assert.equal(v.view.tick,1);assert.equal(v.view.commander.stock['red-mcv'],1);assert.equal(v.view.personalBattles[0].outcome,'loss');
 assert.deepEqual(act('abort-b','battle.abort',{battleId:'b',reason:'canceled'}).view,v.view)
});
test('HTTP boundary only accepts local configured paths and launch controls, not browser battle results',{skip},async t=>{
 const dir=mkdtempSync(join(tmpdir(),'owdt-vera-http-v2-')),retail=join(dir,'Retail'),dataDir=join(dir,'data');
 mkdirSync(retail);const exe=join(dir,'vera20k');copyFileSync(fixtureFile,exe);chmodSync(exe,0o700);
 writeFileSync(join(retail,'fixture-outcome.txt'),'quit');
 const server=createLocalServer({dataDir,packageDir});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 t.after(async()=>{await server.shutdownVera();await new Promise(r=>server.close(r));rmSync(dir,{recursive:true,force:true})});
 const url='http://127.0.0.1:'+server.address().port,html=await(await fetch(url)).text();
 const headers={'X-OWDT-Token':html.match(/name="owdt-token" content="([a-f0-9]+)"/)[1],'Content-Type':'application/json'};
 const post=(p,b)=>fetch(url+p,{method:'POST',headers,body:JSON.stringify(b)});
 assert.equal((await fetch(url+'/api/vera/settings')).status,403);
 assert.equal((await post('/api/vera/settings',{vera20kPath:'relative',ra2Path:retail})).status,400);
 assert.equal((await post('/api/vera/settings',{vera20kPath:exe,ra2Path:retail})).status,200);
 assert.equal((await post('/api/vera/probe',{})).status,200);
 await post('/api/users',{id:u,name:'Trainee',callsign:'Black Crab'});
 await post('/api/campaigns',{id:c,userId:u,name:'HTTP training',packageId:'tutorial'});
 const claim={campaignId:c,id:'claim-http',battleId:'http',missionId:'training-strike'};
 assert.equal((await post('/api/vera/claim',{...claim,exe:'/other'})).status,400);
 assert.equal((await post('/api/vera/claim',claim)).status,200);
 assert.equal((await post('/api/vera/recover',{campaignId:c,battleId:'http',confirmClosed:true,outcome:'win'})).status,400);
 assert.equal((await post('/api/vera/start',{campaignId:c,battleId:'http'})).status,200);
 let v;
 for(let i=0;i<300;i++){v=await(await fetch(url+'/api/view?campaignId='+c,{headers})).json();if(!v.vera.job?.live)break;await new Promise(r=>setTimeout(r,25))}
 assert.equal(v.view.tick,1);assert.equal(v.vera.lastResult.result.outcome,'loss');
 assert.equal(v.view.activeBattles.length,0);assert.equal(v.tutorial.step,1)
});
