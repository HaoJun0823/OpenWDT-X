import test from 'node:test';
import assert from 'node:assert/strict';
import {WorldKernel} from '../packages/core/v2/index.mjs';
import {makeRegional,regionalDefinition,build,create,vote,execute,contribute,project,funds,control,advance,actor,cmd,claim,start,settle,abort,state,wallet,hold} from '../examples/regional-scenario.mjs';
const approve=k=>{create(k);vote(k);assert.equal(project(k).status,'approved')};
const total=s=>[...Object.values(s.actors),...Object.values(s.factions),...Object.values(s.economy.pools),...Object.values(s.economy.escrows),s.economy.sink].reduce((n,a)=>n+a.funds,0);
const quote=k=>k.quoteDeployment('pilot','attack-c');
test('regional hub automatically quotes 25 C, uses one fee escrow and refunds on cancel',()=>{
 const k=makeRegional();assert.deepEqual(quote(k),{fee:25,regional:{tier:'base',hubId:'oil-base',distance:2}});
 const before=wallet(k),r=claim(k,'battle').request;assert.equal(r.economy.cards.deploymentFee,25);assert.equal(hold(k,'deployment','battle').funds,25);
 assert.equal(wallet(k),before-25);abort(k,'battle');assert.equal(wallet(k),before);
});
test('disabled hub falls back to regular allied frontier 45 C; restoring returns support',()=>{
 const k=makeRegional(d=>d.initial.factions.find(f=>f.id==='blue-one').funds=100);
 cmd(k,'disable','facility.disable',{facilityId:'oil-base'});assert.equal(quote(k).regional.tier,'normal');assert.equal(quote(k).fee,45);
 cmd(k,'restore','facility.restore',{facilityId:'oil-base'});assert.equal(quote(k).fee,25);
});
test('uncovered legal mission quote is expedition, not a new attack authorization',()=>{
 const k=makeRegional(d=>{d.facilities.regionalSupport.hubs={};d.initial.owners['zone-b']='red-one';});
 assert.equal(quote(k).fee,80);assert.equal(quote(k).regional.tier,'remote');
});
test('issued fee survives hub destruction and reload; a new claim uses updated quote',()=>{
 const k=makeRegional();claim(k,'first');cmd(k,'destroy','facility.destroy',{facilityId:'oil-base'});
 assert.equal(quote(k).fee,45);assert.equal(state(k).war.battles.first.request.economy.cards.deploymentFee,25);
 const reloaded=makeRegional(()=>{},state(k));start(reloaded,'first');const r=settle(reloaded,'first');assert.equal(r.deploymentFee,25);
});
test('malformed hub or fee tiers are rejected',()=>{
 assert.throws(()=>makeRegional(d=>d.facilities.regionalSupport.hubs.refinery=7),/hub/);
 assert.throws(()=>makeRegional(d=>d.facilities.regionalSupport.fees.standard.remote=1),/fee/);
});
test('approved underfunded project waits, contributions commit to public construction exactly once',()=>{
 const k=makeRegional(),initial=total(state(k));approve(k);
 assert.equal(execute(k).value.status,'approved');assert.equal(funds(k),30);
 const a=contribute(k,50);assert.equal(a.value.contributed,50);assert.deepEqual(contribute(k,50),a);assert.equal(wallet(k),70);
 assert.equal(hold(k,'project','project').funds,50);assert.equal(funds(k),30);
 execute(k,'project','pilot','build-now');assert.equal(project(k).status,'executed');
 assert.equal(funds(k),0);assert.equal(state(k).facilities.instances['forward-hub'].ownerFactionId,'blue-one');assert.equal(state(k).facilities.instances['forward-hub'].status,'building');assert.equal(hold(k,'project','project').funds,0);assert.equal(total(state(k)),initial);
 assert.throws(()=>execute(k,'project','pilot','build-again'),/not approved/);
});
test('personal money cannot bypass vote, impersonate a donor, build privately or exceed budget',()=>{
 const k=makeRegional();create(k);assert.throws(()=>contribute(k,20),/Approved/);
 vote(k);const before=state(k);
 assert.throws(()=>contribute(k,81),/budget/);assert.throws(()=>contribute(k,10,'project','helper'),/Approved/);
 assert.throws(()=>cmd(k,'forged','project.contribute',{actorId:'pilot',proposalId:'project',amount:10},actor('helper')),/forbidden/i);
 assert.throws(()=>cmd(k,'direct','facility.build',build().args,actor('pilot')),/forbidden/i);
 assert.deepEqual(state(k),before);
});
test('capture before construction refunds personal funds and cancels project',()=>{
 const k=makeRegional(),initial=total(state(k));approve(k);contribute(k,35);
 control(k,'zone-e','red-one');assert.equal(project(k).status,'canceled');
 assert.equal(wallet(k),120);assert.equal(hold(k,'project','project').funds,0);assert.equal(total(state(k)),initial);
});
test('expired unfunded project returns contributions and does not construct',()=>{
 const k=makeRegional(d=>{d.initial.factions.find(f=>f.id==='blue-one').funds=0;d.governance.proposalTicks=2});approve(k);contribute(k,15);advance(k,'tick',2);
 assert.equal(project(k).status,'expired');assert.equal(wallet(k),120);assert.equal(hold(k,'project','project').funds,0);assert.equal(state(k).facilities.instances['forward-hub'],undefined);
});
test('one open or building public project per faction; no duplicate facility slot',()=>{
 const k=makeRegional();approve(k);assert.throws(()=>create(k,build('another'),'another'),/capacity/);
 contribute(k,50);execute(k);assert.throws(()=>create(k,build('another'),'another'),/slot|Concurrent/);
});
test('open project and escrow round trip; tampered project balance fails',()=>{
 const k=makeRegional();approve(k);contribute(k,30);
 const saved=state(k),other=makeRegional(()=>{},saved);assert.deepEqual(state(other),saved);
 saved.economy.escrows['project:project'].funds++;assert.throws(()=>makeRegional(()=>{},saved),/escrow/i);
});
test('persistence failure rolls back contribution as a single transaction',()=>{
 let fail=false;const k=new WorldKernel({...regionalDefinition(),persist:()=>{if(fail)throw Error('disk error')}});
 approve(k);const before=state(k);fail=true;assert.throws(()=>contribute(k,20),/disk error/);assert.deepEqual(state(k),before);
});

