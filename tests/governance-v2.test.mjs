import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {WorldKernel,loadKernelPackage,localSaveStore} from '../packages/core/v2/index.mjs';
const dir=fileURLToPath(new URL('./fixtures/governance-v2/',import.meta.url));
const map=JSON.parse(readFileSync(join(dir,'map.json'),'utf8')),pkg=loadKernelPackage(dir,map);
const operator={kind:'operator'},actor=actorId=>({kind:'actor',actorId}),clock=()=>1700000000000;
function def(){
 const d=structuredClone(pkg.definition);
 d.director.fronts.maxNewPerTick=0;
 for(const b of d.initial.actors.filter(a=>a.kind==='bot'))d.director.simulation.botPolicies[b.id]={enabled:false,skill:100,followBps:0,weights:{attack:100,defense:100,site:100,recovery:100}};
 d.governance.botYesBps=10000;d.governance.botFollowBps=0;
 return d
}
const make=(opts={})=>new WorldKernel({...pkg,definition:def(),campaignId:'gov-test',clock,...opts});
const cmd=(k,id,type,args,p=operator)=>k.dispatch({id,type,args},p);
const prop=(k,id='p')=>k.snapshot().governance.proposals[id];
const funds=(k,id='blue-one')=>k.snapshot().factions[id].funds;
const advance=(k,id='advance',ticks=1)=>cmd(k,id,'world.advance',{ticks});
const create=(k,action,id='p',actorId='pilot')=>cmd(k,'create-'+id,'proposal.create',{actorId,proposalId:id,action},actor(actorId));
const vote=(k,id='p',actorId='pilot',chamberId='blue-one',choice='yes',chamberKind='faction')=>cmd(k,'vote-'+id+'-'+actorId+'-'+chamberId,'proposal.vote',{actorId,proposalId:id,chamberKind,chamberId,choice},actor(actorId));
const execute=(k,id='p',actorId='pilot')=>cmd(k,'execute-'+id,'proposal.execute',{actorId,proposalId:id},actor(actorId));
const act=(type,args)=>({type,args});
const transfer=(amount=30,to='faction:blue-two')=>act('economy.transfer',{from:'faction:blue-one',to,asset:'funds',amount,reason:'approved_transfer'});
const control=(k,regionId,factionId,id='control')=>cmd(k,id,'region.set_owner',{regionId,factionId,reason:'test_control'});
const share=(from='blue-two',to='blue-one',regionIds=['zone-c'],ttl=5,shareId='intel')=>act('diplomacy.intel_share',{shareId,fromFactionId:from,toFactionId:to,regionIds,ttl});
const see=(k,regionId,actorId='pilot')=>k.playerView(actorId).regions.find(r=>r.regionId===regionId);
const proposeOwn=(k,action,id='p')=>{create(k,action,id);vote(k,id)};
const joint=()=>act('diplomacy.joint_operation',{factionId:'blue-one',partnerFactionId:'blue-two',missionId:'joint',templateId:'standard',contestId:'front-c',side:'attack',ttl:5,maxCompletions:10});
function soloElectorate(d){
 // Pilot has three votes; both autonomous local BOTs have one each.
 d.initial.actors.find(a=>a.id==='pilot').experience=8;
 return d
}
function publishAction(id='task',planId='field-bounty'){
 return act('contract.publish',{contractId:'contract-'+id,planId,payer:'faction:blue-one',mission:{missionId:id,templateId:'standard',target:{kind:'contest',contestId:'front-c',side:'attack'},factionIds:['blue-one'],ttl:5,maxCompletions:3}})
}
test('governance is opt-in; original offices, relations and local view are initialized',()=>{
 const k=make(),v=k.playerView('pilot');
 assert.equal(v.governance.office.representative,'pilot');assert.deepEqual(v.governance.office.officers,['locked']);
 assert.equal(v.governance.relations['blue-one:blue-two'],'close');assert.equal(v.faction.funds,300);
 const d=def();delete d.governance;const l=make({definition:d});assert.throws(()=>l.playerView('pilot'),/not enabled/);
});
test('proposal electorate freezes rank weights, excludes proxy BOTs and does not auto-vote for proposer',()=>{
 const k=make();
 create(k,act('facility.destroy',{facilityId:'oil-base'}));
 const ch=prop(k).chambers[0];assert.deepEqual(ch.seats.map(v=>v.id),['locked','pilot','scout']);assert.deepEqual(ch.seats.map(v=>v.weight),[1,1,1]);assert.ok(ch.seats.every(v=>v.vote===null));
 cmd(k,'xp','actor.award_experience',{actorId:'pilot',amount:8});vote(k);
 assert.equal(prop(k).chambers[0].seats.find(v=>v.id==='pilot').weight,1);
 assert.equal(prop(k).status,'open');
 assert.throws(()=>vote(k,'p','pilot','blue-two'),/No voting seat/);
 assert.throws(()=>execute(k),/not approved/);
 advance(k);assert.equal(prop(k).status,'executed');assert.equal(k.snapshot().facilities.instances['oil-base'].status,'destroyed')
});
test('weighted majority is strict; no vote, abstention and tie do not pass',()=>{
 const d=def();d.governance.botYesBps=0;
 const k=make({definition:d});proposeOwn(k,act('facility.destroy',{facilityId:'oil-base'}));
 advance(k);assert.equal(prop(k).status,'rejected');assert.equal(k.snapshot().facilities.instances['oil-base'].status,'active');
 const l=make({definition:soloElectorate(def())});
 proposeOwn(l,act('facility.disable',{facilityId:'oil-base'}));assert.equal(prop(l).status,'approved');execute(l);assert.equal(prop(l).status,'executed');
});
test('approved domestic action executes once; replay cannot repeat public spending',()=>{
 const k=make({definition:soloElectorate(def())});
 proposeOwn(k,transfer(30,'actor:pilot'));const before=k.snapshot();assert.equal(prop(k).status,'approved');
 assert.equal(before.actors.pilot.funds,120);assert.equal(funds(k),300);
 const receipt=execute(k);assert.equal(prop(k).status,'executed');assert.equal(funds(k),270);assert.equal(k.snapshot().actors.pilot.funds,150);
 assert.deepEqual(execute(k),receipt);assert.equal(funds(k),270);
 assert.throws(()=>cmd(k,'second','proposal.execute',{actorId:'pilot',proposalId:'p'},actor('pilot')),/not approved/)
});
test('ordinary member cannot propose another faction treasury withdrawal, arbitrary flag, capture or office',()=>{
 const k=make(),before=k.snapshot();
 for(const action of [
  act('economy.transfer',{from:'faction:blue-two',to:'actor:pilot',asset:'funds',amount:10,reason:'steal'}),
  act('region.set_owner',{regionId:'zone-c',factionId:'blue-one',reason:'cheat'}),
  act('flag.set',{key:'cheat',value:true}),
  act('facility.destroy',{facilityId:'original-factory'}),
  act('governance.appoint',{factionId:'blue-two',representative:'pilot',officers:[]}),
  act('facility.grant_permit',{factionId:'blue-two',templateId:'special-factory'}),
  act('economy.transfer',{from:'faction:blue-one',to:'actor:helper',asset:'funds',amount:10,reason:'bypass'})
 ])assert.throws(()=>create(k,action,'forged'));
 assert.deepEqual(k.snapshot(),before)
});
test('bilateral transfer needs both faction majorities, with actual ledger transfer',()=>{
 const k=make({definition:soloElectorate(def())});
 proposeOwn(k,transfer());assert.equal(prop(k).status,'open');assert.equal(funds(k,'blue-two'),200);
 assert.deepEqual(prop(k).chambers.map(c=>c.id),['blue-one','blue-two']);
 vote(k,'p','helper','blue-two');assert.equal(prop(k).status,'approved');execute(k);
 assert.equal(funds(k),270);assert.equal(funds(k,'blue-two'),230);assert.equal(k.ledger().items[0].amount,30)
});
test('counterparty rejects bilateral transfer; no debit and no automatic war',()=>{
 const k=make({definition:soloElectorate(def())});
 proposeOwn(k,transfer());vote(k,'p','helper','blue-two','no');
 assert.equal(prop(k).status,'rejected');assert.equal(funds(k),300);assert.equal(k.relation('blue','red'),'hostile')
});
test('approved proposal with changed treasury fails closed; partial action rolls back and no fake history',()=>{
 const d=soloElectorate(def());const k=make({definition:d});
 proposeOwn(k,transfer(300,'actor:pilot'));
 cmd(k,'drain','economy.transfer',{from:'faction:blue-one',to:'actor:pilot',asset:'funds',amount:10,reason:'prior_spend'});
 const before=k.snapshot(),r=execute(k);
 assert.equal(r.value.status,'canceled');assert.equal(funds(k),290);assert.equal(k.snapshot().actors.pilot.funds,130);
 assert.deepEqual(k.snapshot().economy,before.economy);assert.equal(r.events.length,1);assert.equal(r.events[0].type,'governance.closed')
});
test('failed funded mission publication restores mission, escrow, ledger and emitted events',()=>{
 const d=soloElectorate(def()),k=make({definition:d});
 proposeOwn(k,publishAction('unfunded','field-investment'));
 const before=k.snapshot();execute(k);
 assert.equal(prop(k).status,'canceled');assert.deepEqual(k.snapshot().war,before.war);assert.deepEqual(k.snapshot().economy,before.economy);
 assert.ok(!k.history({type:'mission.published'}).items.some(e=>e.payload.missionId==='unfunded'))
});
test('approved facility action is canceled when target changes controller before execution',()=>{
 const k=make({definition:soloElectorate(def())});
 proposeOwn(k,act('facility.destroy',{facilityId:'oil-base'}));control(k,'zone-a','blue-two');
 execute(k);assert.equal(prop(k).status,'canceled');assert.equal(k.snapshot().facilities.instances['oil-base'].status,'disabled')
});
test('frozen uncast seat is revoked when member is recruited; release never restores that vote',()=>{
 const d=def();d.initial.actors.find(a=>a.id==='pilot').experience=3;const k=make({definition:d});
 create(k,act('facility.disable',{facilityId:'oil-base'}));
 cmd(k,'recruit','squad.recruit',{actorId:'pilot',botId:'scout'},actor('pilot'));
 assert.equal(prop(k).chambers[0].seats.find(v=>v.id==='scout').revoked,true);
 cmd(k,'release','squad.release',{actorId:'pilot',botId:'scout'},actor('pilot'));
 assert.equal(prop(k).chambers[0].seats.find(v=>v.id==='scout').revoked,true);
 vote(k);advance(k);assert.equal(prop(k).status,'executed')
});
test('appointed officer must relinquish office before personal recruitment; proxy cannot be appointed',()=>{
 const d=def();d.initial.actors.find(a=>a.id==='pilot').experience=3;
 d.governance.initialOffices['blue-one'].officers.push('scout');const k=make({definition:d});
 assert.throws(()=>cmd(k,'recruit','squad.recruit',{actorId:'pilot',botId:'scout'},actor('pilot')),/relinquish office/);
 assert.throws(()=>cmd(k,'appoint-proxy','governance.appoint',{factionId:'blue-one',representative:'deputy',officers:[]}),/Ineligible/);
 cmd(k,'handover','governance.appoint',{factionId:'blue-one',representative:'pilot',officers:['locked']});
 cmd(k,'recruit','squad.recruit',{actorId:'pilot',botId:'scout'},actor('pilot'));assert.equal(k.snapshot().actors.scout.proxyOf,'pilot')
});
test('member departure vacates office and revokes uncast seat; prior legitimate vote remains',()=>{
 const k=make();create(k,act('facility.disable',{facilityId:'oil-base'}));vote(k);
 cmd(k,'leave','actor.leave',{actorId:'pilot'},actor('pilot'));
 assert.equal(k.snapshot().governance.offices['blue-one'].representative,null);
 assert.equal(prop(k).chambers[0].seats.find(v=>v.actorId==='pilot').vote,'yes');
 assert.equal(k.playerView('pilot').governance.office,null)
});
test('daily officer authorization is bounded per faction and does not permit major or foreign actions',()=>{
 const k=make();cmd(k,'daily','governance.daily',{actorId:'pilot',action:publishAction()},actor('pilot'));
 assert.equal(funds(k),225);assert.equal(k.snapshot().governance.daily['blue-one'].spent,75);
 assert.throws(()=>cmd(k,'over','governance.daily',{actorId:'pilot',action:publishAction('second')},actor('pilot')),/budget/);
 assert.throws(()=>cmd(k,'major','governance.daily',{actorId:'pilot',action:act('facility.destroy',{facilityId:'oil-base'})},actor('pilot')));
 advance(k,'next');cmd(k,'new-cycle','governance.daily',{actorId:'pilot',action:publishAction('second')},actor('pilot'));
 assert.equal(k.snapshot().governance.daily['blue-one'].spent,75)
});
test('non-officer cannot use daily action; officer can issue ordinary invitation but not unlock rescue',()=>{
 const d=def();d.governance.initialOffices['blue-one'].representative=null;const k=make({definition:d});
 const action=act('invitation.issue',{invitationId:'recruit',actorId:'free',factionId:'blue-one',requiresRescue:false});
 assert.throws(()=>cmd(k,'daily','governance.daily',{actorId:'pilot',action},actor('pilot')),/Officer/);
 cmd(k,'appoint','governance.appoint',{factionId:'blue-one',representative:'pilot',officers:[]});
 cmd(k,'invite','governance.daily',{actorId:'pilot',action},actor('pilot'));
 assert.equal(k.snapshot().invitations.recruit.ready,true);
 assert.throws(()=>cmd(k,'rescue','governance.daily',{actorId:'pilot',action:act('invitation.issue',{invitationId:'rescue',actorId:'helper',factionId:'blue-one',requiresRescue:true})},actor('pilot')),/requires proposal/)
});
test('camp decisions use one vote per faction rather than representative rank',()=>{
 const k=make({definition:soloElectorate(def())});
 create(k,act('diplomacy.set_relation',{a:'blue',b:'red',status:'ceasefire',ttl:3}));
 assert.deepEqual(prop(k).chambers.map(c=>[c.kind,c.id,c.seats.length]),[['camp','blue',2],['camp','red',1]]);
 vote(k,'p','pilot','blue','yes','camp');assert.equal(prop(k).status,'open');assert.equal(prop(k).chambers[0].seats[0].weight,1);
 vote(k,'p','helper','blue','yes','camp');assert.equal(prop(k).status,'open');
 advance(k);assert.equal(prop(k).status,'executed');assert.equal(k.relation('blue','red'),'ceasefire');
 assert.equal(k.snapshot().governance.ceasefires['blue:red'].expiresAt,4);
 advance(k,'expiry',3);assert.equal(k.relation('blue','red'),'neutral')
});
test('declaration of hostility requires origin camp approval, not opponent approval',()=>{
 const k=make();cmd(k,'neutral','camp.set_relation',{a:'blue',b:'red',status:'neutral'});
 create(k,act('diplomacy.set_relation',{a:'blue',b:'red',status:'hostile',ttl:0}));
 assert.equal(prop(k).chambers.length,1);
 vote(k,'p','pilot','blue','yes','camp');assert.equal(prop(k).status,'open');
 vote(k,'p','helper','blue','yes','camp');execute(k);assert.equal(k.relation('blue','red'),'hostile')
});
test('camp representative replacement cannot inherit an uncast frozen seat',()=>{
 const k=make();create(k,act('diplomacy.set_relation',{a:'blue',b:'red',status:'neutral',ttl:0}));
 cmd(k,'replace','governance.appoint',{factionId:'blue-one',representative:'locked',officers:[]});
 const seat=prop(k).chambers[0].seats.find(v=>v.id==='blue-one');
 assert.equal(seat.actorId,'pilot');assert.equal(seat.revoked,true);assert.equal(prop(k).status,'rejected')
});
test('joining requires faction approval and destination camp approval; independence needs own faction only',()=>{
 const k=make({definition:soloElectorate(def())});cmd(k,'neutral','camp.set_relation',{a:'blue',b:'red',status:'neutral'});
 proposeOwn(k,act('faction.move',{factionId:'blue-one',campId:'red'}));
 assert.deepEqual(prop(k).chambers.map(c=>c.kind),['faction','camp']);assert.equal(prop(k).status,'open');
 advance(k);assert.equal(prop(k).status,'executed');assert.equal(k.snapshot().factions['blue-one'].campId,'red');assert.equal(k.snapshot().factions['blue-one'].arsenalId,'blue-kit');
 proposeOwn(k,act('faction.independent',{factionId:'blue-one',campId:'independent',name:'Independent',color:'#123456'}),'split');
 assert.equal(prop(k,'split').status,'approved');execute(k,'split');assert.equal(k.snapshot().factions['blue-one'].campId,'independent')
});
test('camp membership changes invalidate pending camp-wide proposals and faction termination closes domestic proposals',()=>{
 const k=make();create(k,act('diplomacy.set_relation',{a:'blue',b:'red',status:'neutral',ttl:0}),'camp');
 create(k,act('facility.disable',{facilityId:'oil-base'}),'local');
 cmd(k,'split','faction.independent',{factionId:'blue-two',campId:'new-camp',name:'New',color:'#abcd12'});
 assert.equal(prop(k,'camp').status,'canceled');assert.equal(prop(k,'local').status,'open');
 cmd(k,'end','faction.terminate',{factionId:'blue-one',successorFactionId:null,reason:'test'});
 assert.equal(prop(k,'local').status,'canceled');assert.equal(k.playerView('pilot').governance.proposals.length,0)
});
test('unvoted proposal expires with no debit; pause prevents automatic votes',()=>{
 const d=def();d.governance.proposalTicks=1;const k=make({definition:d});
 create(k,transfer());cmd(k,'pause','world.pause',{});assert.throws(()=>advance(k),/paused/);
 assert.equal(prop(k).status,'open');cmd(k,'resume','world.resume',{});advance(k,'next');assert.equal(prop(k).status,'expired')
});
test('joint mission needs bilateral approval and preserves preselected beneficiary; closing invalidates active offers',()=>{
 const k=make({definition:soloElectorate(def())});proposeOwn(k,joint());vote(k,'p','helper','blue-two');execute(k);
 let s=k.snapshot();assert.equal(s.war.missions.joint.beneficiaryFactionId,'blue-one');assert.deepEqual(s.war.missions.joint.factionIds,['blue-one','blue-two']);
 assert.equal(s.governance.jointOperations.joint.status,'open');
 cmd(k,'end','diplomacy.close_joint',{missionId:'joint'});
 s=k.snapshot();assert.equal(s.governance.jointOperations.joint.status,'closed');assert.equal(s.war.missions.joint.status,'closed')
});
test('joint operation ends on camp change even when subsequent diplomacy becomes cooperative',()=>{
 const k=make({definition:soloElectorate(def())});proposeOwn(k,joint());vote(k,'p','helper','blue-two');execute(k);
 cmd(k,'split','faction.independent',{factionId:'blue-two',campId:'new-camp',name:'New',color:'#123456'});
 assert.equal(k.snapshot().war.missions.joint.status,'closed');
 assert.equal(k.snapshot().governance.jointOperations.joint.status,'closed');
 cmd(k,'cooperate','camp.set_relation',{a:'blue',b:'new-camp',status:'cooperative'});
 assert.equal(k.snapshot().war.missions.joint.status,'closed')
});
test('intelligence has three levels; unknown is not unowned and includes no hidden facilities or owners',()=>{
 const k=make(),a=see(k,'zone-a'),b=see(k,'zone-b'),c=see(k,'zone-c'),d=see(k,'zone-d');
 assert.equal(a.level,2);assert.equal(a.ownerFactionId,'blue-one');assert.equal(a.facility.id,'oil-base');
 assert.equal(b.level,1);assert.equal(b.ownerFactionId,'blue-two');assert.ok(!Object.hasOwn(b,'facility'));
 assert.deepEqual(c,{regionId:'zone-c',domain:'land',level:0});assert.deepEqual(d,{regionId:'zone-d',domain:'water',level:0});
 assert.equal(k.playerView('pilot').missions.some(m=>m.id==='attack-c'),true);
 assert.ok(!Object.hasOwn(k.playerView('pilot'),'economy'));assert.ok(!Object.hasOwn(k.playerView('pilot'),'history'))
});
test('radar increases current visibility and stops on disable; last known hidden observation stays stale',()=>{
 const d=def();d.facilities.placements.find(p=>p.id==='oil-base').templateId='radar-matrix';
 const k=make({definition:d});assert.equal(see(k,'zone-b').level,2);assert.equal(see(k,'zone-b').facility.id,'original-factory');
 cmd(k,'disable','facility.disable',{facilityId:'oil-base'});
 assert.equal(see(k,'zone-b').level,1);assert.ok(!Object.hasOwn(see(k,'zone-b'),'facility'));
 control(k,'zone-a','blue-two');const old=see(k,'zone-b');assert.equal(old.level,1);assert.equal(old.stale,true);assert.equal(old.ownerFactionId,'blue-two');
 control(k,'zone-b','red-one','hidden-change');assert.equal(see(k,'zone-b').ownerFactionId,'blue-two');assert.equal(see(k,'zone-b').stale,true);
 advance(k,'forget',5);assert.equal(see(k,'zone-b').level,0)
});
test('scoped intel share is bilateral, expires, and does not transfer all donor intelligence',()=>{
 const k=make({definition:soloElectorate(def())});create(k,share('blue-one','blue-two',['zone-a'],2));vote(k);vote(k,'p','helper','blue-two');execute(k);
 const a=see(k,'zone-a','helper');assert.equal(a.level,2);assert.equal(a.sourceFactionId,'blue-one');assert.equal(a.facility.id,'oil-base');
 advance(k,'expiry',2);assert.equal(see(k,'zone-a','helper').level,1);assert.ok(!Object.hasOwn(see(k,'zone-a','helper'),'facility'));
 assert.equal(k.snapshot().governance.intelShares.intel.status,'closed')
});
test('received information is not recursively redistributed through another share',()=>{
 const d=def();d.initial.camps.push({id:'green',name:'Green',color:'#236544'});d.initial.factions.push({id:'green-one',name:'Green One',campId:'green',arsenalId:'blue-kit',funds:0});d.initial.actors.find(a=>a.id==='free').factionId='green-one';
 const k=make({definition:d});
 cmd(k,'share1','diplomacy.intel_share',share('blue-one','blue-two',['zone-a'],5,'one').args);
 cmd(k,'share2','diplomacy.intel_share',share('blue-two','green-one',['zone-a'],5,'two').args);
 assert.equal(see(k,'zone-a','helper').level,2);assert.equal(see(k,'zone-a','free').level,1);assert.ok(!Object.hasOwn(see(k,'zone-a','free'),'facility'))
});
test('shared intel disappears on hostility, and no longer grants old faction access after departure',()=>{
 const k=make();cmd(k,'split','faction.independent',{factionId:'blue-two',campId:'new-camp',name:'New',color:'#123456'});
 cmd(k,'share','diplomacy.intel_share',share().args);
 assert.equal(see(k,'zone-c').level,1);cmd(k,'hostile','camp.set_relation',{a:'blue',b:'new-camp',status:'hostile'});
 assert.equal(see(k,'zone-c').level,0);assert.equal(k.snapshot().governance.intelShares.intel.status,'closed');
 cmd(k,'leave','actor.leave',{actorId:'pilot'},actor('pilot'));assert.ok(k.playerView('pilot').regions.every(r=>r.level===0));assert.equal(k.playerView('pilot').faction,null)
});
test('awaiting commander has recovery mission only, no former faction secret map or public assets',()=>{
 const k=make();cmd(k,'end','faction.terminate',{factionId:'blue-one',successorFactionId:'blue-two',reason:'test'});
 cmd(k,'offer','invitation.issue',{invitationId:'recovery',actorId:'pilot',factionId:'blue-two',requiresRescue:true});
 cmd(k,'mission','mission.publish',{missionId:'rescue',templateId:'standard',target:{kind:'recovery',invitationId:'recovery',regionId:'zone-a'},factionIds:['blue-two'],ttl:3,maxCompletions:1});
 const v=k.playerView('pilot');assert.equal(v.commander.status,'awaiting');assert.equal(v.faction,null);assert.ok(v.regions.every(r=>r.level===0));assert.deepEqual(v.missions.map(m=>m.id),['rescue'])
});
test('governance, observation and vote state reload deterministically; returned projection is a copy',()=>{
 const k=make();create(k,transfer());vote(k);
 const s=k.snapshot(),l=make({saved:s});assert.deepEqual(l.snapshot(),s);assert.deepEqual(l.playerView('pilot'),k.playerView('pilot'));
 const v=l.playerView('pilot');v.regions[0].ownerFactionId='forged';assert.notEqual(l.playerView('pilot').regions[0].ownerFactionId,'forged');
 advance(k);advance(l);assert.deepEqual(k.snapshot(),l.snapshot())
});
test('save validator rejects impossible votes, proxy officials and altered current observations',()=>{
 const k=make();create(k,transfer());const s=k.snapshot();
 for(const mutate of [
  x=>x.governance.offices['blue-one'].officers.push('deputy'),
  x=>x.governance.proposals.p.chambers[0].seats[0].weight=99,
  x=>x.governance.proposals.p.status='approved',
  x=>x.intelligence.observations['blue-one']['zone-a'].ownerFactionId='red-one',
  x=>x.intelligence.observations['blue-one']['zone-c']={level:1,observedAt:0,observedRevision:x.revision,ownerFactionId:'red-one'}
 ]){const v=structuredClone(s);mutate(v);assert.throws(()=>make({saved:v}))}
});
test('disk failure rolls back ballots, proposal execution, treasury and intelligence together',()=>{
 const tmp=mkdtempSync(join(tmpdir(),'owdt-governance-'));
 try{
  const store=localSaveStore(join(tmp,'world.json'));let fail=false;const d=soloElectorate(def());
  const k=make({definition:d,persist:s=>{if(fail)throw Error('disk failure');store.persist(s)}});
  proposeOwn(k,transfer(30,'actor:pilot'));const before=k.snapshot();fail=true;
  assert.throws(()=>execute(k),/disk failure/);assert.deepEqual(k.snapshot(),before);assert.deepEqual(store.read(),before);
  const l=make({definition:d,saved:store.read(),persist:store.persist});execute(l);assert.equal(funds(l),270);assert.deepEqual(make({definition:d,saved:store.read()}).snapshot(),l.snapshot())
 }finally{rmSync(tmp,{recursive:true,force:true})}
});
test('governance data validation rejects invalid initial offices, caps or intelligence thresholds',()=>{
 for(const mutate of [
  d=>delete d.facilities,
  d=>d.governance.initialOffices['blue-one'].officers.push('deputy'),
  d=>d.governance.votesPerTick=0,
  d=>d.governance.intel.confirmScore=0,
  d=>d.governance.initialRelations.push({a:'blue-two',b:'blue-one',level:'normal'})
 ]){const d=def();mutate(d);assert.throws(()=>make({definition:d}))}
});

