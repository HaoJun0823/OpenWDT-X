import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {WorldKernel,loadKernelPackage,localSaveStore} from '../packages/core/v2/index.mjs';
const dir=fileURLToPath(new URL('./fixtures/war-v2/',import.meta.url));
const map=JSON.parse(readFileSync(join(dir,'map.json'),'utf8'));
const pkg=loadKernelPackage(dir,map),operator={kind:'operator'},actor=actorId=>({kind:'actor',actorId});
const clock=()=>1700000000000;
const make=(opts={})=>new WorldKernel({...pkg,campaignId:'war-test',clock,...opts});
function cmd(k,id,type,args,principal=operator){return k.dispatch({id,type,args},principal)}
function claim(k,battleId,actorId='pilot',missionId='attack-c',teammates=[],source='mock'){
 return cmd(k,'claim-'+battleId,'battle.claim',{battleId,actorId,missionId,teammates,source},actor(actorId)).value
}
function start(k,battleId){return cmd(k,'start-'+battleId,'battle.start',{battleId,requestDigest:k.battle(battleId).requestDigest})}
function result(k,battleId,outcome='win'){
 const b=k.battle(battleId);
 return {battleId,requestDigest:b.requestDigest,source:b.source,outcome}
}
function settle(k,battleId,outcome='win'){return cmd(k,'settle-'+battleId,'battle.settle',result(k,battleId,outcome))}
function fight(k,battleId,actorId='pilot',missionId='attack-c',outcome='win',teammates=[]){
 claim(k,battleId,actorId,missionId,teammates);start(k,battleId);return settle(k,battleId,outcome)
}
function sim(k,battleId,actorId='opposition',missionId='defend-c',outcome='win'){
 return cmd(k,'sim-'+battleId,'battle.simulate',{battleId,actorId,missionId,outcome}).value
}
function open(k,contestId,regionId='zone-c',target=200,progress=0,ttl=10,attackerFactionId='blue-one'){
 return cmd(k,'open-'+contestId,'contest.open',{contestId,regionId,attackerFactionId,target,progress,ttl})
}
function publish(k,missionId,target,factionIds=['blue-one'],ttl=10,maxCompletions=100,templateId='standard'){
 return cmd(k,'publish-'+missionId,'mission.publish',{missionId,templateId,target,factionIds,ttl,maxCompletions})
}
function coop(){
 const definition=structuredClone(pkg.definition);definition.config.mode='coop';definition.config.clock.mode='manual-window';
 return make({definition})
}
test('JSON package opens a contest and reusable mission; 20 solo wins capture 200 WP exactly once',()=>{
 const k=make();
 assert.equal(k.overview('pilot').war.missions[0].id,'attack-c');
 for(let i=0;i<20;i++){
  const r=fight(k,'battle-'+i).value;
  assert.equal(r.multiplier,10);assert.equal(r.appliedWP,10);assert.equal(r.reward,120);
 }
 const s=k.snapshot();
 assert.equal(s.tick,20);assert.equal(s.war.contests['front-c'].progress,200);
 assert.equal(s.regions['zone-c'].ownerFactionId,'blue-one');
 assert.equal(s.war.contests['front-c'].reason,'captured');
 assert.equal(s.war.stats.pilot.win,20);
 assert.equal(s.actors.pilot.funds,2520);assert.equal(s.actors.pilot.experience,20);
 assert.equal(k.overview('pilot').commander.rankId,'senior');
 assert.equal(k.history({type:'region.captured'}).items.length,1);
 assert.equal(k.overview('pilot').war.missions.length,0);
});
test('cooperating faction contributes to preselected beneficiary, not the last executor',()=>{
 const k=make();
 cmd(k,'close-original','contest.close',{contestId:'front-c',reason:'test'});
 open(k,'short','zone-c',5);
 publish(k,'short-attack',{kind:'contest',contestId:'short',side:'attack'},['blue-one','blue-two']);
 const r=fight(k,'helper-win','helper','short-attack').value;
 assert.equal(r.baseWP,1);assert.equal(r.appliedWP,5);assert.equal(r.factionId,'blue-two');
 assert.equal(k.snapshot().regions['zone-c'].ownerFactionId,'blue-one');
});
test('BOT defense subtracts one WP, respects lower boundary and never advances time or adds human wins',()=>{
 const k=make();
 fight(k,'player');const r=sim(k,'defend');
 assert.equal(r.multiplier,1);assert.equal(r.appliedWP,-1);assert.equal(r.reward,0);
 assert.equal(k.snapshot().tick,1);assert.equal(k.snapshot().war.contests['front-c'].progress,9);
 assert.equal(k.snapshot().war.stats.pilot.win,1);assert.equal(k.snapshot().war.stats.opposition.win,1);
 assert.throws(()=>sim(k,'same-cycle'),/BOT already used/);
});
test('loss and draw are valid results; abort and errors are not defeats',()=>{
 const k=make();
 assert.equal(fight(k,'loss','pilot','attack-c','loss').value.reward,20);
 assert.equal(fight(k,'draw','pilot','attack-c','draw').value.reward,40);
 claim(k,'cancelled');start(k,'cancelled');
 cmd(k,'abort','battle.abort',{actorId:'pilot',battleId:'cancelled',reason:'error'},actor('pilot'));
 const s=k.snapshot();
 assert.deepEqual(s.war.stats.pilot,{win:0,loss:1,draw:1,appliedWP:0});
 assert.equal(s.tick,2);assert.equal(s.war.contests['front-c'].progress,0);assert.equal(s.actors.pilot.funds,180);
 assert.throws(()=>settle(k,'cancelled'),/not running/);
});
test('battle request is frozen, has profile/resource reference, seed, source and reward policy',()=>{
 const k=make();const b=claim(k,'freeze');
 assert.equal(b.request.profile.mapSource.kind,'generated');assert.equal(b.request.arsenalId,'blue-kit');
 assert.equal(b.request.settlementPolicy.multiplier,10);assert.equal(b.request.callsign,'Pilot');
 b.request.settlementPolicy.reward.win=999999;
 assert.equal(k.battle('freeze').request.settlementPolicy.reward.win,120);
 cmd(k,'rename','actor.rename',{actorId:'pilot',name:'New Name',callsign:'New Call'},actor('pilot'));
 start(k,'freeze');const r=settle(k,'freeze').value;
 assert.equal(r.callsign,'Pilot');assert.equal(r.reward,120);
});
test('ordinary actors cannot submit results, start, simulate, open or forge request digest',()=>{
 const k=make();claim(k,'protected');
 const b=k.battle('protected');
 for(const [type,args] of [['battle.start',{battleId:b.id,requestDigest:b.requestDigest}],['battle.settle',result(k,b.id)],['battle.simulate',{actorId:'pilot',battleId:'fake',missionId:'attack-c',outcome:'win'}],['contest.open',{contestId:'fake',regionId:'zone-c',attackerFactionId:'blue-one',target:1,progress:0,ttl:1}]]){
  assert.throws(()=>cmd(k,'forged',type,args,actor('pilot')),e=>e.code==='FORBIDDEN')
 }
 assert.throws(()=>cmd(k,'wrong-start','battle.start',{battleId:b.id,requestDigest:'a'.repeat(64)}),/cannot start/);
 start(k,b.id);
 assert.throws(()=>cmd(k,'wrong-source','battle.settle',{...result(k,b.id),source:'external'}),/does not match/);
 assert.equal(k.snapshot().tick,0);
});
test('duplicate settlement returns identical value with no second WP, reward, XP, or cycle',()=>{
 const k=make();const first=fight(k,'retry'),before=k.snapshot();
 assert.deepEqual(settle(k,'retry'),first);assert.deepEqual(k.snapshot(),before);
 const duplicate=cmd(k,'different-command','battle.settle',result(k,'retry'));
 assert.deepEqual(duplicate.value,first.value);assert.equal(duplicate.events.length,0);
 const after=k.snapshot();
 assert.equal(after.tick,before.tick);assert.deepEqual(after.actors,before.actors);assert.deepEqual(after.war,before.war);
 assert.throws(()=>cmd(k,'conflict','battle.settle',result(k,'retry','loss')),/Conflicting result/);
});
test('solo attempt freezes world advance; pause defers exactly one cycle after result',()=>{
 const k=make();claim(k,'paused');start(k,'paused');
 assert.throws(()=>cmd(k,'wait','world.wait',{actorId:'pilot'},actor('pilot')),/still active/);
 cmd(k,'pause','world.pause',{});
 const r=settle(k,'paused').value;assert.equal(r.appliedWP,10);
 assert.equal(k.snapshot().tick,0);assert.equal(k.snapshot().war.pendingAdvance,true);
 assert.throws(()=>claim(k,'other'),/paused/);
 cmd(k,'resume','world.resume',{});assert.equal(k.snapshot().tick,1);
 assert.equal(k.snapshot().war.pendingAdvance,false);
 assert.throws(()=>cmd(k,'resume-again','world.resume',{}),/Not paused/);
});
test('ownership, camp change and peace invalidate issued attempts or running world effects',()=>{
 const k=make();claim(k,'unstarted');
 cmd(k,'peace','camp.set_relation',{a:'blue',b:'red',status:'ceasefire'});
 assert.equal(k.battle('unstarted').status,'canceled');
 assert.equal(k.snapshot().war.contests['front-c'].status,'closed');
 const l=make();claim(l,'running');start(l,'running');
 cmd(l,'split','faction.independent',{factionId:'blue-one',campId:'independent',name:'Independent',color:'#123456'});
 assert.equal(l.battle('running').status,'running');
 assert.equal(l.battle('running').worldEligible,false);
 const receipt=settle(l,'running').value;
 assert.equal(receipt.worldApplied,false);assert.equal(receipt.appliedWP,0);assert.equal(receipt.reward,120);
 assert.equal(l.snapshot().regions['zone-c'].ownerFactionId,'red-one');
});
test('late cooperative result cannot capture the next front; multiple players settle independently',()=>{
 const k=coop();claim(k,'old','pilot');start(k,'old');
 claim(k,'helper','helper');start(k,'helper');
 assert.equal(settle(k,'helper').value.multiplier,1);assert.equal(k.snapshot().tick,0);
 cmd(k,'close','contest.close',{contestId:'front-c',reason:'replace'});
 open(k,'replacement','zone-c',5);publish(k,'replacement-mission',{kind:'contest',contestId:'replacement',side:'attack'});
 assert.equal(settle(k,'old').value.appliedWP,0);
 assert.equal(k.snapshot().war.contests.replacement.progress,0);
 assert.equal(k.snapshot().actors.pilot.funds,240);
});
test('deadlines run once, authored timeout effects use metadata; no world impact from expired results',()=>{
 const definition=structuredClone(pkg.definition);
 definition.rules.push({id:'timeout-rule',trigger:{event:'mission.expired'},policy:'once',priority:1,when:{all:[{path:'event.payload.missionId',op:'eq',value:'short'}]},commands:[{type:'flag.set',args:{key:'penalty-applied',value:true}}]});
 const k=make({definition});
 publish(k,'short',{kind:'site',siteId:'relay-site'},['blue-one'],1,1,'site-action');
 cmd(k,'wait','world.wait',{actorId:'pilot'},actor('pilot'));
 assert.equal(k.snapshot().war.missions.short.status,'expired');
 assert.equal(k.snapshot().flags['penalty-applied'],true);
 cmd(k,'advance','world.advance',{ticks:3});
 assert.equal(k.snapshot().ruleRuns['timeout-rule'],1);
 const c=coop();publish(c,'short',{kind:'site',siteId:'relay-site'},['blue-one'],1,1,'site-action');claim(c,'late','pilot','short');start(c,'late');
 cmd(c,'advance','world.advance',{ticks:1});
 const r=settle(c,'late').value;assert.equal(r.worldApplied,false);assert.equal(r.reward,50);assert.equal(c.snapshot().war.missions.short.completed,0);
});
test('key site uses fixed profile, does not capture region, and may require human execution',()=>{
 const k=make();publish(k,'site',{kind:'site',siteId:'relay-site'},['blue-one'],10,1,'site-action');
 assert.throws(()=>sim(k,'bot-site','deputy','site'),/not eligible/);
 const b=claim(k,'site-run','pilot','site');assert.equal(b.request.profile.mapSource.kind,'fixed');assert.equal(b.request.profile.mapSource.resourceId,'site-map');
 start(k,'site-run');const r=settle(k,'site-run').value;
 assert.equal(r.appliedWP,0);assert.equal(k.snapshot().regions['zone-b'].ownerFactionId,'blue-two');assert.equal(k.snapshot().war.missions.site.status,'completed');
});
test('rescue win unlocks real existing invitation; no free territory or duplicate resources',()=>{
 const k=make();
 cmd(k,'collapse','faction.terminate',{factionId:'blue-one',successorFactionId:null,reason:'test'});
 cmd(k,'offer','invitation.issue',{invitationId:'rescue',actorId:'pilot',factionId:'blue-two',requiresRescue:true});
 publish(k,'rescue-mission',{kind:'recovery',invitationId:'rescue',regionId:'zone-a'},['blue-two'],3,1);
 assert.throws(()=>cmd(k,'premature','invitation.accept',{actorId:'pilot',invitationId:'rescue'},actor('pilot')));
 const b=claim(k,'rescue-run','pilot','rescue-mission');assert.equal(b.request.arsenalId,'red-kit');assert.equal(b.request.factionId,null);
 start(k,'rescue-run');settle(k,'rescue-run');
 assert.equal(k.snapshot().invitations.rescue.ready,true);
 cmd(k,'accept','invitation.accept',{actorId:'pilot',invitationId:'rescue'},actor('pilot'));
 assert.equal(k.snapshot().actors.pilot.factionId,'blue-two');assert.equal(k.snapshot().actors.deputy.factionId,'blue-two');assert.equal(k.snapshot().regions['zone-a'].ownerFactionId,null);
});
test('cooperative helper can execute recovery but not force rescued actor to change faction',()=>{
 const k=coop();
 cmd(k,'collapse','faction.terminate',{factionId:'blue-one',successorFactionId:null,reason:'test'});
 cmd(k,'offer','invitation.issue',{invitationId:'rescue',actorId:'pilot',factionId:'blue-two',requiresRescue:true});
 publish(k,'rescue-mission',{kind:'recovery',invitationId:'rescue',regionId:'zone-a'},['blue-two'],3,1);
 fight(k,'helper-rescue','helper','rescue-mission');
 assert.equal(k.snapshot().actors.pilot.status,'awaiting');assert.equal(k.snapshot().invitations.rescue.ready,true);
 assert.throws(()=>cmd(k,'accept-other','invitation.accept',{actorId:'pilot',invitationId:'rescue'},actor('helper')));
});
test('teammate BOT occupies ensuing solo cycle; separate proxy simulation tracked separately',()=>{
 const k=make();fight(k,'team','pilot','attack-c','win',['deputy']);
 assert.equal(k.snapshot().war.stats.pilot.win,1);assert.equal(k.snapshot().war.stats.deputy,undefined);
 assert.throws(()=>sim(k,'same','deputy','attack-c'),/BOT already used/);
 cmd(k,'wait','world.wait',{actorId:'pilot'},actor('pilot'));
 const r=sim(k,'proxy','deputy','attack-c');
 assert.equal(r.proxyOf,'pilot');assert.equal(r.appliedWP,1);assert.equal(r.multiplier,1);
 assert.equal(k.snapshot().war.proxyStats.pilot.win,1);assert.equal(k.snapshot().war.stats.pilot.win,1);
});
test('unowned land occupation costs configured funds, consumes one cycle, creates no battle or victory',()=>{
 const definition=structuredClone(pkg.definition);definition.initial.owners['zone-b']=null;
 const k=make({definition});
 cmd(k,'occupy','region.occupy',{actorId:'pilot',regionId:'zone-b'},actor('pilot'));
 const s=k.snapshot();assert.equal(s.regions['zone-b'].ownerFactionId,'blue-one');assert.equal(s.tick,1);assert.equal(s.actors.pilot.funds,110);assert.deepEqual(s.war.battles,{});
 assert.throws(()=>cmd(k,'sea','region.occupy',{actorId:'pilot',regionId:'zone-d'},actor('pilot')),/adjacent unowned land/);
});
test('non-hostile contests, duplicate contest, domain mismatch and invalid support are rejected',()=>{
 const k=make();
 assert.throws(()=>open(k,'duplicate'),/capacity conflict/);
 assert.throws(()=>open(k,'friendly','zone-b'),/Invalid contest/);
 assert.throws(()=>publish(k,'bad',{kind:'contest',contestId:'front-c',side:'attack'},['red-one']),/Unauthorized/);
 const definition=structuredClone(pkg.definition);definition.initial.owners['zone-d']='red-one';
 const l=make({definition});open(l,'sea','zone-d');
 assert.throws(()=>publish(l,'sea-mission',{kind:'contest',contestId:'sea',side:'attack'}),/domain/);
});
test('terminal result can settle frozen personal record but cannot restart world',()=>{
 const k=make();claim(k,'last');start(k,'last');
 cmd(k,'finish','campaign.finish',{outcome:'ended'});
 assert.equal(k.battle('last').worldEligible,false);
 const r=settle(k,'last').value;assert.equal(r.appliedWP,0);assert.equal(k.snapshot().tick,0);assert.equal(k.snapshot().status,'finished');
});
test('terminal trigger on last successful battle stops auto advancement',()=>{
 const definition=structuredClone(pkg.definition);
 definition.rules.push({id:'end-on-win',trigger:{event:'battle.settled'},policy:'once',priority:0,when:{all:[{path:'event.payload.outcome',op:'eq',value:'win'}]},commands:[{type:'campaign.finish',args:{outcome:'won'}}]});
 const k=make({definition});fight(k,'winner');assert.equal(k.snapshot().status,'finished');assert.equal(k.snapshot().tick,0);
});
test('rollback and real save/reload preserve running request and one settlement',()=>{
 const tmp=mkdtempSync(join(tmpdir(),'owdt-war-'));
 try{
  const store=localSaveStore(join(tmp,'world.json'));let fail=false;
  const k=make({persist:s=>{if(fail)throw Error('disk');store.persist(s)}});
  claim(k,'running');start(k,'running');const before=k.snapshot();fail=true;
  assert.throws(()=>settle(k,'running'),/disk/);assert.deepEqual(k.snapshot(),before);assert.deepEqual(store.read(),before);
  const l=make({saved:store.read(),persist:store.persist});const r=settle(l,'running');
  const restored=make({saved:store.read(),persist:store.persist});assert.deepEqual(settle(restored,'running'),r);assert.equal(restored.snapshot().tick,1);
 }finally{rmSync(tmp,{recursive:true,force:true})}
});

