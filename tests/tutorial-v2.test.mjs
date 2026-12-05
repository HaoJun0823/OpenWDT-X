import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,cpSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {LocalSession,readLocalCatalog} from '../packages/local-v2/session.mjs';
import {createLocalServer} from '../apps/server-v2/server.mjs';

const packageDir=fileURLToPath(new URL('../content/v2-packages/',import.meta.url));
const id='29000000-0000-4000-8000-000000000001',userId='29000000-0000-4000-8000-000000000002';
const code=c=>e=>e.code===c;
function fixture(t,modify=null){
 const dir=mkdtempSync(join(tmpdir(),'owdt-training-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 let packages=packageDir;
 if(modify){packages=join(dir,'packages');cpSync(packageDir,packages,{recursive:true});modify(join(packages,'tutorial'))}
 const options={dataDir:join(dir,'data'),packageDir:packages};
 let s=new LocalSession(options),n=0;
 s.createUser({id:userId,name:'Training Commander',callsign:'Black Crab'});
 const body={id,userId,name:'Basic Training',packageId:'tutorial'};
 let v=s.create(body);
 const file=join(options.dataDir,'campaigns',id+'.json');
 const act=(type,args={},more={})=>v=s.action({campaignId:id,id:'cmd-'+(++n),type,args,...more});
 const snapshot=()=>JSON.parse(readFileSync(file,'utf8')).state;
 const fight=(missionId,outcome='win',mcvId=null)=>{
  const battleId='battle-'+(++n);
  act('battle.claim',{battleId,missionId,source:'mock',teammates:[],...(mcvId?{mcvId}:{})});
  act('local.mock_start',{battleId});return act('local.mock_result',{battleId,outcome})
 };
 function propose(type,args){
  const proposalId='prop-'+(++n);
  act('proposal.create',{proposalId,action:{type,args}});
  let p=v.view.governance.proposals.find(p=>p.id===proposalId);
  for(const ch of p.chambers){
   const seat=ch.seats.find(s=>s.actorId==='pilot');
   if(seat&&seat.vote===null&&p.status==='open'){act('proposal.vote',{proposalId,chamberKind:ch.kind,chamberId:ch.id,choice:'yes'});p=v.view.governance.proposals.find(p=>p.id===proposalId)}
  }
  for(let i=0;i<6&&p.status==='open';i++){act('world.wait');p=v.view.governance.proposals.find(p=>p.id===proposalId)}
  if(p.status==='approved')act('proposal.execute',{proposalId});
  assert.equal(snapshot().governance.proposals[proposalId].status,'executed');
  return proposalId
 }
 function finishPatrol(){
  act('contract.fund',{contractId:'invest',missionId:'training-patrol',planId:'proxy-investment'});
  for(let i=0;i<20&&v.tutorial.step===2;i++){act('proxy.enqueue',{orderId:'order-'+i,botId:'deputy',missionId:'training-patrol'});act('world.wait')}
  assert.equal(v.tutorial.step,3)
 }
 function build(){
  act('region.occupy',{regionId:'geo-g35-040-l'});
  propose('facility.build',{facilityId:'refinery-i',factionId:'blue-one',regionId:'geo-g35-040-l',templateId:'refinery'});
  for(let i=0;i<6&&v.tutorial.step===3;i++)act('world.wait');
  assert.equal(v.tutorial.step,4)
 }
 function share(){
  propose('diplomacy.intel_share',{shareId:'intel-training',fromFactionId:'blue-one',toFactionId:'blue-two',regionIds:['geo-g34-040-l'],ttl:10});
  assert.equal(v.tutorial.step,5)
 }
 function remote(){
  propose('facility.activate',{facilityId:'phase-origin',targetRegionId:'geo-g36-035-l'});
  const grant=v.view.strategic.grants.find(g=>g.status==='open');
  assert.ok(grant);
  propose('strategic.open_operation',{operationId:'remote-training',policyId:'distant-land',factionId:'blue-one',originRegionId:'geo-g34-040-l',targetRegionId:'geo-g36-035-l',grantId:grant.id});
  assert.equal(snapshot().strategic.grants[grant.id].status,'used');
  for(let i=0;i<12&&v.tutorial.step===5;i++){
   const m=v.view.missions.find(m=>m.regionId==='geo-g36-035-l');assert.ok(m);
   fight(m.id)
  }
  assert.equal(v.tutorial.step,6)
 }
 function reachRecovery(){
  fight('training-strike','win','red-mcv');finishPatrol();build();share();remote()
 }
 return {body,file,options,act,fight,propose,finishPatrol,build,share,remote,reachRecovery,snapshot,get v(){return v},get s(){return s},reload(){s=new LocalSession(options);v=s.load(id);return v}}
}
test('tutorial is a separate public package with two camps, fixed setup and exactly six public lessons',()=>{
 const c=readLocalCatalog(packageDir),p=c.packages.get('tutorial');
 assert.equal(c.errors.length,0);assert.equal(p.presentation.edition,'tutorial');
 assert.equal(p.map.regions.length,4123);assert.equal(p.atlas.id,'earth');assert.equal(p.map.id,c.packages.get('yuris-revenge').map.id);assert.equal(c.revisions.get('tutorial').get('0.1.0').map.regions.length,9);assert.equal(p.definition.initial.camps.length,2);
 assert.equal(p.definition.config.limits.camps,2);
 assert.equal(p.presentation.tutorial.steps.length,6);
 assert.equal(p.definition.initial.actors.filter(a=>a.kind==='human').length,1);
 assert.equal(c.packages.get('yuris-revenge').presentation.edition,'official');
 assert.equal(c.packages.get('yuris-revenge').manifest.packageVersion,'0.5.0')
});
test('six lessons complete via real player commands, not a skip or injected settlement',t=>{
 const f=fixture(t),initial=f.v;
 assert.deepEqual(initial.tutorial,{step:1,total:6});assert.equal(initial.view.tick,0);
 assert.equal(initial.view.missions.length,1);assert.equal(initial.view.missions[0].id,'training-strike');
 assert.ok(initial.view.regions.some(r=>r.level===0&&!Object.hasOwn(r,'ownerFactionId')));
 const opening=initial.experience.records.find(r=>r.ruleId==='opening');
 f.act('local.event_ack',{recordId:opening.id});assert.equal(f.v.tutorial.step,1);
 f.fight('training-strike','win','red-mcv');
 assert.equal(f.v.tutorial.step,2);assert.equal(f.v.view.tick,1);
 assert.equal(f.v.view.commander.stock['red-mcv'],1);
 assert.equal(f.v.view.commander.funds,620);
 assert.equal(f.snapshot().regions['geo-g34-039-l'].ownerFactionId,'blue-one');
 f.finishPatrol();
 assert.ok(f.v.view.orders.some(o=>o.status==='completed'));
 assert.ok(f.snapshot().history.some(e=>e.type==='contract.paid'));
 f.build();
 assert.equal(f.snapshot().facilities.instances['refinery-i'].status,'active');
 assert.equal(f.snapshot().regions['geo-g35-040-l'].ownerFactionId,'blue-one');
 const reloaded=f.v,bytes=readFileSync(f.file);
 assert.deepEqual(f.reload(),reloaded);assert.deepEqual(readFileSync(f.file),bytes);
 f.share();assert.ok(f.v.view.governance.intelShares.some(s=>s.id==='intel-training'&&s.status==='open'));
 f.remote();
 const state=f.snapshot();
 assert.equal(state.strategic.operations['remote-training'].cost,20);
 assert.equal(state.factions['blue-one'].status,'terminated');
 assert.equal(f.v.view.commander.status,'awaiting');
 assert.equal(f.v.view.commander.invitations.find(o=>o.id==='training-reception').ready,false);
 assert.throws(()=>f.act('invitation.accept',{invitationId:'training-reception'}),code('CONFLICT'));
 f.fight('training-rescue');
 const before=f.v.view.commander;
 assert.equal(f.v.tutorial.step,6);
 assert.equal(before.invitations.find(o=>o.id==='training-reception').ready,true);
 f.act('invitation.accept',{invitationId:'training-reception'});
 const v=f.v,a=v.view.commander;
 assert.equal(v.tutorial.step,7);assert.equal(v.view.status,'finished');assert.equal(v.view.outcome,'training-complete');
 assert.equal(a.id,initial.view.commander.id);assert.equal(a.factionId,'blue-two');
 assert.equal(a.funds,before.funds);assert.equal(a.experience,before.experience);assert.deepEqual(a.stock,before.stock);
 assert.deepEqual(a.proxies.map(p=>p.id),initial.view.commander.proxies.map(p=>p.id));
 assert.ok(v.experience.records.some(r=>r.ruleId==='crisis'));
 assert.ok(v.experience.records.some(r=>r.ruleId==='recovered'));
 assert.ok(v.experience.records.some(r=>r.ruleId==='ending'));
 const report=f.s.review(id);
 assert.deepEqual({step:report.tutorial.step,total:report.tutorial.total},{step:7,total:6});
 assert.equal(report.tutorial.lessons.length,6);
 assert.equal(report.report.outcome,'training-complete');
 assert.equal(report.report.personal.win,4);
 assert.ok(report.report.proxy.settled>=1);
 assert.ok(Object.values(f.snapshot().war.battles).some(b=>b.source==='simulated'&&b.proxyOf===null));
 assert.throws(()=>f.act('world.wait'),code('CONFLICT'));
 assert.deepEqual(f.reload().tutorial,v.tutorial)
});
test('loss, draw and canceled deployment cannot advance first lesson; gear is consumed on start only',t=>{
 const f=fixture(t);
 const stock=()=>f.v.view.commander.stock['red-mcv'];
 f.act('battle.claim',{battleId:'abort-before-start',missionId:'training-strike',source:'mock',teammates:[],mcvId:'red-mcv'});
 assert.equal(f.v.tutorial.step,1);
 // Issue reserves gear; abort restores it, unlike a started battle.
 f.act('battle.abort',{battleId:'abort-before-start',reason:'canceled'});
 assert.equal(stock(),2);assert.equal(f.v.view.tick,0);
 f.fight('training-strike','loss','red-mcv');
 assert.equal(f.v.tutorial.step,1);assert.equal(stock(),1);
 f.fight('training-strike','draw');
 assert.equal(f.v.tutorial.step,1);assert.equal(f.snapshot().regions['geo-g34-039-l'].ownerFactionId,'red-one');
 f.fight('training-strike');assert.equal(f.v.tutorial.step,2)
});
test('proxy completion without investment does not unlock next lesson, and no skip command exists',t=>{
 const f=fixture(t);f.fight('training-strike');
 f.act('proxy.enqueue',{orderId:'unfunded',botId:'deputy',missionId:'training-patrol'});
 f.act('world.wait');
 assert.equal(f.v.view.orders.find(o=>o.id==='unfunded').status,'completed');
 assert.equal(f.v.tutorial.step,2);
 const before=readFileSync(f.file);
 assert.throws(()=>f.act('flag.set',{key:'tutorial-step',value:7}),code('FORBIDDEN'));
 assert.throws(()=>f.act('local.tutorial_next'),code('FORBIDDEN'));
 assert.deepEqual(readFileSync(f.file),before)
});
test('recovery invite timeout ends as incomplete and cannot auto-recruit around the rescue exercise',t=>{
 const f=fixture(t);f.reachRecovery();const offer=f.v.view.commander.invitations[0];
 for(let n=0;n<25&&f.v.view.status==='active';n++)f.act('world.wait');
 assert.equal(f.v.view.status,'finished');assert.equal(f.v.view.outcome,'training-incomplete');assert.equal(f.v.tutorial.step,6);
 assert.equal(f.snapshot().invitations[offer.id].status,'expired');
 assert.equal(f.v.view.commander.invitations.length,0);
 assert.ok(!f.snapshot().history.some(e=>e.type==='actor.recovered'));
 assert.equal(f.s.review(id).tutorial.step,6)
});
test('tutorial settings are fixed and restart creates an independent new save',t=>{
 const f=fixture(t);
 const p=f.s.library().packages.find(p=>p.id==='tutorial');assert.equal(p.launchOptions,null);
 const next={...f.body,id:'29000000-0000-4000-8000-000000000003'};
 assert.throws(()=>f.s.create({...next,launch:{difficultyId:'standard',seed:42}}),code('INVALID_ARGUMENT'));
 f.fight('training-strike');const old=readFileSync(f.file);
 const fresh=f.s.create(next);
 assert.equal(fresh.tutorial.step,1);assert.equal(fresh.view.tick,0);
 assert.deepEqual(readFileSync(f.file),old);
 assert.equal(f.s.review(id).tutorial.step,2);
 assert.equal(f.s.library().activeId,next.id)
});
test('malformed tutorial metadata is rejected; no arbitrary state-path projection',t=>{
 const f=fixture(t,folder=>{const p=join(folder,'presentation.json'),d=JSON.parse(readFileSync(p,'utf8'));d.tutorial.steps[0].title['zh-CN']='基础训练';writeFileSync(p,JSON.stringify(d))});
 // Use fixture's temporary package directory (cleaned by fixture).
 const p=join(f.options.packageDir,'tutorial','presentation.json'),d=JSON.parse(readFileSync(p,'utf8'));
 d.tutorial.progressPath='state.actors.pilot.funds';writeFileSync(p,JSON.stringify(d));
 const c=readLocalCatalog(f.options.packageDir);
 assert.ok(!c.packages.has('tutorial'));assert.ok(c.errors.some(e=>e.id==='tutorial'))
});
test('HTTP tutorial progress and read-only report share actual saved state and require local token',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'owdt-training-http-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const server=createLocalServer({dataDir:dir,packageDir});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const url='http://127.0.0.1:'+server.address().port;
 const html=await(await fetch(url)).text();
 const headers={'X-OWDT-Token':html.match(/name="owdt-token" content="([a-f0-9]+)"/)[1],'Content-Type':'application/json'};
 const post=(path,body)=>fetch(url+path,{method:'POST',headers,body:JSON.stringify(body)});
 await post('/api/users',{id:userId,name:'HTTP trainee',callsign:'Trainee'});
 const v=await(await post('/api/campaigns',{id,userId,name:'HTTP training',packageId:'tutorial'})).json();
 assert.deepEqual(v.tutorial,{step:1,total:6});
 assert.equal((await fetch(url+'/api/review?campaignId='+id)).status,403);
 const report=await(await fetch(url+'/api/review?campaignId='+id,{headers})).json();
 assert.equal(report.tutorial.step,1);assert.equal(report.tutorial.lessons.length,6);
 assert.equal((await post('/api/action',{campaignId:id,id:'skip',type:'local.tutorial_next',args:{}})).status,403);
 assert.equal((await(await fetch(url+'/api/view?campaignId='+id,{headers})).json()).tutorial.step,1)
});