test('permit sharing requires a held, explicitly transferable license and both parties approve',()=>{
 const k=make({definition:soloElectorate(def())});
 const a=act('facility.grant_permit',{factionId:'blue-one',templateId:'special-factory'});
 create(k,a,'license','helper');vote(k,'license','helper','blue-two');vote(k,'license','pilot','blue-one');
 execute(k,'license','helper');
 assert.deepEqual(k.snapshot().facilities.permits['blue-one'],['special-factory']);
 assert.equal(prop(k,'license').status,'executed');
 const d=def();d.governance.shareablePermitTemplates=[];
 const l=make({definition:d});assert.throws(()=>create(l,a,'license','helper'),/No shareable construction permit/)
});
test('faction relation level biases autonomous ballot without changing the war or ownership model',()=>{
 for(const level of ['close','distant']){
  const d=def();d.governance.botYesBps=5000;d.governance.relationBiasBps=10000;
  d.governance.initialRelations[0].level=level;
  const k=make({definition:d});proposeOwn(k,transfer());vote(k,'p','helper','blue-two');
  advance(k);
  assert.equal(prop(k).status,level==='close'?'executed':'rejected');
  assert.equal(k.relation('blue','red'),'hostile')
 }
});
test('solo autonomous voters can follow a same-faction human ballot; coop does not privilege that human',()=>{
 for(const mode of ['solo','coop']){
  const d=def();d.config.mode=mode;d.config.clock.mode=mode==='solo'?'action-driven':'manual-window';
  d.governance.botYesBps=0;d.governance.botFollowBps=10000;
  const k=make({definition:d});proposeOwn(k,act('facility.disable',{facilityId:'oil-base'}));advance(k);
  assert.equal(prop(k).status,mode==='solo'?'executed':'rejected')
 }
});
test('automatic vote quota and execution quota bound each cycle',()=>{
 const d=def();d.governance.votesPerTick=1;d.governance.executionsPerTick=1;
 const k=make({definition:d});create(k,act('facility.disable',{facilityId:'oil-base'}),'a');create(k,transfer(10,'actor:pilot'),'b');
 advance(k,'one');assert.equal(prop(k,'a').status,'open');
 assert.equal(k.history({type:'governance.voted'}).items.length,1);
 advance(k,'two');assert.equal(prop(k,'a').status,'executed');assert.equal(prop(k,'b').status,'open');
 advance(k,'three');assert.equal(prop(k,'b').status,'open');advance(k,'four');assert.equal(prop(k,'b').status,'executed')
});
test('a nonhostile autonomous representative may recruit a crisis commander; the player alone accepts and cooldown prevents spam',()=>{
 const k=make();cmd(k,'neutral','camp.set_relation',{a:'blue',b:'red',status:'neutral'});
 cmd(k,'crisis','faction.set_status',{factionId:'blue-one',status:'crisis'});advance(k,'one');
 let offers=k.playerView('pilot').commander.invitations;
 assert.equal(offers.length,1);assert.equal(offers[0].factionId,'red-one');assert.equal(offers[0].kind,'join');assert.equal(offers[0].ready,true);
 assert.equal(k.snapshot().actors.pilot.factionId,'blue-one');
 cmd(k,'decline','invitation.decline',{actorId:'pilot',invitationId:offers[0].id},actor('pilot'));
 advance(k,'cooldown',3);assert.equal(k.playerView('pilot').commander.invitations.length,0);
 advance(k,'new');offers=k.playerView('pilot').commander.invitations;assert.equal(offers.length,1);
 cmd(k,'accept','invitation.accept',{actorId:'pilot',invitationId:offers[0].id},actor('pilot'));
 assert.equal(k.snapshot().actors.pilot.factionId,'red-one');assert.equal(k.snapshot().actors.deputy.factionId,'red-one')
});
test('offline safe reception requires legal autonomous recipient with land; rescue still leaves actor and assets intact',()=>{
 const k=make();cmd(k,'end','faction.terminate',{factionId:'blue-one',successorFactionId:null,reason:'test'});
 advance(k,'hostile');assert.equal(k.playerView('pilot').commander.invitations.length,0);
 cmd(k,'neutral','camp.set_relation',{a:'blue',b:'red',status:'neutral'});
 advance(k,'offer');const [o]=k.playerView('pilot').commander.invitations;
 assert.equal(o.kind,'recovery');assert.equal(o.ready,true);assert.equal(k.snapshot().actors.pilot.status,'awaiting');
 const funds=k.snapshot().actors.pilot.funds;
 cmd(k,'accept','invitation.accept',{actorId:'pilot',invitationId:o.id},actor('pilot'));
 assert.equal(k.snapshot().actors.pilot.status,'normal');assert.equal(k.snapshot().actors.pilot.funds,funds);
 assert.equal(k.snapshot().actors.deputy.factionId,'red-one')
});
test('coop recruitment policy does not generate solo automatic reception offers',()=>{
 const d=def();d.config.mode='coop';d.config.clock.mode='manual-window';
 const k=make({definition:d});cmd(k,'neutral','camp.set_relation',{a:'blue',b:'red',status:'neutral'});
 cmd(k,'crisis','faction.set_status',{factionId:'blue-one',status:'crisis'});advance(k);
 assert.equal(k.playerView('pilot').commander.invitations.length,0)
});
test('authorized reconnaissance snapshot does not update hidden ownership and expires; client cannot forge a report',()=>{
 const k=make(),args={factionId:'blue-one',regionId:'zone-c',level:2};
 assert.throws(()=>cmd(k,'fake','intelligence.observe',args,actor('pilot')),e=>e.code==='FORBIDDEN');
 cmd(k,'scout','intelligence.observe',args);
 const r=see(k,'zone-c');assert.equal(r.level,2);assert.equal(r.ownerFactionId,'red-one');assert.equal(r.sourceKind,'report');assert.equal(r.stale,true);
 control(k,'zone-c','blue-two');assert.equal(see(k,'zone-c').ownerFactionId,'red-one');
 assert.deepEqual(make({saved:k.snapshot()}).playerView('pilot'),k.playerView('pilot'));
 advance(k,'expire',5);assert.equal(see(k,'zone-c').level,0)
});
test('authored mission outcome rule can publish reconnaissance without automatic enemy-map revelation',()=>{
 const d=def();d.rules.push({id:'scout-report',trigger:{event:'battle.settled'},policy:'once',priority:0,when:{all:[{path:'event.payload.outcome',op:'eq',value:'win'},{path:'event.payload.actorId',op:'eq',value:'pilot'}]},commands:[act('intelligence.observe',{factionId:'blue-one',regionId:'zone-c',level:2})]});
 const k=make({definition:d});
 const r=cmd(k,'claim','battle.claim',{actorId:'pilot',battleId:'scouting',missionId:'attack-c',teammates:[],source:'mock'},actor('pilot')).value;
 cmd(k,'start','battle.start',{battleId:'scouting',requestDigest:r.requestDigest});
 cmd(k,'result','battle.settle',{battleId:'scouting',requestDigest:r.requestDigest,source:'mock',outcome:'win'});
 assert.equal(see(k,'zone-c').sourceKind,'report');assert.equal(see(k,'zone-d').level,0);
 assert.equal(k.history({type:'intelligence.observed'}).items.length,1)
});
test('Earth atlas can project per-faction unknown areas without exposing actual control',()=>{
 const atlas=JSON.parse(readFileSync(new URL('../content/maps/earth/planet.json',import.meta.url),'utf8'));
 const d=def(),r=atlas.regions.find(r=>r.domain==='land'&&r.neighbors.length);
 d.rules=[];d.war.sites=[];d.initial.owners=Object.fromEntries(atlas.regions.map(x=>[x.id,x.id===r.id?'blue-one':'red-one']));
 d.facilities.placements=[{id:'earth-radar',templateId:'radar-matrix',regionId:r.id,status:'active',grantPermitOnControl:false}];
 const k=make({definition:d,map:atlas});
 const v=k.playerView('pilot');
 assert.equal(v.regions.length,4123);assert.equal(v.regions.filter(x=>x.level===2).length,r.neighbors.length+1);
 assert.ok(v.regions.filter(x=>x.level===0).every(x=>!Object.hasOwn(x,'ownerFactionId')));
 assert.ok(v.governance.directory.every(x=>!Object.hasOwn(x,'funds')&&!Object.hasOwn(x,'regions')));
 assert.equal(v.regions.find(x=>x.regionId===r.id).ownerFactionId,'blue-one')
});