test('a teammate is reusable in the next real solo battle; a technical abort releases its allocation',()=>{
 const k=make();
 fight(k,'first','pilot','attack-c','win',['deputy']);
 claim(k,'next','pilot','attack-c',['deputy']);start(k,'next');
 cmd(k,'abort-next','battle.abort',{actorId:'pilot',battleId:'next',reason:'error'},actor('pilot'));
 fight(k,'retry-next','pilot','attack-c','win',['deputy']);
 assert.equal(k.snapshot().tick,2);
 assert.throws(()=>sim(k,'already-occupied','deputy','attack-c'),/BOT already used/);
});
test('last legal recovery win preserves a bounded acceptance window across automatic advance',()=>{
 const k=make();
 cmd(k,'collapse','faction.terminate',{factionId:'blue-one',successorFactionId:null,reason:'test'});
 cmd(k,'advance','world.advance',{ticks:4});
 cmd(k,'offer','invitation.issue',{invitationId:'rescue',actorId:'pilot',factionId:'blue-two',requiresRescue:true});
 publish(k,'rescue-last',{kind:'recovery',invitationId:'rescue',regionId:'zone-a'},['blue-two'],1,1);
 fight(k,'rescue','pilot','rescue-last');
 const s=k.snapshot();
 assert.equal(s.tick,5);assert.equal(s.actors.pilot.status,'awaiting');assert.equal(s.invitations.rescue.status,'open');assert.equal(s.invitations.rescue.ready,true);
 assert.equal(s.actors.pilot.recoveryUntil,8);assert.equal(s.actors.deputy.recoveryUntil,8);
 const restored=make({saved:s});
 cmd(restored,'accept','invitation.accept',{actorId:'pilot',invitationId:'rescue'},actor('pilot'));
 assert.equal(restored.snapshot().actors.pilot.status,'normal');assert.deepEqual(restored.snapshot().war.recoveryGrace,{});
});
test('per-contest and global simulation limits count actual executions, not human rewards',()=>{
 const k=make();sim(k,'defender');sim(k,'attacker','scout','attack-c');
 assert.throws(()=>sim(k,'third','deputy','attack-c'),/Simulation budget/);
 const definition=structuredClone(pkg.definition);definition.war.limits.simulationsPerTick=1;definition.war.limits.simulationsPerContest=1;
 const l=make({definition});sim(l,'first');
 assert.throws(()=>sim(l,'second','deputy','attack-c'),/Simulation budget/);
 cmd(l,'wait','world.wait',{actorId:'pilot'},actor('pilot'));
 sim(l,'second','deputy','attack-c');assert.equal(l.snapshot().tick,1);
});

