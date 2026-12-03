import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {WorldKernel,loadKernelPackage,localSaveStore} from '../packages/core/v2/index.mjs';
const dir=fileURLToPath(new URL('./fixtures/director-v2/',import.meta.url));
const map=JSON.parse(readFileSync(join(dir,'map.json'),'utf8')),pkg=loadKernelPackage(dir,map);
const operator={kind:'operator'},actor=actorId=>({kind:'actor',actorId});
const clock=()=>1700000000000;
const make=(options={})=>new WorldKernel({...pkg,campaignId:'director-test',clock,...options});
const def=()=>structuredClone(pkg.definition);
function cmd(k,id,type,args,principal=operator){return k.dispatch({id,type,args},principal)}
function wait(k,id='wait'){return cmd(k,id,'world.wait',{actorId:'pilot'},actor('pilot'))}
function advance(k,id='advance',ticks=1){return cmd(k,id,'world.advance',{ticks})}
function queue(k,id='order',botId='deputy',missionId='attack-c',actorId='pilot'){
 return cmd(k,'enqueue-'+id,'proxy.enqueue',{orderId:id,actorId,botId,missionId},actor(actorId))
}
function fight(k,battleId,teammates=[],missionId='attack-c',outcome='win'){
 const r=cmd(k,'claim-'+battleId,'battle.claim',{actorId:'pilot',battleId,missionId,teammates,source:'mock'},actor('pilot')).value;
 cmd(k,'start-'+battleId,'battle.start',{battleId,requestDigest:r.requestDigest});
 return cmd(k,'settle-'+battleId,'battle.settle',{battleId,requestDigest:r.requestDigest,source:'mock',outcome})
}
function noFronts(d){d.director.fronts.maxNewPerTick=0;return d}
function onlyProxy(d){
 noFronts(d);
 for(const a of d.initial.actors.filter(a=>a.kind==='bot'))d.director.simulation.botPolicies[a.id]={enabled:false,skill:100,followBps:0,weights:{attack:100,defense:100,site:100,recovery:100}};
 return d
}
function publishSite(k,id='site-bot',templateId='standard'){
 cmd(k,'publish-'+id,'mission.publish',{missionId:id,templateId,target:{kind:'site',siteId:'relay-site'},factionIds:['blue-one'],ttl:20,maxCompletions:100})
}
test('optional JSON director opens only adjacent hostile fronts at start, without simulating time zero',()=>{
 const k=make(),s=k.snapshot(),generated=Object.values(s.war.contests).filter(c=>c.id.startsWith('auto-'));
 assert.equal(s.tick,0);assert.equal(generated.length,1);assert.equal(generated[0].regionId,'zone-b');assert.equal(generated[0].attackerFactionId,'red-one');
 assert.equal(generated[0].target,30);assert.deepEqual(s.war.battles,{});
 assert.equal(Object.values(s.war.missions).filter(m=>m.target.contestId===generated[0].id).length,2);
 assert.equal(s.director.lastCycle,0);
 assert.ok(!Object.values(s.war.contests).some(c=>c.regionId==='zone-d'));
});
test('wait advances one cycle and autonomous BOTs act without a real player battle',()=>{
 const k=make();wait(k);
 const s=k.snapshot(),battles=Object.values(s.war.battles);
 assert.equal(s.tick,1);assert.equal(s.director.lastSummary.tick,1);assert.ok(s.director.lastSummary.autonomous>=1);
 assert.equal(battles.length,s.director.lastSummary.autonomous);
 assert.ok(battles.every(b=>b.source==='simulated'&&b.proxyOf===null&&b.settlement.multiplier===1&&b.settlement.reward===0));
 assert.ok(!battles.some(b=>b.actorId==='deputy'||b.actorId==='locked'));
 assert.equal(s.actors.pilot.funds,120);assert.equal(s.actors.pilot.experience,0);
 assert.equal(s.war.stats.pilot,undefined);
});
test('explicit player queue is one-shot, only the owner can enqueue and result uses shared settlement',()=>{
 const k=make({definition:onlyProxy(def())});
 assert.throws(()=>queue(k,'bad','scout'),/Not your proxy/);
 const q=queue(k);assert.equal(q.value.status,'queued');assert.equal(k.snapshot().tick,0);
 assert.throws(()=>queue(k,'another'),/capacity conflict/);
 assert.throws(()=>cmd(k,'other-cancel','proxy.cancel',{actorId:'helper',orderId:'order'},actor('helper')),/unavailable/);
 wait(k);
 const s=k.snapshot(),o=s.director.orders.order,b=s.war.battles[o.battleId];
 assert.equal(o.status,'completed');assert.equal(o.completedAt,1);assert.equal(b.actorId,'deputy');assert.equal(b.proxyOf,'pilot');
 assert.equal(b.settlement.multiplier,1);assert.equal(s.war.proxyStats.pilot[b.result.outcome],1);
 assert.equal(s.war.stats.pilot,undefined);assert.equal(s.actors.pilot.funds,120);assert.equal(s.actors.pilot.experience,0);
 wait(k,'next');assert.equal(Object.keys(k.snapshot().war.battles).length,1);
 assert.deepEqual(queue(k),q); // command ID is an idempotent receipt
});
test('manual chosen simulation outcomes are prohibited for director packages even to operator',()=>{
 const k=make();
 assert.throws(()=>cmd(k,'fake','battle.simulate',{actorId:'deputy',missionId:'attack-c',battleId:'fake',outcome:'win'}),e=>e.code==='FORBIDDEN');
 assert.throws(()=>cmd(k,'fake2','battle.simulate',{actorId:'deputy',missionId:'attack-c',battleId:'fake',outcome:'win'},actor('pilot')),e=>e.code==='FORBIDDEN');
 assert.deepEqual(k.snapshot().war.battles,{});
});
test('releasing a queued proxy cancels its order; new owner never inherits the old command',()=>{
 const k=make({definition:onlyProxy(def())});queue(k);
 cmd(k,'release','squad.release',{actorId:'pilot',botId:'deputy'},actor('pilot'));
 assert.equal(k.snapshot().director.orders.order.status,'canceled');
 cmd(k,'recruit','squad.recruit',{actorId:'pilot',botId:'deputy'},actor('pilot'));
 wait(k);assert.equal(Object.keys(k.snapshot().war.battles).length,0);
 assert.equal(k.snapshot().director.orders.order.reason,'authorization_or_target_changed');
});
test('diplomacy, dissolution, mission expiry and terminal status invalidate pending orders immediately',()=>{
 for(const [type,args] of [
  ['camp.set_relation',{a:'blue',b:'red',status:'ceasefire'}],
  ['faction.terminate',{factionId:'blue-one',successorFactionId:null,reason:'test'}],
  ['mission.close',{missionId:'attack-c',reason:'test'}],
  ['campaign.finish',{outcome:'test'}]
 ]){
  const k=make();queue(k);cmd(k,'change',type,args);
  assert.equal(k.snapshot().director.orders.order.status,'canceled')
 }
 const k=make({definition:onlyProxy(def())});
 cmd(k,'short','mission.publish',{missionId:'short',templateId:'standard',target:{kind:'site',siteId:'relay-site'},factionIds:['blue-one'],ttl:1,maxCompletions:1});
 queue(k,'expiring','deputy','short');wait(k);
 assert.equal(k.snapshot().director.orders.expiring.status,'canceled');assert.deepEqual(k.snapshot().war.battles,{});
});
test('pending proxy may accompany a real battle, skips its occupied cycle, executes next legal cycle',()=>{
 const k=make({definition:onlyProxy(def())});queue(k);
 fight(k,'human',['deputy']);
 let s=k.snapshot();assert.equal(s.tick,1);assert.equal(s.director.orders.order.status,'queued');assert.equal(s.director.lastSummary.proxy,0);
 wait(k);
 s=k.snapshot();assert.equal(s.director.orders.order.status,'completed');assert.equal(s.director.lastSummary.proxy,1);assert.equal(s.war.stats.pilot.win,1);
 assert.equal(Object.values(s.war.battles).filter(b=>b.actorId==='deputy').length,1)
});
test('pause blocks clock and queue; a valid human result defers exactly one director cycle',()=>{
 const k=make({definition:onlyProxy(def())});queue(k);
 const r=cmd(k,'claim','battle.claim',{actorId:'pilot',battleId:'battle',missionId:'attack-c',teammates:[],source:'mock'},actor('pilot')).value;
 cmd(k,'start','battle.start',{battleId:'battle',requestDigest:r.requestDigest});
 cmd(k,'pause','world.pause',{});
 assert.throws(()=>wait(k),/paused/);
 cmd(k,'settle','battle.settle',{battleId:'battle',requestDigest:r.requestDigest,source:'mock',outcome:'win'});
 assert.equal(k.snapshot().director.lastCycle,0);assert.equal(k.snapshot().director.orders.order.status,'queued');
 cmd(k,'resume','world.resume',{});
 assert.equal(k.snapshot().director.lastCycle,1);assert.equal(k.snapshot().director.orders.order.status,'completed')
});
test('coop has autonomous cycles even with zero human results; individual result does not advance',()=>{
 const d=def();d.config.mode='coop';d.config.clock.mode='manual-window';
 const k=make({definition:d});assert.throws(()=>wait(k),e=>e.code==='FORBIDDEN');
 advance(k,'window',2);
 assert.equal(k.snapshot().tick,2);assert.equal(k.snapshot().director.lastCycle,2);
 assert.ok(Object.values(k.snapshot().war.battles).every(b=>b.source==='simulated'));
 const before=Object.keys(k.snapshot().war.battles).length;fight(k,'human');
 assert.equal(k.snapshot().tick,2);assert.equal(k.snapshot().director.lastCycle,2);
 assert.equal(Object.keys(k.snapshot().war.battles).length,before+1)
});
test('single shared contest slot alternates reserved access; waiting order is not starved',()=>{
 const d=noFronts(def());d.war.limits.simulationsPerTick=2;d.war.limits.simulationsPerContest=1;d.director.autonomousMin=1;d.director.simulation.drawBps=10000;
 const k=make({definition:d});queue(k);wait(k,'one');
 assert.equal(k.snapshot().director.lastSummary.autonomous,1);assert.equal(k.snapshot().director.orders.order.status,'queued');
 wait(k,'two');assert.equal(k.snapshot().director.orders.order.status,'completed');assert.equal(k.snapshot().director.lastSummary.proxy,1);
 assert.equal(k.snapshot().director.lastSummary.autonomous,0);
});
test('unused autonomous budget may be used by proxy and vice versa, and BOT occupancy remains bounded',()=>{
 const d=onlyProxy(def());d.war.limits.simulationsPerTick=2;d.war.limits.simulationsPerContest=2;d.director.autonomousMin=2;
 const k=make({definition:d});queue(k);wait(k);
 assert.equal(k.snapshot().director.lastSummary.proxy,1);
 const a=noFronts(def());a.war.limits.simulationsPerTick=2;a.war.limits.simulationsPerContest=2;a.director.autonomousMin=1;
 const l=make({definition:a});wait(l);assert.equal(l.snapshot().director.lastSummary.autonomous,2);
 const bs=Object.values(l.snapshot().war.battles);assert.equal(new Set(bs.map(b=>b.actorId)).size,bs.length);
});
test('fair autonomous rotation prioritizes never-used or least-recently-used BOTs',()=>{
 const d=noFronts(def());d.war.limits.simulationsPerTick=1;d.war.limits.simulationsPerContest=1;d.director.autonomousMin=1;d.director.simulation.drawBps=10000;
 const k=make({definition:d});advance(k,'cycles',4);
 const bs=Object.values(k.snapshot().war.battles).sort((a,b)=>a.startedTick-b.startedTick);
 assert.equal(bs.length,4);assert.notEqual(bs[0].actorId,bs[1].actorId);assert.equal(bs[0].actorId,bs[2].actorId);assert.equal(bs[1].actorId,bs[3].actorId);
});
test('player inclination changes legal task selection, not the result multiplier',()=>{
 const d=noFronts(def());d.director.simulation.drawBps=10000;
 d.director.simulation.defaultWeights={attack:100,defense:100,site:20,recovery:100};d.director.simulation.followBps=10000;d.director.simulation.followBonus=500;d.director.simulation.urgencyBonus=0;
 const k=make({definition:d});publishSite(k);
 cmd(k,'intent','actor.set_intent',{actorId:'pilot',kind:'site'},actor('pilot'));wait(k);
 const b=Object.values(k.snapshot().war.battles).find(b=>b.actorId==='scout');
 assert.equal(b.missionId,'site-bot');assert.equal(b.result.outcome,'draw');assert.equal(b.settlement.multiplier,1);
 const l=make({definition:d});publishSite(l);cmd(l,'intent','actor.set_intent',{actorId:'pilot',kind:'attack'},actor('pilot'));wait(l);
 assert.equal(Object.values(l.snapshot().war.battles).find(b=>b.actorId==='scout').missionId,'attack-c')
});
test('valid real player settlement records inclination before the next cycle',()=>{
 const k=make({definition:onlyProxy(def())});publishSite(k);
 fight(k,'site-human',[],'site-bot','win');assert.equal(k.snapshot().director.intents.pilot.kind,'site');assert.equal(k.snapshot().director.intents.pilot.tick,0)
});
test('faction strength and BOT skill change outcome probability only, not WP multipliers',()=>{
 // Deterministic seed/campaign identifiers; compare many identical rolls
 // under two configurations, with a fixed eligible proxy and no other BOT.
 let stronger=0,weaker=0;
 for(let i=0;i<24;i++){
  for(const strong of [false,true]){
   const d=onlyProxy(def());d.director.simulation.drawBps=0;
   d.director.simulation.factionStrength={'blue-one':strong?1000:1,'red-one':100};
   const k=make({definition:d,campaignId:'strength-'+i});queue(k);wait(k);
   const b=Object.values(k.snapshot().war.battles)[0];assert.equal(b.settlement.multiplier,1);
   if(b.result.outcome==='win'){assert.equal(b.settlement.appliedWP,1);if(strong)stronger++;else weaker++}
  }
 }
 assert.ok(stronger>weaker);assert.ok(stronger>=18);assert.ok(weaker<=3)
});
test('fixed-site human-only and unsupported sea domain cannot become autonomous actions/fronts',()=>{
 const d=def();d.initial.owners['zone-d']='blue-one';
 const k=make({definition:d});publishSite(k,'human-only','site-action');
 assert.throws(()=>queue(k,'bad','deputy','human-only'),/mission unavailable/);
 advance(k,'next',3);
 const s=k.snapshot();
 assert.ok(!Object.values(s.war.contests).some(c=>c.regionId==='zone-d'));
 assert.ok(!Object.values(s.war.battles).some(b=>b.missionId==='human-only'))
});
test('generation flag and cooldown defer reopening; peace closes fronts without generating new ones',()=>{
 const d=def();d.director.fronts.enabledFlag='permit-dynamic';d.director.fronts.cooldownTicks=3;d.director.simulation.drawBps=10000;
 const k=make({definition:d});assert.equal(Object.keys(k.snapshot().war.contests).length,1);
 cmd(k,'enable','flag.set',{key:'permit-dynamic',value:true});wait(k,'open');
 const generated=Object.values(k.snapshot().war.contests).find(c=>c.id.startsWith('auto-'));
 assert.ok(generated);
 cmd(k,'close','contest.close',{contestId:generated.id,reason:'test'});
 advance(k,'cool',2);assert.equal(Object.values(k.snapshot().war.contests).filter(c=>c.regionId===generated.regionId).length,1);
 advance(k,'reopen',1);assert.equal(Object.values(k.snapshot().war.contests).filter(c=>c.regionId===generated.regionId).length,2);
 cmd(k,'peace','camp.set_relation',{a:'blue',b:'red',status:'ceasefire'});
 advance(k,'after-peace',2);assert.equal(k.overview().war.contests.length,0);
});
test('rules reacting to a simulated result are drained before further actors act',()=>{
 const d=noFronts(def());d.director.simulation.drawBps=10000;
 d.rules.push({id:'stop-after-first',trigger:{event:'battle.settled'},policy:'once',priority:1,when:{all:[{path:'event.payload.source',op:'eq',value:'simulated'}]},commands:[{type:'campaign.finish',args:{outcome:'finished-by-rule'}}]});
 const k=make({definition:d});queue(k);wait(k);
 const s=k.snapshot();assert.equal(s.status,'finished');assert.equal(Object.keys(s.war.battles).length,1);assert.equal(s.director.orders.order.status,'canceled');assert.equal(s.director.lastSummary.autonomous,1)
});
test('save reload and repeated cycle commands cannot reroll deterministic outcomes',()=>{
 const d=noFronts(def()),k=make({definition:d});queue(k);const saved=k.snapshot();
 const l=make({definition:d,saved});const a=wait(k),b=wait(l);
 assert.deepEqual(a,b);assert.deepEqual(k.snapshot(),l.snapshot());
 const after=k.snapshot();assert.deepEqual(wait(k),a);assert.deepEqual(k.snapshot(),after);
 const r=make({definition:d,saved:after});advance(r,'next',2);advance(l,'next',2);assert.deepEqual(r.snapshot(),l.snapshot())
});
test('multi-cycle operator advance and separate cycles have the same gameplay state',()=>{
 const d=noFronts(def()),a=make({definition:d}),b=make({definition:d});
 queue(a);queue(b);advance(a,'all',3);for(let i=1;i<=3;i++)advance(b,'step-'+i);
 assert.deepEqual(a.snapshot().war,b.snapshot().war);assert.deepEqual(a.snapshot().director,b.snapshot().director);
 assert.deepEqual(a.snapshot().history,b.snapshot().history)
});
test('failed disk commit rolls back generated fronts, orders and RNG; retry matches a clean run',()=>{
 const tmp=mkdtempSync(join(tmpdir(),'owdt-director-'));
 try{
  const store=localSaveStore(join(tmp,'world.json'));let fail=false;
  const k=make({persist:s=>{if(fail)throw Error('disk failed');store.persist(s)}});queue(k);
  const before=k.snapshot(),l=make({saved:before});fail=true;
  assert.throws(()=>wait(k),/disk failed/);assert.deepEqual(k.snapshot(),before);assert.deepEqual(store.read(),before);
  fail=false;assert.deepEqual(wait(k),wait(l));assert.deepEqual(store.read(),l.snapshot())
 }finally{rmSync(tmp,{recursive:true,force:true})}
});
test('director policies reject missing war, invalid budget, unknown override and fixed generated map',()=>{
 for(const alter of [
  d=>delete d.war,
  d=>d.director.autonomousMin=9,
  d=>d.director.simulation.factionStrength.unknown=50,
  d=>d.director.fronts.policies[0].attackTemplateId='site-action'
 ]){
  const d=def();alter(d);assert.throws(()=>make({definition:d}))
 }
});
test('actual Earth topology can generate bounded neighboring fronts from generic data',()=>{
 const atlas=JSON.parse(readFileSync(new URL('../content/maps/earth/planet.json',import.meta.url),'utf8'));
 const d=def();d.rules=d.rules.filter(r=>r.id!=='opening');d.war.sites=[];
 const chosen=atlas.regions.find(r=>r.domain==='land'&&r.neighbors.some(n=>atlas.regions.find(x=>x.id===n)?.domain==='land'));
 const neighbor=chosen.neighbors.find(n=>atlas.regions.find(x=>x.id===n)?.domain==='land');
 d.initial.owners=Object.fromEntries(atlas.regions.map(r=>[r.id,r.id===chosen.id?'blue-one':r.id===neighbor?'red-one':null]));
 const k=make({definition:d,map:atlas});const s=k.snapshot();
 assert.equal(Object.keys(s.regions).length,4123);
 assert.ok(k.overview().war.contests.length>0);assert.ok(k.overview().war.contests.length<=d.director.fronts.maxNewPerTick);
 for(const c of k.overview().war.contests)assert.ok(atlas.regions.find(r=>r.id===c.regionId).neighbors.some(n=>s.regions[n].ownerFactionId===c.attackerFactionId))
});

