import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,cpSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {LocalSession,readLocalCatalog} from '../packages/local-v2/session.mjs';
import {visibleHistory,reviewPage,campaignReport} from '../packages/local-v2/review.mjs';
import {createLocalServer} from '../apps/server-v2/server.mjs';
import {WorldKernel} from '../packages/core/v2/index.mjs';

const packageDir=fileURLToPath(new URL('../content/v2-packages/',import.meta.url));
const ids=['26000000-0000-4000-8000-000000000101','26000000-0000-4000-8000-000000000102','26000000-0000-4000-8000-000000000103'];
function fixture(t,modify=null){
 const dir=mkdtempSync(join(tmpdir(),'owdt-review-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 let packages=packageDir;
 if(modify){packages=join(dir,'packages');cpSync(packageDir,packages,{recursive:true});modify(join(packages,'frontier-lab'))}
 const options={dataDir:join(dir,'data'),packageDir:packages},s=new LocalSession(options);
 const userId=ids[2];s.createUser({id:userId,name:'Review Commander',callsign:'Review Signal'});
 let n=0;
 const create=(id=ids[0],packageId='frontier-lab',launch)=>s.create({id,userId,packageId,name:'Review '+id.slice(-3),...(launch?{launch}:{})});
 const act=(campaignId,type,args={},id='cmd-'+(++n))=>s.action({campaignId,type,args,id});
 const file=id=>join(options.dataDir,'campaigns',id+'.json');
 const fight=(id,missionId,outcome='win')=>{const battleId='battle-'+(++n);act(id,'battle.claim',{battleId,missionId,source:'mock',teammates:[]});act(id,'local.mock_start',{battleId});return act(id,'local.mock_result',{battleId,outcome})};
 return {s,create,act,file,fight,options}
}
const code=c=>e=>e.code===c;
test('read-only review of inactive save does not switch or disrupt active issued deployment',t=>{
 const f=fixture(t),a=f.create(ids[0]);f.act(ids[0],'region.occupy',{regionId:'zone-i'});
 f.create(ids[1]);f.act(ids[1],'battle.claim',{battleId:'held',missionId:'attack-c',source:'mock',teammates:[]});
 const aBytes=readFileSync(f.file(ids[0])),bBytes=readFileSync(f.file(ids[1])),before=f.s.view(ids[1]);
 const r=f.s.review(ids[0]);
 assert.equal(r.save.id,ids[0]);assert.equal(r.report.tick,1);
 assert.ok(r.history.items.some(e=>e.payload.regionId==='zone-i'));
 assert.equal(f.s.library().activeId,ids[1]);assert.deepEqual(f.s.view(ids[1]),before);
 assert.deepEqual(readFileSync(f.file(ids[0])),aBytes);assert.deepEqual(readFileSync(f.file(ids[1])),bBytes);
 assert.throws(()=>f.s.action({campaignId:ids[0],id:'forged',type:'world.wait',args:{}}),code('CONFLICT'));
 assert.equal(a.view.tick,0)
});
test('review after restart does not activate campaign or change save bytes',t=>{
 const f=fixture(t);f.create();f.fight(ids[0],'attack-c');const before=readFileSync(f.file(ids[0]));
 const s=new LocalSession(f.options),r=s.review(ids[0]);
 assert.equal(s.library().activeId,null);assert.equal(r.report.personal.settled,1);assert.equal(r.report.personal.win,1);
 assert.deepEqual(readFileSync(f.file(ids[0])),before);assert.equal(r.report.personal.absoluteWP,10)
});
test('personal and proxy settlements remain distinct; aborted deployment is not a defeat',t=>{
 const f=fixture(t);f.create();f.act(ids[0],'proxy.enqueue',{orderId:'proxy',botId:'deputy',missionId:'attack-c'});f.act(ids[0],'world.wait');
 f.fight(ids[0],'attack-c','loss');
 f.act(ids[0],'battle.claim',{battleId:'abort',missionId:'attack-c',source:'mock',teammates:[]});f.act(ids[0],'battle.abort',{battleId:'abort',reason:'canceled'});
 const r=f.s.review(ids[0]).report;
 assert.equal(r.personal.settled,1);assert.equal(r.personal.loss,1);assert.equal(r.proxy.settled,1);
 assert.equal(r.activeDeployments,0);assert.equal(r.personal.win,0);
 assert.equal(r.proxy.win+r.proxy.loss+r.proxy.draw,1)
});
test('reports distinguish stale observations, unknown ownership, and authoritative outcomes',()=>{
 const r=campaignReport({tick:12,revision:13,status:'active',outcome:null,commander:{id:'pilot',name:'A',callsign:'A',status:'out',rankId:'field',experience:6,funds:20,factionId:null,proxies:[]},regions:[
  {regionId:'hidden',level:0,ownerFactionId:'never-export'},
  {regionId:'old',level:1,ownerFactionId:'blue',stale:true,observedAt:9},
  {regionId:'empty',level:1,ownerFactionId:null,stale:false,observedAt:12}],
  personalBattles:[{actorId:'pilot',outcome:'win',appliedWP:0,worldApplied:false,captured:false}],
  activeBattles:[],policy:{soloMultiplier:10}},{objectives:['hidden','old','empty']});
 assert.deepEqual(r.objectives[0],{regionId:'hidden',intel:'unknown'});
 assert.equal(r.objectives[1].intel,'stale');assert.equal(r.objectives[2].ownerFactionId,null);
 assert.equal(r.campaignStatus,'active');assert.equal(r.commander.status,'out');assert.equal(r.outcome,null);
 assert.equal(r.personal.win,1);assert.equal(r.personal.withoutWorldEffect,1)
});
test('newest-first paging traverses 530 sparse authorized events without loss or duplicates',()=>{
 const rows=Array.from({length:530},(_,i)=>({sequence:3*i+2,tick:i,type:i%2?'actor.promoted':'region.owner_changed',payload:{regionId:'E-'+i}}));
 const fake={playerHistory(_, {after,limit}){const result=rows.filter(r=>r.sequence>after);return {items:result.slice(0,limit),next:result.length>limit?result[limit-1].sequence:null}}};
 const all=visibleHistory(fake,'pilot');assert.equal(all.length,530);
 let before=null,got=[];
 do{const page=reviewPage(all,{before,limit:40});got.push(...page.items.map(e=>e.sequence));before=page.nextBefore}while(before!==null);
 assert.deepEqual(got,rows.map(e=>e.sequence).reverse());assert.equal(new Set(got).size,530);
 assert.equal(reviewPage(all,{limit:6}).items[0].sequence,rows.at(-1).sequence);
 assert.equal(reviewPage(all,{category:'territory',search:'E-528'}).items[0].sequence,rows[528].sequence);
 assert.equal(reviewPage(all,{search:'not present'}).total,0)
});
test('real hidden enemy history is not searchable in the read-only journal',t=>{
 const f=fixture(t),p=readLocalCatalog(packageDir).packages.get('frontier-lab'),k=new WorldKernel({...p,campaignId:ids[0]});
 k.dispatch({id:'hidden-change',type:'region.set_owner',args:{regionId:'zone-e',factionId:'red-puppet',reason:'test'}},{kind:'operator'});
 const raw=k.snapshot().history.find(e=>e.type==='region.owner_changed'&&e.payload.regionId==='zone-e');
 assert.ok(raw);const rows=visibleHistory(k,'pilot');
 assert.ok(!rows.some(e=>e.sequence===raw.sequence));assert.equal(reviewPage(rows,{search:'red-puppet'}).total,0)
});
test('review validates query, campaign identity and revision and refuses stale paging',t=>{
 const f=fixture(t);f.create();const old=f.s.review(ids[0]);
 for(const q of [{limit:0},{limit:101},{before:-1},{before:0},{category:'raw'},{search:'x'.repeat(121)},{actorId:'other'}])
  assert.throws(()=>f.s.review(ids[0],q),code('INVALID_ARGUMENT'));
 assert.throws(()=>f.s.review('../other'),code('INVALID_ARGUMENT'));
 assert.throws(()=>f.s.review(ids[1]),code('NOT_FOUND'));
 f.act(ids[0],'world.wait');
 assert.throws(()=>f.s.review(ids[0],{before:2},old.report.revision),code('CONFLICT'));
 assert.equal(f.s.review(ids[0]).report.tick,1)
});
test('finished campaign report uses actual authored outcome and is stable after reload',t=>{
 const f=fixture(t);let v=f.create();
 for(let i=0;i<40&&v.view.status==='active'&&v.view.commander.status!=='out';i++){
  const m=v.view.missions.find(m=>m.target.kind==='contest'&&m.target.side==='attack'&&m.beneficiaryFactionId==='blue-one'&&v.presentation.objectives.includes(m.regionId));
  v=m?f.fight(ids[0],m.id):f.act(ids[0],'world.wait')
 }
 assert.equal(v.view.status,'finished');assert.equal(v.view.outcome,'frontier-secured');
 const r=f.s.review(ids[0]);assert.equal(r.report.campaignStatus,'finished');assert.equal(r.report.outcome,v.view.outcome);
 assert.equal(r.report.personal.settled,v.view.personalBattles.filter(b=>b.actorId==='pilot').length);
 assert.equal(r.history.items[0].sequence,v.recentHistory[0].sequence);
 const s=new LocalSession(f.options);assert.deepEqual(s.review(ids[0]),r)
});
test('incompatible save cannot be read through review endpoint',t=>{
 const f=fixture(t);f.create();
 const e=JSON.parse(readFileSync(f.file(ids[0]),'utf8'));e.state.contentDigest='0'.repeat(64);writeFileSync(f.file(ids[0]),JSON.stringify(e));
 const s=new LocalSession(f.options);assert.throws(()=>s.review(ids[0]),code('CONFLICT'))
});
test('HTTP review uses local token, rejects extra principal and supports revision pin',async t=>{
 const f=fixture(t);f.create();const server=createLocalServer(f.options);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const url='http://127.0.0.1:'+server.address().port,html=await(await fetch(url)).text();
 const headers={'X-OWDT-Token':html.match(/name="owdt-token" content="([a-f0-9]+)"/)[1]};
 const path=url+'/api/review?campaignId='+ids[0];
 assert.equal((await fetch(path)).status,403);
 const r=await(await fetch(path,{headers})).json();
 assert.equal(r.report.commander.id,'pilot');assert.equal(r.report.tick,0);
 assert.equal((await fetch(path+'&revision='+r.report.revision,{headers})).status,200);
 for(const suffix of ['&actorId=other','&limit=NaN','&limit=10&limit=20','&before=0','&category=secret'])
  assert.equal((await fetch(path+suffix,{headers})).status,400);
 assert.equal((await fetch(path+'&revision=0',{headers})).status,409);
 assert.equal((await(await fetch(url+'/api/library',{headers})).json()).activeId,null)
});

test('100-cycle extended neutral fixture preserves deterministic reloads, report and authored deadline',t=>{
 const f=fixture(t,folder=>{
  const d=join(folder,'director.json'),director=JSON.parse(readFileSync(d,'utf8'));
  // Hold BOT contest progress stable so the test reaches the deadline,
  // independently of whether individual BOTs choose attack or defense.
  director.simulation.drawBps=10000;writeFileSync(d,JSON.stringify(director));
  const r=join(folder,'rules.json'),rules=JSON.parse(readFileSync(r,'utf8'));
  const timeout=rules.find(x=>x.id==='lab-timeout');
  timeout.when.all.find(x=>x.path==='state.tick').value=100;
  writeFileSync(r,JSON.stringify(rules))
 });
 let s=f.s,v=f.create(),seq=0,previousRevision=v.view.revision;
 for(let cycle=1;cycle<=100;cycle++){
  v=s.action({campaignId:ids[0],id:'long-'+(++seq),type:'world.wait',args:{}});
  assert.equal(v.view.tick,cycle);assert.ok(v.view.revision>previousRevision);previousRevision=v.view.revision;
  if(cycle%20===0){
   const before=readFileSync(f.file(ids[0])),r=s.review(ids[0]);
   s=new LocalSession(f.options);
   assert.deepEqual(s.review(ids[0]),r);assert.deepEqual(s.load(ids[0]),v);
   assert.deepEqual(readFileSync(f.file(ids[0])),before)
  }
 }
 assert.equal(v.view.status,'finished');assert.equal(v.view.outcome,'deadline');
 const r=s.review(ids[0]);assert.equal(r.report.tick,100);assert.equal(r.report.commander.status,'normal');
 assert.equal(r.report.outcome,'deadline');assert.equal(r.history.items[0].type,'campaign.finished');
 assert.throws(()=>s.action({campaignId:ids[0],id:'post-end',type:'world.wait',args:{}}),code('CONFLICT'));
});
test('normal Earth campaign under configured difficulty survives reload and reaches an authored terminal result',t=>{
 const f=fixture(t);
 let s=f.s,v=f.create(ids[0],'atlas-lab',{difficultyId:'relaxed',seed:26,strengthByCamp:{blue:120,red:80}});
 let n=0;
 const act=(type,args={})=>s.action({campaignId:ids[0],id:'earth-run-'+(++n),type,args});
 for(let i=0;i<40&&v.view.status==='active'&&v.view.commander.status!=='out';i++){
  const m=v.view.missions.find(m=>m.target.kind==='contest'&&m.target.side==='attack'&&m.beneficiaryFactionId==='blue-one'&&v.presentation.objectives.includes(m.regionId));
  if(m){const battleId='earth-'+i;act('battle.claim',{battleId,missionId:m.id,source:'mock',teammates:[]});act('local.mock_start',{battleId});v=act('local.mock_result',{battleId,outcome:'win'})}else v=act('world.wait');
  if(v.view.tick%5===0){s=new LocalSession(f.options);assert.deepEqual(s.load(ids[0]),v)}
 }
 assert.equal(v.view.status,'finished');assert.equal(v.view.outcome,'frontier-secured');
 assert.equal(v.map.regions.length,4123);
 assert.equal(s.review(ids[0]).report.soloMultiplier,15);
 assert.equal(s.review(ids[0]).report.outcome,v.view.outcome)
});
