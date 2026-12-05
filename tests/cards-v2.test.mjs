import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {WorldKernel,localSaveStore} from '../packages/core/v2/index.mjs';
import {make,exampleDefinition,clock,cmd,claim,start,settle,abort,wait,actor,state,wallet,stock,points,hold} from '../examples/economy-scenario.mjs';
const cardIds=['red-mcv','field-funding','red-reserve'];
const take=(k,id='fight')=>claim(k,id,{cardIds});
function site(k){cmd(k,'pub-site','mission.publish',{missionId:'site',templateId:'site-action',target:{kind:'site',siteId:'relay-site'},factionIds:['blue-one'],ttl:10,maxCompletions:2});}
function modified(fn,options={}){const d=exampleDefinition(options);fn(d.definition);return new WorldKernel({...d,campaignId:'economy-pilot',clock});}
function conserved(s){return Object.values(s.actors).reduce((a,x)=>a+x.funds,0)+Object.values(s.factions).reduce((a,x)=>a+x.funds,0)+Object.values(s.economy.pools).reduce((a,x)=>a+x.funds,0)+Object.values(s.economy.escrows).reduce((a,x)=>a+x.funds,0)+s.economy.sink.funds;}
test('same ledger reserves fee, MCV, two support cards and finite rewards in one claim',()=>{
 const k=make(),before=conserved(state(k)),r=take(k).request;
 assert.equal(r.arsenalId,'red-kit');assert.equal(r.economy.mcvId,'red-mcv');assert.equal(r.economy.cards.startingCredits,3000);assert.equal(wallet(k),75);assert.equal(stock(k,'red-mcv'),1);assert.equal(stock(k,'field-funding'),0);assert.deepEqual(hold(k,'support','fight').stock,{'field-funding':1,'red-reserve':1});assert.equal(hold(k,'deployment','fight').funds,45);assert.equal(conserved(state(k)),before);
});
test('cancel before confirmed start releases all gear, support cards, fees and reward reserves',()=>{
 const k=make(),before=state(k);take(k);abort(k,'fight','error');assert.equal(wallet(k),120);assert.deepEqual(state(k).actors.pilot.stock,before.actors.pilot.stock);assert.deepEqual(state(k).economy.pools,before.economy.pools);assert.deepEqual(state(k).economy.sink,before.economy.sink);assert.equal(points(k),0);assert.equal(state(k).tick,0);
});
test('confirmed start burns fee and cards exactly once; victory credits C, replacement card, XP and RP atomically',()=>{
 const k=make(),total=conserved(state(k));take(k);start(k,'fight');const begun=state(k);start(k,'fight');assert.deepEqual(state(k),begun);assert.equal(begun.economy.sink.funds,45);assert.deepEqual(begun.economy.sink.stock,{'red-mcv':1,'field-funding':1,'red-reserve':1});const r=settle(k,'fight');assert.equal(r.reward,100);assert.equal(r.deploymentFee,45);assert.deepEqual(r.cardsConsumed,cardIds);assert.equal(r.researchPoints,2);assert.equal(r.experience,1);assert.equal(wallet(k),175);assert.equal(points(k),2);assert.equal(stock(k,'field-funding'),1);assert.equal(conserved(state(k)),total);assert.equal(state(k).tick,1);
});
test('settlement replay with original or new command ID cannot duplicate C, cards, XP or RP',()=>{
 const k=make();take(k);start(k,'fight');const r=settle(k,'fight'),before=state(k);assert.deepEqual(settle(k,'fight'),r);assert.deepEqual(state(k),before);assert.deepEqual(settle(k,'fight','win','another-receipt'),r);assert.deepEqual(state(k).economy,before.economy);assert.deepEqual(state(k).actors,before.actors);assert.throws(()=>settle(k,'fight','loss','different-result'),/Conflicting result/);
});
test('solo confirmed-start abort is loss, consumes cards, advances once and grants no victory RP/card',()=>{
 const k=make();take(k);start(k,'fight');const r=abort(k,'fight').value,after=state(k);assert.equal(r.outcome,'loss');assert.equal(r.reward,10);assert.equal(wallet(k),85);assert.equal(stock(k,'field-funding'),0);assert.equal(points(k),0);assert.equal(after.tick,1);assert.equal(after.war.battles.fight.status,'settled');assert.deepEqual(abort(k,'fight').value,r);assert.deepEqual(state(k),after);
});
test('reject invalid selections and insufficient funds or stock with no partial reservation',()=>{
 const k=make(),before=state(k);for(const extra of [{cardIds:['city-strike']},{cardIds:['field-funding','field-funding']},{cardIds:['red-reserve']},{cardIds:['red-mcv','blue-reserve']},{cardIds:['red-mcv','blue-mcv']},{cardIds:['unknown']},{cardIds:['field-funding'],mcvId:'red-mcv'},{cardIds:['field-funding'],source:'external'},{mcvId:'field-funding'}]){assert.throws(()=>claim(k,'bad',extra));assert.deepEqual(state(k),before);}
 const poor=modified(d=>{d.initial.actors.find(a=>a.id==='pilot').funds=44});const p=state(poor);assert.throws(()=>take(poor));assert.deepEqual(state(poor),p);
 const empty=modified(d=>{delete d.initial.actors.find(a=>a.id==='pilot').stock['field-funding']});const q=state(empty);assert.throws(()=>take(empty));assert.deepEqual(state(empty),q);
});
test('base arsenal needs no card, free task available with zero wallet, strategic rights retained',()=>{
 const k=modified(d=>{d.initial.actors.find(a=>a.id==='pilot').funds=0});site(k);const r=claim(k,'free-site',{},'pilot','site').request;assert.equal(r.arsenalId,'blue-kit');assert.equal(r.economy.cards.deploymentFee,0);assert.equal(r.economy.mcvId,null);start(k,'free-site');settle(k,'free-site');assert.equal(wallet(k),50);assert.equal(points(k),1);assert.equal(stock(k,'city-strike'),1);
});
test('support card count/bonus are bounded and profile-matched',()=>{
 const k=modified(d=>{d.economy.items.find(x=>x.id==='field-funding').card.startingCredits=5000});const before=state(k);assert.throws(()=>take(k),/bonus exceeds/);assert.deepEqual(state(k),before);site(k);assert.throws(()=>claim(k,'fixed',{cardIds:['field-funding']},'pilot','site'),/incompatible/);
 const limited=modified(d=>{d.economy.cardRules.maxSupportCards=1});assert.throws(()=>take(limited),/Too many/);
});
test('an exhausted reward pool does not create C or cards; earned RP is independent from funding',()=>{
 const k=modified(d=>{const p=d.economy.pools.find(p=>p.id===d.economy.rewardPoolId);p.funds=0;delete p.stock['field-funding']});const r=take(k).request;assert.equal(r.economy.rewardFunds.win,0);assert.deepEqual(r.economy.rewardStock.win,{});start(k,'fight');const result=settle(k,'fight');assert.equal(result.reward,0);assert.equal(points(k),2);assert.equal(wallet(k),75);assert.equal(stock(k,'field-funding'),0);
});
test('proxy fees come from personal account; no RP to autonomous or proxy BOT',()=>{
 const k=make();cmd(k,'queue','proxy.enqueue',{actorId:'pilot',botId:'deputy',missionId:'attack-c',orderId:'order'},actor('pilot'));wait(k);assert.equal(wallet(k),75);assert.equal(points(k),0);assert.equal(state(k).economy.sink.funds,45);assert.equal(state(k).director.orders.order.status,'completed');
});
test('unfunded proxy order stays queued without aborting world tick',()=>{
 const k=modified(d=>{d.initial.actors.find(a=>a.id==='pilot').funds=10});cmd(k,'queue','proxy.enqueue',{actorId:'pilot',botId:'deputy',missionId:'attack-c',orderId:'order'},actor('pilot'));wait(k);assert.equal(wallet(k),10);assert.equal(state(k).tick,1);assert.equal(state(k).director.orders.order.status,'queued');assert.equal(state(k).economy.sink.funds,0);
});
test('autonomous BOT pays faction treasury; no duplicate personal wallet',()=>{
 const k=modified(d=>{d.director.simulation.botPolicies.scout.enabled=true});const before=state(k).factions['blue-one'].funds;wait(k);const after=state(k);assert.ok(after.factions['blue-one'].funds<before);assert.equal(after.actors.scout.funds,0);assert.equal(points(k),0);assert.equal(after.economy.sink.funds,before-after.factions['blue-one'].funds);assert.equal(wallet(k),120);
});
test('public cards reuse existing faction stock account and authorized transfer; actor cannot take public asset directly',()=>{
 const p=exampleDefinition({facilities:true});const k=new WorldKernel({...p,campaignId:'economy-pilot',clock});const args={from:'pool:'+p.definition.economy.rewardPoolId,to:'faction:blue-one',asset:'city-strike',amount:1,reason:'public_card'};assert.throws(()=>cmd(k,'bad','economy.transfer',args,actor('pilot')),/forbidden/i);cmd(k,'public','economy.transfer',args);assert.equal(state(k).factions['blue-one'].stock['city-strike'],1);cmd(k,'grant','economy.transfer',{...args,from:'faction:blue-one',to:'actor:pilot'});assert.equal(state(k).factions['blue-one'].stock['city-strike']??0,0);assert.equal(stock(k,'city-strike'),2);
});
test('snapshot round-trip preserves issued and settled card/fee/RP state; tampered RP cannot load',()=>{
 const p=exampleDefinition(),k=new WorldKernel({...p,campaignId:'economy-pilot',clock});take(k);const issued=state(k),resumed=new WorldKernel({...p,campaignId:'economy-pilot',clock,saved:issued});assert.deepEqual(state(resumed),issued);start(resumed,'fight');settle(resumed,'fight');const saved=state(resumed),again=new WorldKernel({...p,campaignId:'economy-pilot',clock,saved});assert.deepEqual(state(again),saved);saved.economy.research.actors.pilot.points++;assert.throws(()=>new WorldKernel({...p,campaignId:'economy-pilot',clock,saved}),/Research award audit/);
});
test('persistence failure rolls back all reward and RP changes; retry succeeds exactly once',()=>{
 let fail=false;const k=make({persist:()=>{if(fail)throw new Error('disk unavailable')}});take(k);start(k,'fight');const before=state(k);fail=true;assert.throws(()=>settle(k,'fight'),/disk unavailable/);assert.deepEqual(state(k),before);fail=false;settle(k,'fight');assert.equal(wallet(k),175);assert.equal(points(k),2);
});
test('optional policy with no research catalog remains valid; old item definitions are still recognized',()=>{
 const k=modified(d=>{delete d.economy.cardRules.research});take(k);start(k,'fight');const r=settle(k,'fight');assert.equal(r.researchPoints,undefined);assert.equal(state(k).economy.research,undefined);
});
test('invalid card definition and unknown template fee rejected before campaign creation',()=>{
 assert.throws(()=>modified(d=>{d.economy.cardRules.deploymentFees.unknown=5}),/Invalid card\/deployment policy/);assert.throws(()=>modified(d=>{d.economy.items.find(i=>i.id==='city-strike').profileIds=['land-random']}),/cannot be tactical/);assert.throws(()=>modified(d=>{delete d.economy.cardRules}),/Explicit cards require/);
});
test('actual localSaveStore persists fee and RP on restart and replays result once',()=>{
 const dir=mkdtempSync(join(tmpdir(),'owdt-card-'));
 try{const p=exampleDefinition(),store=localSaveStore(join(dir,'world.json'));let k=new WorldKernel({...p,campaignId:'economy-pilot',clock,persist:store.persist});take(k);start(k,'fight');k=new WorldKernel({...p,campaignId:'economy-pilot',clock,persist:store.persist,saved:store.read()});settle(k,'fight');const after=store.read();k=new WorldKernel({...p,campaignId:'economy-pilot',clock,persist:store.persist,saved:after});settle(k,'fight');assert.deepEqual(store.read(),after);assert.equal(wallet(k),175);assert.equal(points(k),2);}finally{rmSync(dir,{recursive:true,force:true})}
});
test('insufficient autonomous faction funds skip simulation without blocking the world',()=>{
 const k=modified(d=>{d.initial.factions.find(f=>f.id==='blue-one').funds=0;d.director.simulation.botPolicies.scout.enabled=true});wait(k);assert.equal(state(k).tick,1);assert.equal(state(k).factions['blue-one'].funds,0);assert.equal(state(k).economy.sink.funds,0);
});