test('rank-expanded roster can queue multiple proxy tasks; per-BOT occupancy and human stats stay independent',()=>{
 const d=onlyProxy(def());d.director.simulation.drawBps=0;d.director.simulation.factionStrength={'blue-one':1000,'red-one':1};
 const k=make({definition:d});
 cmd(k,'xp','actor.award_experience',{actorId:'pilot',amount:3});
 cmd(k,'recruit','squad.recruit',{actorId:'pilot',botId:'scout'},actor('pilot'));
 queue(k,'a','deputy');queue(k,'b','scout');wait(k);
 const s=k.snapshot();assert.equal(s.director.lastSummary.proxy,2);
 assert.equal(s.director.orders.a.status,'completed');assert.equal(s.director.orders.b.status,'completed');
 assert.equal(s.actors.pilot.experience,3);assert.equal(s.war.stats.pilot,undefined);
 assert.equal(Object.values(s.war.proxyStats.pilot).slice(0,3).reduce((a,b)=>a+b,0),2)
});
test('proxy can execute authorized recovery; original Actor chooses whether to accept',()=>{
 const d=onlyProxy(def());d.director.simulation.drawBps=0;
 d.director.simulation.factionStrength={'blue-two':1000};
 const k=make({definition:d,campaignId:'proxy-rescue-1'});
 cmd(k,'collapse','faction.terminate',{factionId:'blue-one',successorFactionId:null,reason:'test'});
 cmd(k,'offer','invitation.issue',{invitationId:'rescue',actorId:'pilot',factionId:'blue-two',requiresRescue:true});
 cmd(k,'mission','mission.publish',{missionId:'rescue-mission',templateId:'standard',target:{kind:'recovery',invitationId:'rescue',regionId:'zone-a'},factionIds:['blue-two'],ttl:3,maxCompletions:1});
 queue(k,'recover','deputy','rescue-mission');wait(k);
 const s=k.snapshot();
 assert.equal(s.director.orders.recover.status,'completed');assert.equal(s.actors.pilot.status,'awaiting');
 assert.equal(s.invitations.rescue.ready,true);
 cmd(k,'accept','invitation.accept',{actorId:'pilot',invitationId:'rescue'},actor('pilot'));
 assert.equal(k.snapshot().actors.pilot.factionId,'blue-two');assert.equal(k.snapshot().actors.deputy.factionId,'blue-two')
});
test('human-only generated attack policy excludes factions without a legal human attacker',()=>{
 const d=def();d.war.templates.push({...structuredClone(d.war.templates[0]),id:'human-attack',allowBot:false});
 d.director.fronts.policies[0].attackTemplateId='human-attack';
 const k=make({definition:d});assert.equal(Object.keys(k.snapshot().war.contests).length,1)
});
test('invalid saved director clock and forged queued order cannot bypass the scheduler',()=>{
 const k=make();queue(k);wait(k);let s=k.snapshot();s.director.lastCycle=0;
 assert.throws(()=>make({saved:s}),/director counters/);
 s=k.snapshot();s.director.orders.order.botId='scout';s.director.orders.order.status='queued';
 assert.throws(()=>make({saved:s}),/Invalid queued order/)
});

test('cooperative autonomous policy does not privilege the most recent human strategic intent',()=>{
 const d=noFronts(def());d.config.mode='coop';d.config.clock.mode='manual-window';
 d.director.simulation.drawBps=10000;d.director.simulation.defaultWeights={attack:100,defense:100,site:20,recovery:100};
 d.director.simulation.followBps=10000;d.director.simulation.followBonus=500;d.director.simulation.urgencyBonus=0;
 const k=make({definition:d});publishSite(k);
 cmd(k,'intent','actor.set_intent',{actorId:'pilot',kind:'site'},actor('pilot'));advance(k);
 assert.equal(Object.values(k.snapshot().war.battles).find(b=>b.actorId==='scout').missionId,'attack-c')
});
