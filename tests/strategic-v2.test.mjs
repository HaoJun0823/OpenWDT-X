import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {WorldKernel,loadKernelPackage,localSaveStore} from '../packages/core/v2/index.mjs';
const dir=fileURLToPath(new URL('./fixtures/strategic-v2/',import.meta.url));
const map=JSON.parse(readFileSync(join(dir,'map.json'),'utf8')),pkg=loadKernelPackage(dir,map);
const operator={kind:'operator'},actor=actorId=>({kind:'actor',actorId}),clock=()=>1700000000000;
function def(){
 const d=structuredClone(pkg.definition);d.director.fronts.maxNewPerTick=0;
 for(const b of d.initial.actors.filter(a=>a.kind==='bot'))d.director.simulation.botPolicies[b.id]={enabled:false,skill:100,followBps:0,weights:{attack:100,defense:100,site:100,recovery:100}};
 return d
}
const make=(opts={})=>new WorldKernel({...pkg,definition:def(),campaignId:'strategic-test',clock,...opts});
const cmd=(k,id,type,args,p=operator)=>k.dispatch({id,type,args},p);
const advance=(k,ticks=1,id='advance')=>cmd(k,id,'world.advance',{ticks});
const funds=(k,id='blue-one')=>k.snapshot().factions[id].funds;
const inst=(k,id)=>k.snapshot().facilities.instances[id];
const owner=(k,id)=>k.snapshot().regions[id].ownerFactionId;
const operation=(k,id='remote')=>k.snapshot().strategic.operations[id];
const grant=(k,id='route-grant-1')=>k.snapshot().strategic.grants[id];
const control=(k,id='control-1')=>k.snapshot().strategic.controls[id];
const args=(extra={})=>({operationId:'remote',policyId:'distant-land',factionId:'blue-one',originRegionId:'zone-a',targetRegionId:'zone-e',grantId:null,...extra});
const open=(k,extra={})=>cmd(k,'open-'+(extra.operationId??'remote'),'strategic.open_operation',args(extra));
const activate=(k,facilityId='phase-origin',targetRegionId='zone-e',id='activate')=>cmd(k,id,'facility.activate',{facilityId,targetRegionId});
const destroy=(k,facilityId)=>cmd(k,'destroy-'+facilityId,'facility.destroy',{facilityId});
const disable=(k,facilityId)=>cmd(k,'disable-'+facilityId,'facility.disable',{facilityId});
const change=(k,regionId,factionId,id='change')=>cmd(k,id,'region.set_owner',{regionId,factionId,reason:'test'});
const secret=(k,id='secret',factionIds=['blue-one'])=>cmd(k,'publish-'+id,'mission.publish',{missionId:id,templateId:'restricted-scout',target:{kind:'site',siteId:'secret-site'},factionIds,ttl:10,maxCompletions:1});
const claim=(k,id='battle',actorId='pilot',missionId='secret',extra={})=>cmd(k,'claim-'+id,'battle.claim',{actorId,battleId:id,missionId,teammates:[],source:'mock',...extra},actor(actorId)).value;
const start=(k,id='battle')=>cmd(k,'start-'+id,'battle.start',{battleId:id,requestDigest:k.battle(id).requestDigest});
const finish=(k,id='battle',outcome='win')=>cmd(k,'finish-'+id,'battle.settle',{battleId:id,requestDigest:k.battle(id).requestDigest,source:k.battle(id).source,outcome});
const queue=(k,id='order',missionId='secret')=>cmd(k,'queue-'+id,'proxy.enqueue',{actorId:'pilot',botId:'deputy',missionId,orderId:id},actor('pilot'));
const visible=(k,actorId='pilot')=>k.playerView(actorId).missions.map(m=>m.id);
const journal=(k,actorId='pilot')=>k.playerHistory(actorId,{limit:500}).items;
const action=(type,args)=>({type,args});
test('data package enables strategic effects; no change to old package semantics',()=>{
 const k=make();assert.equal(k.playerView('pilot').strategic.simulationCapacity,3);
 assert.equal(k.playerView('pilot').strategic.cleared,true);assert.equal(k.playerView('wing').strategic.cleared,false);
 const d=def();delete d.strategic;const l=make({definition:d});assert.throws(()=>l.playerHistory('pilot'),/not enabled/)
});
test('remote opening spends actual treasury funds and creates ordinary attack and defense offers',()=>{
 const k=make();const r=open(k);
 assert.equal(funds(k),220);assert.equal(operation(k).cost,80);
 assert.equal(k.snapshot().war.contests.remote.regionId,'zone-e');
 assert.equal(k.snapshot().war.missions['remote-attack'].beneficiaryFactionId,'blue-one');
 assert.equal(k.snapshot().war.missions['remote-defense'].beneficiaryFactionId,'red-one');
 assert.equal(k.ledger().items.find(r=>r.reason==='strategic_operation').amount,80);
 assert.deepEqual(open(k),r);assert.equal(funds(k),220)
});
test('remote opening cannot bypass origin control, route, relay, hostility, or ordinary adjacency',()=>{
 for(const mutate of [
  k=>disable(k,'relay-origin'),
  k=>change(k,'zone-a','blue-two'),
  k=>change(k,'zone-c','blue-one'),
  k=>cmd(k,'peace','camp.set_relation',{a:'blue',b:'red',status:'ceasefire'}),
  k=>change(k,'zone-e',null)
 ]){
  const k=make();mutate(k);const before=k.snapshot();assert.throws(()=>open(k),/unavailable/);assert.deepEqual(k.snapshot(),before)
 }
 const k=make(),before=k.snapshot();
 assert.throws(()=>open(k,{targetRegionId:'zone-b'}),/unavailable/);assert.deepEqual(k.snapshot(),before);
 assert.throws(()=>cmd(k,'fake','strategic.open_operation',args(),actor('pilot')),e=>e.code==='FORBIDDEN')
});
test('failed remote operation publication refunds all transactional expenditure',()=>{
 const d=def();d.initial.factions.find(f=>f.id==='blue-one').funds=79;
 const k=make({definition:d}),before=k.snapshot();assert.throws(()=>open(k),/Insufficient/);assert.deepEqual(k.snapshot(),before);
 const l=make();const a=args({operationId:'front-c'}),b=l.snapshot();assert.throws(()=>cmd(l,'collision','strategic.open_operation',a));assert.deepEqual(l.snapshot(),b)
});
test('charged facility grants one bound discount and consumes it only upon a valid operation',()=>{
 const k=make();assert.throws(()=>activate(k),/not charged/);
 advance(k,3);assert.equal(inst(k,'phase-origin').charge,3);
 const before=funds(k);activate(k);assert.equal(inst(k,'phase-origin').charge,0);
 assert.equal(grant(k).discount,60);assert.equal(grant(k).status,'open');
 assert.equal(funds(k),before);
 const saved=k.snapshot();assert.throws(()=>open(k,{grantId:'route-grant-1',targetRegionId:'zone-c'}));assert.deepEqual(k.snapshot(),saved);
 open(k,{grantId:'route-grant-1'});assert.equal(funds(k),before-20);assert.equal(grant(k).status,'used');
 assert.equal(operation(k).cost,20);
 assert.throws(()=>open(k,{operationId:'again',grantId:'route-grant-1'}),/unavailable/);
 assert.deepEqual(make({saved:k.snapshot()}).snapshot(),k.snapshot())
});
test('a charged grant expires, and expiry never becomes a free operation',()=>{
 const k=make();advance(k,3);activate(k);advance(k,3,'expire');
 assert.equal(grant(k).status,'closed');assert.throws(()=>open(k,{grantId:'route-grant-1'}),/unavailable/);
 const before=funds(k);open(k);assert.equal(funds(k),before-80)
});
test('lost facility or relay invalidates unused discount; used discount is not refunded',()=>{
 const k=make();advance(k,3);activate(k);disable(k,'phase-origin');assert.equal(grant(k).status,'closed');
 const l=make();advance(l,3);activate(l);open(l,{grantId:'route-grant-1'});const before=funds(l);
 destroy(l,'relay-origin');assert.equal(operation(l).status,'closed');assert.equal(l.snapshot().war.contests.remote.status,'closed');
 assert.equal(l.snapshot().war.missions['remote-attack'].status,'closed');assert.equal(funds(l),before)
});
test('origin loss cancels issued remote battle and restores original reward/gear reservations',()=>{
 const k=make();open(k);claim(k,'battle','pilot','remote-attack',{mcvId:'red-mcv'});
 assert.equal(k.snapshot().actors.pilot.stock['red-mcv'],1);
 change(k,'zone-a','blue-two');
 assert.equal(operation(k).status,'closed');assert.equal(k.battle('battle').status,'canceled');
 assert.equal(k.snapshot().actors.pilot.stock['red-mcv'],2);assert.equal(k.snapshot().economy.escrows['reward:battle'].funds,0);
 assert.throws(()=>start(k),/cannot start/)
});
test('ongoing remote battle loses strategic effect on authorization change but frozen valid result settles',()=>{
 const k=make();open(k);claim(k,'battle','pilot','remote-attack');start(k);
 destroy(k,'relay-origin');assert.equal(k.battle('battle').status,'running');assert.equal(k.battle('battle').worldEligible,false);
 const r=finish(k).value;assert.equal(r.worldApplied,false);assert.equal(r.appliedWP,0);assert.equal(r.reward,120);assert.equal(owner(k,'zone-e'),'red-one')
});
test('remote operation still requires actual war progress; capture closes ordinary front and strategic operation',()=>{
 const d=def();d.strategic.routes[0].targetWP=10;
 const k=make({definition:d});open(k);assert.equal(owner(k,'zone-e'),'red-one');
 claim(k,'battle','pilot','remote-attack');start(k);const r=finish(k).value;
 assert.equal(r.captured,true);assert.equal(owner(k,'zone-e'),'blue-one');assert.equal(operation(k).status,'closed')
});
test('remote operation deadline uses ordinary defender success and preserves no refund',()=>{
 const d=def();d.strategic.routes[0].ttl=2;
 const k=make({definition:d});open(k);advance(k,2);
 assert.equal(k.snapshot().war.contests.remote.reason,'defended');assert.equal(operation(k).status,'closed');assert.equal(owner(k,'zone-e'),'red-one')
});
test('public operation requires legal proposal approval rather than arbitrary faction budget access',()=>{
 const d=def();d.initial.actors.find(a=>a.id==='pilot').experience=8;d.initial.actors.find(a=>a.id==='wing').factionId=null;
 const k=make({definition:d});
 cmd(k,'proposal','proposal.create',{actorId:'pilot',proposalId:'p',action:action('strategic.open_operation',args())},actor('pilot'));
 cmd(k,'vote','proposal.vote',{actorId:'pilot',proposalId:'p',chamberKind:'faction',chamberId:'blue-one',choice:'yes'},actor('pilot'));
 assert.equal(k.snapshot().governance.proposals.p.status,'approved');
 cmd(k,'execute','proposal.execute',{actorId:'pilot',proposalId:'p'},actor('pilot'));
 assert.equal(operation(k).status,'open');assert.equal(funds(k),220)
});
test('command facility raises only faction simulation quota, not human military rank or global budget',()=>{
 const k=make();assert.equal(k.playerView('pilot').strategic.simulationCapacity,3);
 disable(k,'command-origin');assert.equal(k.playerView('pilot').strategic.simulationCapacity,1);
 assert.equal(k.overview('pilot').commander.proxyCapacity,1);
 assert.equal(k.playerView('helper').strategic.simulationCapacity,1)
});
test('director actually respects command capacity for autonomous plus proxy actions',()=>{
 for(const active of [false,true]){
  const d=def();d.director.simulation.drawBps=10000;
  for(const id of ['scout','locked'])d.director.simulation.botPolicies[id].enabled=true;
  const k=make({definition:d});open(k);if(!active)disable(k,'command-origin');
  queue(k,'order','attack-c');advance(k);
  const battles=Object.values(k.snapshot().war.battles).filter(b=>b.source==='simulated'&&b.factionId==='blue-one');
  assert.equal(battles.length,active?3:1);assert.equal(k.playerView('pilot').strategic.simulationsUsed,battles.length)
 }
});
test('command capacity loss delays otherwise valid proxy orders, without deleting rank slots',()=>{
 const d=def();d.initial.actors.find(a=>a.id==='pilot').experience=3;d.director.simulation.drawBps=10000;
 const k=make({definition:d});disable(k,'command-origin');
 cmd(k,'recruit','squad.recruit',{actorId:'pilot',botId:'scout'},actor('pilot'));
 queue(k,'one','attack-c');cmd(k,'two','proxy.enqueue',{actorId:'pilot',botId:'scout',missionId:'attack-c',orderId:'two'},actor('pilot'));
 advance(k);let orders=k.snapshot().director.orders;
 assert.equal(Object.values(orders).filter(o=>o.status==='completed').length,1);assert.equal(Object.values(orders).filter(o=>o.status==='queued').length,1);
 assert.equal(k.overview('pilot').commander.proxyCapacity,2);
 advance(k,1,'next');assert.equal(Object.values(k.snapshot().director.orders).filter(o=>o.status==='completed').length,2)
});
test('charged control selects a predeclared matching-arsenal puppet; actors and assets are not transferred',()=>{
 const k=make();advance(k,2);const before=k.snapshot();activate(k,'mind-tower','zone-b');
 const s=k.snapshot(),c=control(k);assert.equal(owner(k,'zone-b'),'red-puppet');
 assert.equal(c.originalFactionId,'blue-two');assert.equal(c.puppetFactionId,'red-puppet');assert.equal(c.networkOnline,true);
 assert.equal(s.factions['red-puppet'].arsenalId,'red-kit');assert.equal(s.factions['red-puppet'].funds,0);
 assert.equal(s.factions['blue-two'].funds,before.factions['blue-two'].funds);
 assert.deepEqual(s.actors.helper,before.actors.helper);assert.equal(inst(k,'original-factory').status,'disabled');
 assert.equal(inst(k,'mind-tower').charge,0);assert.equal(Object.keys(s.factions).length,Object.keys(before.factions).length)
});
test('control rejects a target outside authored regions or a missing compatible arsenal slot without consuming charge',()=>{
 const d=def();d.initial.factions.find(f=>f.id==='blue-two').arsenalId='blue-kit';const k=make({definition:d});advance(k,2);
 const before=k.snapshot();assert.throws(()=>activate(k,'mind-tower','zone-b'),/No compatible/);assert.deepEqual(k.snapshot(),before);
 const l=make();advance(l,2);const saved=l.snapshot();assert.throws(()=>activate(l,'mind-tower','zone-e'));assert.deepEqual(l.snapshot(),saved)
});
test('network disruption does not give territory back for free; restored facility can regain network status',()=>{
 const k=make();advance(k,2);activate(k,'mind-tower','zone-b');
 disable(k,'mind-tower');assert.equal(control(k).networkOnline,false);assert.equal(owner(k,'zone-b'),'red-puppet');
 cmd(k,'restore','facility.restore',{facilityId:'mind-tower'});assert.equal(control(k).networkOnline,true);
 destroy(k,'mind-tower');assert.equal(control(k).networkOnline,false);assert.equal(owner(k,'zone-b'),'red-puppet')
});
test('liberation opens only after network disruption for a lawful original or explicitly authorized beneficiary',()=>{
 const k=make();advance(k,2);activate(k,'mind-tower','zone-b');
 const a={operationId:'liberation',controlId:'control-1',factionId:'blue-two',originRegionId:'zone-h'};
 assert.throws(()=>cmd(k,'early','strategic.open_liberation',a),/unavailable/);
 destroy(k,'mind-tower');cmd(k,'liberate','strategic.open_liberation',a);
 assert.equal(owner(k,'zone-b'),'red-puppet');assert.equal(operation(k,'liberation').kind,'liberation');
 claim(k,'rescue','helper','liberation-attack');start(k,'rescue');finish(k,'rescue');
 assert.equal(owner(k,'zone-b'),'blue-two');assert.equal(control(k).status,'ended');assert.equal(operation(k,'liberation').status,'closed');
 assert.equal(k.snapshot().actors.helper.factionId,'blue-two')
});
test('alternate liberation beneficiary is explicit; ordinary capture ends provenance regardless of actor assignment',()=>{
 const k=make();advance(k,2);activate(k,'mind-tower','zone-b');destroy(k,'mind-tower');
 cmd(k,'liberate','strategic.open_liberation',{operationId:'lib',controlId:'control-1',factionId:'blue-one',originRegionId:'zone-a'});
 claim(k,'lib','pilot','lib-attack');start(k,'lib');finish(k,'lib');
 assert.equal(owner(k,'zone-b'),'blue-one');assert.equal(control(k).originalFactionId,'blue-two');assert.equal(control(k).status,'ended')
});
test('secret missions are visible and claimable only to current explicitly cleared actors',()=>{
 const k=make();secret(k);
 assert.ok(visible(k).includes('secret'));assert.ok(!visible(k,'wing').includes('secret'));assert.ok(!visible(k,'helper').includes('secret'));
 assert.throws(()=>claim(k,'forged','wing'),e=>e.code==='FORBIDDEN');
 assert.throws(()=>cmd(k,'fake-clear','strategic.grant_clearance',{actorId:'wing',factionId:'blue-one'},actor('wing')),e=>e.code==='FORBIDDEN');
 cmd(k,'clear','strategic.grant_clearance',{actorId:'wing',factionId:'blue-one'});
 assert.ok(visible(k,'wing').includes('secret'));claim(k,'authorized','wing')
});
test('restricted templates cannot be repurposed as public contest tasks or public contracts',()=>{
 const k=make(),before=k.snapshot();
 assert.throws(()=>cmd(k,'fake','mission.publish',{missionId:'fake',templateId:'restricted-scout',target:{kind:'contest',contestId:'front-c',side:'attack'},factionIds:['blue-one'],ttl:3,maxCompletions:1}),/site objectives/);
 assert.deepEqual(k.snapshot(),before);
 assert.throws(()=>cmd(k,'public','proposal.create',{actorId:'pilot',proposalId:'p',action:action('contract.publish',{contractId:'c',planId:'field-bounty',payer:'faction:blue-one',mission:{missionId:'s',templateId:'restricted-scout',target:{kind:'site',siteId:'secret-site'},factionIds:['blue-one'],ttl:3,maxCompletions:1}})},actor('pilot')),/Restricted/)
});
test('revoking clearance cancels unstarted secret attempt and releases reward/MCV escrow',()=>{
 const k=make();secret(k);claim(k);
 cmd(k,'revoke','strategic.revoke_clearance',{actorId:'pilot'});
 assert.equal(k.battle('battle').status,'canceled');assert.equal(k.snapshot().economy.escrows['reward:battle'].funds,0);assert.ok(!visible(k).includes('secret'))
});
test('proxy restriction is intersection of owner clearance and authored permission',()=>{
 const d=def();d.strategic.secretTemplates[0].allowProxy=false;
 const k=make({definition:d});secret(k);assert.throws(()=>queue(k),/unavailable/);
 const l=make();secret(l);queue(l);cmd(l,'revoke','strategic.revoke_clearance',{actorId:'pilot'});
 assert.equal(l.snapshot().director.orders.order.status,'canceled')
});
test('cleared autonomous BOT cannot be recruited without revoking clearance; transfer invalidates clearance',()=>{
 const d=def();d.initial.actors.find(a=>a.id==='pilot').experience=3;d.strategic.initialClearances.push('scout');
 const k=make({definition:d});assert.throws(()=>cmd(k,'recruit','squad.recruit',{actorId:'pilot',botId:'scout'},actor('pilot')),/clearance/);
 cmd(k,'revoke','strategic.revoke_clearance',{actorId:'scout'});
 cmd(k,'recruit','squad.recruit',{actorId:'pilot',botId:'scout'},actor('pilot'));
 cmd(k,'split','faction.independent',{factionId:'blue-one',campId:'new-camp',name:'New',color:'#123456'});
 assert.equal(k.playerView('pilot').strategic.cleared,false);assert.deepEqual(k.snapshot().strategic.clearances,{})
});
test('restricted battle results stay out of uncleared local history until explicit disclosure',()=>{
 const k=make();secret(k);claim(k);start(k);finish(k);
 const result=e=>e.type==='battle.settled'&&e.payload.missionId==='secret';
 assert.ok(journal(k).some(result));assert.ok(!journal(k,'wing').some(result));assert.ok(!journal(k,'helper').some(result));
 cmd(k,'disclose','strategic.disclose',{missionId:'secret'});
 assert.ok(journal(k,'wing').some(result));assert.ok(journal(k,'helper').some(result));assert.ok(journal(k,'free').some(result));
 const payload=journal(k,'helper').find(result).payload;assert.ok(!Object.hasOwn(payload,'reward'));assert.ok(!Object.hasOwn(payload,'contract'));
 assert.equal(payload.actorName,'Pilot');assert.equal(payload.outcome,'win')
});
test('disclosure cannot reveal an open mission or be granted by ordinary player',()=>{
 const k=make();secret(k);
 assert.throws(()=>cmd(k,'early','strategic.disclose',{missionId:'secret'}),/closed/);
 assert.throws(()=>cmd(k,'fake','strategic.disclose',{missionId:'secret'},actor('pilot')),e=>e.code==='FORBIDDEN')
});
test('player dispatch filters background secret results and full internal events, retaining own authorized claim',()=>{
 const d=def();d.director.simulation.drawBps=0;d.director.simulation.botPolicies.locked.enabled=true;
 d.director.simulation.botPolicies.locked.weights={attack:0,defense:0,site:100,recovery:0};
 d.director.simulation.factionStrength={'blue-one':1000,'red-one':1};
 const k=make({definition:d});secret(k);
 const r=k.playerDispatch({id:'wait',type:'world.wait',args:{actorId:'wing'}},'wing');
 assert.ok(Object.values(k.snapshot().war.battles).some(b=>b.missionId==='secret'&&b.actorId==='locked'));
 assert.ok(!JSON.stringify(r).includes('"secret"'));assert.ok(!r.events.some(e=>e.type==='director.cycle'||e.type==='facility.cycle'));
 assert.ok(!journal(k,'wing').some(e=>e.payload.missionId==='secret'));
 const l=make();secret(l);
 const receipt=l.playerDispatch({id:'own',type:'battle.claim',args:{actorId:'pilot',battleId:'own',missionId:'secret',teammates:[],source:'mock'}},'pilot');
 assert.equal(receipt.value.request.battleId,'own');
 assert.throws(()=>l.playerDispatch({id:'forged',type:'battle.claim',args:{actorId:'wing',battleId:'x',missionId:'secret',teammates:[],source:'mock'}},'wing'),/Player action unavailable/)
});
test('history audience is frozen; joining new faction does not retroactively reveal undisclosed results',()=>{
 const k=make();secret(k);claim(k);start(k);finish(k);
 cmd(k,'grant','strategic.grant_clearance',{actorId:'wing',factionId:'blue-one'});
 assert.ok(!journal(k,'wing').some(e=>e.payload.missionId==='secret'));
 cmd(k,'leave','actor.leave',{actorId:'pilot'},actor('pilot'));
 assert.ok(journal(k).some(e=>e.payload.missionId==='secret'));assert.equal(k.playerView('pilot').strategic.cleared,false)
});
test('saved strategic state validates operation linkage, grant use, control provenance and event audience coverage',()=>{
 const k=make();advance(k,3);activate(k);open(k,{grantId:'route-grant-1'});
 const s=k.snapshot();assert.deepEqual(make({saved:s}).snapshot(),s);
 for(const alter of [
  v=>v.strategic.operations.remote.cost++,
  v=>v.strategic.grants['route-grant-1'].status='open',
  v=>delete v.strategic.audiences['1'],
  v=>v.strategic.clearances.wing={actorId:'wing',factionId:'blue-two',campId:'blue'}
 ]){const v=structuredClone(s);alter(v);assert.throws(()=>make({saved:v}))}
});
test('disk failure rolls back charged effect, public expenditure, war tasks and visibility metadata',()=>{
 const tmp=mkdtempSync(join(tmpdir(),'owdt-strategic-'));
 try{
  const store=localSaveStore(join(tmp,'world.json'));let fail=false;
  const k=make({persist:s=>{if(fail)throw Error('disk failure');store.persist(s)}});
  advance(k,3);activate(k);const before=k.snapshot();fail=true;
  assert.throws(()=>open(k,{grantId:'route-grant-1'}),/disk failure/);assert.deepEqual(k.snapshot(),before);assert.deepEqual(store.read(),before);
  const l=make({saved:store.read(),persist:store.persist});open(l,{grantId:'route-grant-1'});
  assert.equal(operation(l).cost,20);assert.equal(grant(l).status,'used')
 }finally{rmSync(tmp,{recursive:true,force:true})}
});
test('bad strategic content rejects missing dependencies, unsafe routes, occupied puppet slots and secret front templates',()=>{
 for(const alter of [
  d=>delete d.governance,
  d=>d.strategic.routes[0].relayId='missing',
  d=>d.strategic.abilities[0].discount=81,
  d=>d.strategic.abilities[1].puppetByArsenal['red-kit']='blue-two',
  d=>d.strategic.routes[0].attackTemplateId='restricted-scout',
  d=>d.strategic.initialClearances.push('deputy')
 ]){const d=def();alter(d);assert.throws(()=>make({definition:d}))}
});