test('new authored reward, contribution and solo multiplier take effect without source changes',()=>{
 const definition=structuredClone(pkg.definition);
 definition.war.soloMultiplier=5;
 const t=definition.war.templates.find(t=>t.id==='standard');t.reward.win=17;t.contribution.win=3;t.experience.win=2;
 const k=make({definition});const r=fight(k,'custom').value;
 assert.equal(r.baseWP,3);assert.equal(r.multiplier,5);assert.equal(r.appliedWP,15);assert.equal(r.reward,17);assert.equal(r.experience,2);
 assert.equal(k.snapshot().actors.pilot.funds,137);
});
test('two simultaneous attempts for a one-win objective cannot both apply the objective',()=>{
 const k=coop();publish(k,'one-win',{kind:'site',siteId:'relay-site'},['blue-one','blue-two'],10,1,'site-action');
 claim(k,'one','pilot','one-win');start(k,'one');claim(k,'two','helper','one-win');start(k,'two');
 assert.equal(settle(k,'one').value.worldApplied,true);assert.equal(settle(k,'two').value.worldApplied,false);
 assert.equal(k.snapshot().war.missions['one-win'].completed,1);assert.equal(k.snapshot().actors.helper.funds,110);
 assert.equal(k.history({type:'mission.completed'}).items.length,1);
});
test('recovery target ownership changes require a fresh mission instead of using a stale deployment',()=>{
 const k=make();
 cmd(k,'collapse','faction.terminate',{factionId:'blue-one',successorFactionId:null,reason:'test'});
 cmd(k,'offer','invitation.issue',{invitationId:'rescue',actorId:'pilot',factionId:'blue-two',requiresRescue:true});
 publish(k,'rescue',{kind:'recovery',invitationId:'rescue',regionId:'zone-a'},['blue-two']);
 claim(k,'old-rescue','pilot','rescue');start(k,'old-rescue');
 cmd(k,'owner','region.set_owner',{regionId:'zone-a',factionId:'red-one',reason:'test'});
 assert.equal(settle(k,'old-rescue').value.worldApplied,false);assert.equal(k.snapshot().invitations.rescue.ready,false)
});