test('an automatic failed approval rolls back only its attempted action and later valid proposal still executes',()=>{
 const d=soloElectorate(def()),k=make({definition:d});
 proposeOwn(k,publishAction('unfunded','field-investment'),'a');
 proposeOwn(k,transfer(20,'actor:pilot'),'b');
 advance(k);
 assert.equal(prop(k,'a').status,'canceled');assert.equal(prop(k,'b').status,'executed');
 assert.equal(k.snapshot().war.missions.unfunded,undefined);
 assert.equal(k.snapshot().actors.pilot.funds,140);
 assert.equal(k.snapshot().tick,1)
});
test('authored reaction to approval changes actual target before automatic execution',()=>{
 const d=def();
 d.rules.push({id:'move-on-approval',trigger:{event:'governance.approved'},policy:'once',priority:0,when:{all:[]},commands:[act('region.set_owner',{regionId:'zone-a',factionId:'blue-two',reason:'test_reaction'})]});
 const k=make({definition:d});
 proposeOwn(k,act('facility.destroy',{facilityId:'oil-base'}));advance(k);
 assert.equal(prop(k).status,'canceled');assert.equal(k.snapshot().facilities.instances['oil-base'].status,'disabled')
});
test('terminal campaign closes outstanding governance agreements and expires ceasefire safely',()=>{
 const d=def();d.rules.push({id:'finish-on-tick',trigger:{event:'world.ticked'},policy:'once',priority:0,when:{all:[{path:'event.tick',op:'eq',value:1}]},commands:[act('campaign.finish',{outcome:'test'})]});
 const k=make({definition:d});
 cmd(k,'cease','diplomacy.set_relation',{a:'blue',b:'red',status:'ceasefire',ttl:1});
 cmd(k,'share','diplomacy.intel_share',share().args);
 create(k,transfer());advance(k);
 assert.equal(k.snapshot().status,'finished');assert.equal(prop(k).status,'canceled');
 assert.equal(k.snapshot().governance.intelShares.intel.status,'closed');
 assert.deepEqual(k.snapshot().governance.ceasefires,{})
});