test('reserved puppet slots do not count as political seats or keep an empty camp alive',()=>{
 const k=make();
 cmd(k,'peace','proposal.create',{actorId:'pilot',proposalId:'p',action:action('diplomacy.set_relation',{a:'blue',b:'red',status:'ceasefire',ttl:3})},actor('pilot'));
 const ch=k.snapshot().governance.proposals.p.chambers.find(c=>c.id==='red');
 assert.deepEqual(ch.seats.map(s=>s.id),['red-one']);
 assert.ok(!k.playerView('pilot').governance.directory.some(f=>f.id==='red-puppet'));
 cmd(k,'terminate','faction.terminate',{factionId:'red-one',successorFactionId:null,reason:'test'});
 assert.equal(k.snapshot().camps.red.status,'archived');
 assert.equal(k.snapshot().factions['red-puppet'].status,'normal')
});
test('controlled puppet territory remains in the war after its controlling faction terminates, without false political seats',()=>{
 const k=make();advance(k,2);activate(k,'mind-tower','zone-b');
 cmd(k,'terminate','faction.terminate',{factionId:'red-one',successorFactionId:null,reason:'test'});
 assert.equal(k.snapshot().camps.red.status,'active');assert.equal(owner(k,'zone-b'),'red-puppet');
 assert.equal(control(k).networkOnline,false);
 cmd(k,'liberate','strategic.open_liberation',{operationId:'lib',controlId:'control-1',factionId:'blue-two',originRegionId:'zone-h'});
 claim(k,'lib','helper','lib-attack');start(k,'lib');finish(k,'lib');
 assert.equal(owner(k,'zone-b'),'blue-two');assert.equal(k.snapshot().camps.red.status,'archived')
});
test('administrative puppet slots cannot recruit human actors or move to unrelated camps',()=>{
 const k=make();const before=k.snapshot();
 assert.throws(()=>cmd(k,'invite','invitation.issue',{invitationId:'puppet',actorId:'free',factionId:'red-puppet',requiresRescue:false}),/Invitation conflict/);
 assert.throws(()=>cmd(k,'move','faction.move',{factionId:'red-puppet',campId:'blue'}),/Reserved puppet/);
 assert.throws(()=>cmd(k,'split','faction.independent',{factionId:'red-puppet',campId:'puppet-camp',name:'Puppet',color:'#123456'}),/Reserved puppet/);
 assert.deepEqual(k.snapshot(),before)
});
test('a restricted template that excludes proxy execution also excludes proxy teammates',()=>{
 const d=def();d.strategic.secretTemplates[0].allowProxy=false;
 const k=make({definition:d});secret(k);
 assert.throws(()=>claim(k,'team','pilot','secret',{teammates:['deputy']}),/forbids proxy/);
 claim(k,'single');assert.equal(k.battle('single').status,'issued')
});
test('defender operation summary does not expose hidden launch base, fees or discount grant',()=>{
 const d=def();d.initial.actors.push({id:'red-human',kind:'human',name:'Red Human',callsign:'Red',factionId:'red-one',experience:0,funds:100,stock:{}});
 const k=make({definition:d});open(k);
 const a=k.playerView('pilot').strategic.operations[0],b=k.playerView('red-human').strategic.operations[0];
 assert.equal(a.originRegionId,'zone-a');assert.equal(a.cost,80);assert.equal(b.targetRegionId,'zone-e');
 for(const key of ['originRegionId','cost','grantId','policyId','attackId'])assert.ok(!Object.hasOwn(b,key))
});
test('secret result projected through player history keeps original actor name and not current renamed identity',()=>{
 const k=make();secret(k);claim(k);start(k);finish(k);
 cmd(k,'rename','actor.rename',{actorId:'pilot',name:'New name',callsign:'New call'},actor('pilot'));
 const result=journal(k).find(e=>e.type==='battle.settled'&&e.payload.missionId==='secret');
 assert.equal(result.payload.actorName,'Pilot');assert.equal(result.payload.callsign,'Pilot');
 assert.equal(k.playerView('pilot').commander.name,'New name');
 const page=k.playerHistory('pilot',{limit:1});
 assert.equal(page.items.length,1);assert.ok(page.next!==null);
 assert.ok(k.playerHistory('pilot',{after:page.next}).items.every(e=>e.sequence>page.next))
});
test('strategic expense reason cannot be impersonated through ordinary ledger transfer',()=>{
 const k=make(),before=k.snapshot();
 assert.throws(()=>cmd(k,'forge','economy.transfer',{from:'faction:blue-one',to:'actor:pilot',asset:'funds',amount:1,reason:'strategic_operation'}),/Reserved ledger reason/);
 assert.deepEqual(k.snapshot(),before)
});