test('completed public hub restores base fee and building does not grant coverage early',()=>{
 const k=makeRegional();cmd(k,'destroy','facility.destroy',{facilityId:'oil-base'});assert.equal(quote(k).fee,45);
 approve(k);contribute(k,70);execute(k);assert.equal(quote(k).fee,45);
 advance(k,'construction',3);assert.equal(state(k).facilities.instances['forward-hub'].status,'active');assert.equal(quote(k).fee,25);
});
test('regional affordability is used by delegated BOT, not the old fixed fee',()=>{
 const k=makeRegional(d=>d.initial.actors.find(a=>a.id==='pilot').funds=30);
 cmd(k,'queue','proxy.enqueue',{actorId:'pilot',botId:'deputy',missionId:'attack-c',orderId:'order'},actor('pilot'));
 advance(k);assert.equal(wallet(k),5);assert.equal(state(k).director.orders.order.status,'completed');
});
test('eligible mission projection shows quote and only own faction project funding',()=>{
 const k=makeRegional();approve(k);contribute(k,30);
 const v=k.playerView('pilot'),other=k.playerView('helper');
 assert.equal(v.missions.find(m=>m.id==='attack-c').deploymentQuote.fee,25);
 assert.equal(v.publicProjects[0].held,30);assert.equal(v.publicProjects[0].ownContribution,30);assert.equal(v.publicProjects[0].fundingGap,20);
 assert.equal(other.publicProjects.length,0);
});
test('trusted generic transfers cannot forge reserved project ledger reasons',()=>{
 const k=makeRegional(),before=state(k);
 assert.throws(()=>cmd(k,'forge','economy.transfer',{from:'actor:pilot',to:'faction:blue-one',asset:'funds',amount:1,reason:'project_commit'}),/Reserved/);
 assert.deepEqual(state(k),before);
});
test('multiple donors fund the same project; canceled construction refunds each donor',()=>{
 const k=makeRegional(d=>{d.initial.actors.find(a=>a.id==='free').factionId='blue-one'});
 create(k);vote(k);vote(k,'project','free');assert.equal(project(k).status,'approved');
 contribute(k,15);contribute(k,25,'project','free','other-donor');
 assert.equal(hold(k,'project','project').funds,40);assert.equal(state(k).actors.free.funds,75);assert.equal(wallet(k),105);
 control(k,'zone-e','red-one');
 assert.equal(wallet(k),120);assert.equal(state(k).actors.free.funds,100);assert.equal(hold(k,'project','project').funds,0);
});
