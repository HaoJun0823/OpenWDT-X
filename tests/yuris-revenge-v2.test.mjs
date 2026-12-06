import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,cpSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {LocalSession,readLocalCatalog} from '../packages/local-v2/session.mjs';
import {WorldKernel} from '../packages/core/v2/index.mjs';
import {validateExperience,narrativeView} from '../packages/local-v2/experience.mjs';

const packages=fileURLToPath(new URL('../content/v2-packages/',import.meta.url));
const oldWorld=JSON.parse(readFileSync(new URL('../content/packages/yuris-revenge/world.json',import.meta.url),'utf8'));
const id='27000000-0000-4000-8000-000000000001',userId='27000000-0000-4000-8000-000000000002';
const HQ='geo-g37-030-3l',WEST='geo-g37-034-l',EAST='geo-g33-065-l';
const A='allied-command',S='soviet-command',U='yuri-network';
const launch={difficultyId:'standard',seed:42};
const code=c=>e=>e.code===c;
function setup(t,modify=null,options=launch){
 const dir=mkdtempSync(join(tmpdir(),'owdt-yr-v2-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 let packageDir=packages;
 if(modify){packageDir=join(dir,'packages');cpSync(packages,packageDir,{recursive:true});modify(join(packageDir,'yuris-revenge'))}
 const config={dataDir:join(dir,'data'),packageDir};
 let s=new LocalSession(config),n=0;
 s.createUser({id:userId,name:'Test commander',callsign:'Black Crab'});
 const body={id,userId,name:'Resistance',packageId:'yuris-revenge',launch:options};
 const initial=s.create(body),file=join(config.dataDir,'campaigns',id+'.json');
 const act=(type,args={})=>s.action({campaignId:id,id:'yr-'+(++n),type,args});
 const fight=(missionId,outcome='win')=>{
  const battleId='battle-'+(++n);
  const issued=act('battle.claim',{battleId,missionId,source:'mock',teammates:[]});
  act('local.mock_start',{battleId});return {issued,v:act('local.mock_result',{battleId,outcome})}
 };
 return {initial,act,fight,file,config,session:()=>s,reload:()=>{s=new LocalSession(config);return s.load(id)}}
}
test('sole official-category V2 package preserves geography and has seven initial playable factions',()=>{
 const catalog=readLocalCatalog(packages),p=catalog.packages.get('yuris-revenge');
 assert.equal(catalog.errors.length,0);assert.equal(catalog.packages.size,4);
 assert.equal([...catalog.packages.values()].filter(p=>p.presentation.edition==='official').length,1);
 assert.equal(p.map.regions.length,4123);
 const init=p.definition.initial,factions=new Map(init.factions.map(f=>[f.id,f]));
 const counts={allied:0,soviet:0,yuri:0};
 for(const [k,v] of Object.entries(init.owners)){
  const camp=factions.get(v).campId;assert.ok(camp===oldWorld.initialOwners[k]||oldWorld.initialOwners[k]==='yuri');counts[camp]++;
 }
 assert.deepEqual(counts,{allied:74,soviet:60,yuri:3989});
 assert.equal(init.factions.filter(f=>!f.id.startsWith('puppet-')).length,7);
 assert.equal(init.actors.length,39);
 assert.equal(init.actors.filter(a=>a.kind==='human').length,1);
 for(const puppet of ['puppet-allied','puppet-soviet']){
  assert.equal(init.factions.find(f=>f.id===puppet).funds,0);
  assert.ok(!init.actors.some(a=>a.factionId===puppet));
  assert.ok(!Object.values(init.owners).includes(puppet))
 }
 assert.equal(p.definition.config.arsenals.length,3)
});
test('official campaign loads through local service, keeps fog of war and real three-way launch options',t=>{
 const f=setup(t),v=f.initial,l=f.session().library();
 const p=l.packages.find(x=>x.id==='yuris-revenge');
 assert.deepEqual(p.launchOptions.camps.map(c=>c.id),['allied','soviet','yuri']);
 assert.equal(v.map.regions.length,4123);assert.equal(v.view.commander.id,'black-crab');
 assert.equal(v.view.commander.proxyCapacity,1);assert.equal(v.view.commander.proxies[0].id,'deputy');
 assert.equal(v.view.commander.factionId,A);
 assert.equal(v.view.missions.find(m=>m.id==='defend-command').contest.progress,12);
 assert.equal(v.view.missions.find(m=>m.id==='defend-command').maxCompletions,3);
 assert.ok(!v.view.missions.some(m=>m.id==='strike-relay'||m.id==='eastern-offensive'));
 assert.ok(v.view.regions.some(r=>r.level===0&&!Object.hasOwn(r,'ownerFactionId')));
 assert.ok(v.map.regions.every(r=>!Object.hasOwn(r,'ownerFactionId')));
 assert.deepEqual(v.experience.records.filter(r=>r.channel==='dialog').map(r=>r.ruleId),['opening']);
 assert.equal(v.presentation.missionTitles['defend-command']['zh-CN'],'保卫最后的指挥部');
 assert.equal(f.session().atlas(id,'earth').regions.length,4123);
 const before=readFileSync(f.file);const record=v.experience.records[0];
 f.act('local.event_ack',{recordId:record.id});
 assert.deepEqual(JSON.parse(readFileSync(f.file,'utf8')).state,JSON.parse(before).state);
 assert.equal(f.reload().experience.records.find(r=>r.id===record.id).acknowledged,true)
});
test('normal chapter victory uses real defense wins, actual relay capture, and persists outcome',t=>{
 const f=setup(t);let v=f.initial;
 for(let i=0;i<3;i++){
  const r=f.fight('defend-command');v=r.v;
  assert.equal(r.issued.view.activeBattles[0].request.settlementPolicy.multiplier,10);
  if(i<2)assert.ok(!v.view.missions.some(m=>m.id==='strike-relay'))
 }
 assert.ok(v.view.missions.some(m=>m.id==='strike-relay'));
 assert.ok(v.experience.records.some(r=>r.ruleId==='contact'));
 assert.ok(!v.view.missions.some(m=>m.id==='defend-command'));
 v=f.reload();
 for(let i=0;i<12&&v.view.status==='active';i++)v=f.fight('strike-relay').v;
 assert.equal(v.view.status,'finished');assert.equal(v.view.outcome,'first-light');
 assert.equal(v.view.regions.find(r=>r.regionId===WEST).ownerFactionId,A);
 const state=JSON.parse(readFileSync(f.file,'utf8')).state;
 assert.equal(state.regions[HQ].ownerFactionId,A);
 assert.equal(state.regions[WEST].ownerFactionId,A);
 assert.ok(Object.values(state.war.battles).some(b=>b.settlement?.source==='simulated'));
 const dialogs=v.experience.records.filter(r=>r.channel==='dialog').map(r=>r.ruleId);
 assert.deepEqual(dialogs,['opening','contact','first-light']);
 assert.deepEqual(f.reload().view,v.view);
 const r=f.session().review(id).report;
 assert.equal(r.outcome,'first-light');assert.equal(r.personal.win,8);
 assert.ok(r.personal.captures>=1)
});
test('neglecting HQ can trigger a real eastern reception branch with the same actor and assets',t=>{
 const f=setup(t);let v=f.initial;
 for(let n=0;n<29&&v.view.commander.status==='normal'&&v.view.status==='active';n++)v=f.act('world.wait');
 assert.equal(v.view.commander.status,'awaiting');assert.equal(v.view.status,'active');
 assert.equal(v.view.commander.id,'black-crab');
 assert.ok(v.experience.records.some(r=>r.ruleId==='collapse'));
 assert.ok(!v.experience.records.some(r=>r.ruleId==='dragon'));
 const state=JSON.parse(readFileSync(f.file,'utf8')).state;
 assert.equal(state.regions[HQ].ownerFactionId,U);
 assert.equal(state.factions[A].status,'terminated');
 v=f.reload();
 for(let n=0;n<8&&!v.view.commander.invitations.some(o=>o.ready&&o.factionId===S)&&v.view.status==='active'&&v.view.commander.status==='awaiting';n++)v=f.act('world.wait');
 const o=v.view.commander.invitations.find(o=>o.ready&&o.factionId===S);assert.ok(o);
 const a=v.view.commander;v=f.act('invitation.accept',{invitationId:o.id});
 assert.equal(v.view.commander.id,a.id);assert.equal(v.view.commander.factionId,S);
 assert.equal(v.view.commander.experience,a.experience);assert.equal(v.view.commander.funds,a.funds);assert.deepEqual(v.view.commander.stock,a.stock);
 assert.equal(v.view.commander.proxies[0].id,'deputy');
 assert.ok(v.experience.records.some(r=>r.ruleId==='dragon'));
 for(let i=0;i<10&&v.view.status==='active';i++){
  const m=v.view.missions.find(m=>m.id==='eastern-offensive');
  v=m?f.fight(m.id).v:f.act('world.wait')
 }
 assert.equal(v.view.outcome,'eastern-refuge');assert.equal(v.view.status,'finished');
 assert.equal(JSON.parse(readFileSync(f.file,'utf8')).state.regions[EAST].ownerFactionId,S);
 assert.deepEqual(f.reload().view,v.view);
});
test('deadline defeats cannot be mistaken for chapter victories; no forged dragon event',t=>{
 const f=setup(t,folder=>{
  const p=join(folder,'director.json'),d=JSON.parse(readFileSync(p,'utf8'));d.simulation.drawBps=10000;writeFileSync(p,JSON.stringify(d));
 });let v=f.initial;
 for(let i=0;i<30;i++)v=f.act('world.wait');
 assert.equal(v.view.tick,30);assert.equal(v.view.status,'finished');assert.equal(v.view.outcome,'command-deadline');
 assert.deepEqual(v.experience.records.filter(r=>r.channel==='dialog').map(r=>r.ruleId),['opening','command-deadline']);
 assert.throws(()=>f.act('world.wait'),code('CONFLICT'))
});
test('conditional story definitions only filter fields available to the player projection',()=>{
 const p=readLocalCatalog(packages).packages.get('yuris-revenge'),def=structuredClone(p.experience);
 def.narrative.rules.find(r=>r.id==='contact').when={hiddenTreasury:100};
 assert.throws(()=>validateExperience(def,p),code('INVALID_ARGUMENT'));
 const rows=[
  {sequence:1,tick:0,type:'campaign.started',payload:{campaignId:id}},
  {sequence:2,tick:1,type:'camp.relation_changed',payload:{a:'allied',b:'soviet',oldStatus:'cooperative',status:'hostile'}},
  {sequence:3,tick:2,type:'actor.recovered',payload:{actorId:'black-crab',factionId:'allied-reserve',invitationId:'r'}},
  {sequence:4,tick:3,type:'campaign.finished',payload:{outcome:'relay-deadline'}}
 ];
 const k={playerHistory(){return {items:rows,next:null}}};
 const n=narrativeView(p,k,{id,actorId:'black-crab'});
 assert.deepEqual(n.records.map(r=>r.ruleId),['opening','recovered','relay-deadline'])
});
test('real psychic facility creates a matched-arsenal puppet and loses network on disable',()=>{
 const p=readLocalCatalog(packages).packages.get('yuris-revenge');
 const k=new WorldKernel({...p,campaignId:id});
 const op=(id,type,args)=>k.dispatch({id,type,args},{kind:'operator'});
 op('charge','world.advance',{ticks:2});
 const target='geo-g37-033-l',before=k.snapshot(),owner=before.regions[target].ownerFactionId;
 assert.equal(owner,A);
 op('mind','facility.activate',{facilityId:'western-psychic-relay',targetRegionId:target});
 let s=k.snapshot(),c=s.strategic.controls['control-1'];
 assert.equal(s.regions[target].ownerFactionId,'puppet-allied');
 assert.equal(c.originalFactionId,owner);assert.equal(c.networkOnline,true);
 assert.equal(s.factions['puppet-allied'].arsenalId,'allied-kit');
 assert.equal(s.factions['puppet-allied'].campId,'yuri');
 assert.equal(s.actors['black-crab'].factionId,A);
 assert.equal(s.actors['black-crab'].funds,before.actors['black-crab'].funds);
 op('disable','facility.disable',{facilityId:'western-psychic-relay'});
 s=k.snapshot();assert.equal(s.strategic.controls['control-1'].networkOnline,false);
 assert.equal(s.regions[target].ownerFactionId,'puppet-allied');
 assert.deepEqual(new WorldKernel({...p,campaignId:id,saved:s}).snapshot(),s)
});

test('charged phase array opens an actual distant front with one-use organization discount',()=>{
 const p=readLocalCatalog(packages).packages.get('yuris-revenge'),k=new WorldKernel({...p,campaignId:id});
 const op=(id,type,args)=>k.dispatch({id,type,args},{kind:'operator'});
 const route=p.definition.strategic.routes[0],originRegionId=route.originRegionIds[0],targetRegionId=route.targetRegionIds[0];
 op('charge-route','world.advance',{ticks:3});
 const before=k.snapshot(),funds=before.factions[A].funds;
 op('phase','facility.activate',{facilityId:'phase-origin',targetRegionId});
 assert.equal(k.snapshot().strategic.grants['route-grant-1'].status,'open');
 op('open','strategic.open_operation',{operationId:'test-remote',policyId:route.id,factionId:A,originRegionId,targetRegionId,grantId:'route-grant-1'});
 const s=k.snapshot();
 assert.equal(s.factions[A].funds,funds-20);assert.equal(s.strategic.grants['route-grant-1'].status,'used');
 assert.equal(s.strategic.operations['test-remote'].cost,20);
 assert.equal(s.war.missions['test-remote-attack'].status,'open');
 assert.equal(s.regions[targetRegionId].ownerFactionId,U)
});
