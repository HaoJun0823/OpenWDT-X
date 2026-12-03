import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {WorldKernel,loadKernelPackage,localSaveStore} from '../packages/core/v2/index.mjs';
const dir=fileURLToPath(new URL('./fixtures/economy-v2/',import.meta.url));
const map=JSON.parse(readFileSync(join(dir,'map.json'),'utf8')),pkg=loadKernelPackage(dir,map);
const clock=()=>1700000000000;
const operator={kind:'operator'},actor=actorId=>({kind:'actor',actorId});
function def(){return structuredClone(pkg.definition)}
function quiet(){
 const d=def();
 d.director.fronts.maxNewPerTick=0;
 for(const b of d.initial.actors.filter(a=>a.kind==='bot'))d.director.simulation.botPolicies[b.id]={enabled:false,skill:100,followBps:0,weights:{attack:100,defense:100,site:100,recovery:100}};
 return d
}
const make=(options={})=>new WorldKernel({...pkg,definition:quiet(),campaignId:'economy-test',clock,...options});
const cmd=(k,id,type,args,principal=operator)=>k.dispatch({id,type,args},principal);
const wallet=(k,id='pilot')=>k.snapshot().actors[id].funds;
const faction=(k,id='blue-one')=>k.snapshot().factions[id].funds;
const pool=(k,id='mission-fund')=>k.snapshot().economy.pools[id].funds;
const stock=(k,id='pilot',item='red-mcv')=>k.snapshot().actors[id].stock[item]??0;
const escrow=(k,kind,id)=>k.snapshot().economy.escrows[kind+':'+id];
const contract=(k,id='contract')=>k.snapshot().economy.contracts[id];
function claim(k,battleId,actorId='pilot',missionId='attack-c',extra={}){
 return cmd(k,'claim-'+battleId,'battle.claim',{battleId,actorId,missionId,teammates:[],source:'mock',...extra},actor(actorId)).value
}
function start(k,battleId){return cmd(k,'start-'+battleId,'battle.start',{battleId,requestDigest:k.battle(battleId).requestDigest})}
function result(k,battleId,outcome='win'){const b=k.battle(battleId);return {battleId,requestDigest:b.requestDigest,source:b.source,outcome}}
function settle(k,battleId,outcome='win'){return cmd(k,'settle-'+battleId,'battle.settle',result(k,battleId,outcome))}
function fight(k,id,actorId='pilot',missionId='attack-c',outcome='win',extra={}){claim(k,id,actorId,missionId,extra);start(k,id);return settle(k,id,outcome).value}
function abort(k,id,actorId='pilot',reason='error'){return cmd(k,'abort-'+id,'battle.abort',{battleId:id,actorId,reason},actor(actorId))}
function open(k,planId='field-bounty',payer='faction:blue-one',contractId='contract',missionId='attack-c'){
 return cmd(k,'open-'+contractId,'contract.open',{contractId,missionId,planId,payer})
}
function publishSite(k,id='site'){return cmd(k,'publish-'+id,'mission.publish',{missionId:id,templateId:'site-action',target:{kind:'site',siteId:'relay-site'},factionIds:['blue-one'],ttl:10,maxCompletions:2})}
function queue(k,id='order',extra={}){return cmd(k,'queue-'+id,'proxy.enqueue',{orderId:id,actorId:'pilot',botId:'deputy',missionId:'attack-c',...extra},actor('pilot'))}
function wait(k,id='wait'){return cmd(k,id,'world.wait',{actorId:'pilot'},actor('pilot'))}
function transfer(k,id,from,to,amount,asset='funds',principal=operator){return cmd(k,id,'economy.transfer',{from,to,asset,amount,reason:'test_transfer'},principal)}
test('base mission rewards are reserved and released from a finite source; settlement and retry do not mint money',()=>{
 const k=make(),first=claim(k,'battle');
 assert.equal(pool(k),199880);assert.equal(escrow(k,'reward','battle').funds,120);assert.equal(wallet(k),120);
 assert.deepEqual(first.request.economy.rewardFunds,{win:120,loss:20,draw:40});
 start(k,'battle');const r=settle(k,'battle','loss'),after=k.snapshot();
 assert.equal(r.value.reward,20);assert.equal(wallet(k),140);assert.equal(pool(k),199980);assert.equal(escrow(k,'reward','battle').funds,0);
 assert.deepEqual(settle(k,'battle','loss'),r);assert.deepEqual(k.snapshot(),after);
 const again=cmd(k,'settle-again','battle.settle',result(k,'battle','loss'));assert.deepEqual(again.value,r.value);
 assert.deepEqual(k.snapshot().economy,after.economy)
});
test('an exhausted finite pool does not block basic combat; issue freezes capped reward',()=>{
 const d=quiet();d.economy.pools[0].funds=30;
 const k=make({definition:d}),req=claim(k,'first').request;
 assert.deepEqual(req.economy.rewardFunds,{win:30,loss:20,draw:30});
 start(k,'first');settle(k,'first');assert.equal(pool(k),0);
 const r=fight(k,'free');assert.equal(r.reward,0);assert.equal(r.appliedWP,10);assert.equal(wallet(k),150);assert.equal(k.snapshot().tick,2)
});
test('base stock rewards use only the verified outcome and finite stock source',()=>{
 const d=quiet();d.economy.pools[0].stock['red-mcv']=1;
 const k=make({definition:d});publishSite(k);
 claim(k,'loss','pilot','site');
 assert.equal(escrow(k,'reward','loss').stock['red-mcv'],1);
 start(k,'loss');settle(k,'loss','loss');assert.equal(stock(k),2);assert.equal(k.snapshot().economy.pools['mission-fund'].stock['red-mcv'],1);
 const r=fight(k,'win','pilot','site');assert.deepEqual(r.stockReward,{'red-mcv':1});assert.equal(stock(k),3);
 const next=fight(k,'win-two','pilot','site');assert.deepEqual(next.stockReward,{});assert.equal(stock(k),3)
});
test('MCV reservation freezes exactly one cross-arsenal choice; prestart failure refunds inventory and reward reserve',()=>{
 const k=make(),req=claim(k,'mcv','pilot','attack-c',{mcvId:'red-mcv'});
 assert.equal(req.request.arsenalId,'red-kit');assert.equal(req.request.economy.mcvId,'red-mcv');assert.equal(stock(k),1);
 assert.deepEqual(escrow(k,'gear','mcv').stock,{'red-mcv':1});assert.equal(wallet(k),120);
 abort(k,'mcv');assert.equal(stock(k),2);assert.equal(pool(k),200000);assert.deepEqual(escrow(k,'gear','mcv').stock,{});
 assert.deepEqual(k.snapshot().economy.sink.stock,{})
});
test('confirmed start consumes MCV once; post-start abort does not refund consumed gear or award a defeat',()=>{
 const k=make();claim(k,'mcv','pilot','attack-c',{mcvId:'red-mcv'});start(k,'mcv');
 assert.deepEqual(escrow(k,'gear','mcv').stock,{});assert.equal(k.snapshot().economy.sink.stock['red-mcv'],1);
 const before=k.snapshot();start(k,'mcv');assert.deepEqual(k.snapshot(),before);
 abort(k,'mcv');assert.equal(stock(k),1);assert.equal(pool(k),200000);assert.equal(wallet(k),120);assert.deepEqual(k.snapshot().war.stats,{})
});
test('unsupported external loadouts, same-arsenal items, unknown items and insufficient inventory reject atomically',()=>{
 const d=quiet();d.initial.actors.find(a=>a.id==='pilot').stock={'red-mcv':0,'blue-mcv':1};
 const k=make({definition:d}),before=k.snapshot();
 for(const extra of [{mcvId:'red-mcv',source:'external'},{mcvId:'blue-mcv'},{mcvId:'unknown'},{mcvId:'red-mcv'}]){
  assert.throws(()=>claim(k,'bad','pilot','attack-c',extra));assert.deepEqual(k.snapshot(),before)
 }
 publishSite(k);assert.throws(()=>claim(k,'fixed','pilot','site',{mcvId:'red-mcv'}),/not supported/)
});
test('simultaneous claims cannot reserve the same funds or consume the same actor stock twice',()=>{
 const d=quiet();d.config.mode='coop';d.config.clock.mode='manual-window';d.economy.pools[0].funds=120;
 const k=make({definition:d});claim(k,'one','pilot','attack-c',{mcvId:'red-mcv'});const before=k.snapshot();
 assert.throws(()=>claim(k,'two','pilot','attack-c',{mcvId:'red-mcv'}),/deployed/);assert.deepEqual(k.snapshot(),before);
 const b=claim(k,'helper','helper');assert.equal(b.request.economy.rewardFunds.win,0);
 abort(k,'one');start(k,'helper');settle(k,'helper');assert.equal(wallet(k,'helper'),60);assert.equal(pool(k),120)
});
test('bounty is funded up front, pays once per valid completion and returns the unused balance',()=>{
 const k=make();open(k);
 assert.equal(faction(k),225);assert.equal(escrow(k,'contract','contract').funds,75);
 const r=fight(k,'bounty');assert.equal(r.contract.executorFunds,25);assert.equal(r.contract.investorFunds,0);
 assert.equal(wallet(k),265);assert.equal(contract(k).completed,1);assert.equal(escrow(k,'contract','contract').funds,50);
 cmd(k,'close','contract.close',{contractId:'contract'});
 assert.equal(faction(k),275);assert.equal(escrow(k,'contract','contract').funds,0);assert.equal(contract(k).status,'closed');
 assert.throws(()=>open(k,'field-bounty','faction:blue-one','new'),/capacity conflict/)
});
test('12-win investment uses the authored 100000 cost and 144000 finite payout budget',()=>{
 const d=quiet();d.initial.factions.find(f=>f.id==='blue-one').funds=100000;
 const k=make({definition:d});open(k,'field-investment');
 assert.equal(faction(k),0);assert.equal(k.snapshot().economy.sink.funds,100000);assert.equal(escrow(k,'contract','contract').funds,144000);
 for(let i=0;i<12;i++)assert.equal(fight(k,'invest-'+i).contract.investorFunds,10000);
 assert.equal(faction(k),120000);assert.equal(wallet(k),120+12*(120+2000));
 assert.equal(pool(k,'investment-fund'),356000);assert.equal(contract(k).completed,12);assert.equal(contract(k).status,'completed');
 assert.equal(escrow(k,'contract','contract').funds,0);
 const r=fight(k,'extra');assert.equal(r.contract,null);assert.equal(faction(k),120000)
});
test('partial investment loss remains a real cost; unused payouts return to the original finite source',()=>{
 const d=quiet();d.initial.factions.find(f=>f.id==='blue-one').funds=100000;
 const k=make({definition:d});open(k,'field-investment');
 for(let i=0;i<8;i++)fight(k,'invest-'+i);
 cmd(k,'close','contract.close',{contractId:'contract'});
 assert.equal(faction(k),80000);assert.equal(pool(k,'investment-fund'),500000-8*12000);assert.equal(k.snapshot().economy.sink.funds,100000)
});
test('personal funding is rank-gated and cannot create a self-bounty or spend faction treasury',()=>{
 const k=make(),args={actorId:'pilot',contractId:'personal',missionId:'attack-c',planId:'field-bounty'};
 assert.throws(()=>cmd(k,'premature','contract.fund',args,actor('pilot')),/not authorized/);
 cmd(k,'xp','actor.award_experience',{actorId:'pilot',amount:3});
 cmd(k,'fund','contract.fund',args,actor('pilot'));assert.equal(wallet(k),45);assert.equal(faction(k),300);
 assert.equal(fight(k,'self').contract,null);const other=fight(k,'helper','helper');
 assert.equal(other.contract.payee,'actor:helper');assert.equal(other.contract.executorFunds,25);
 cmd(k,'cancel','contract.cancel',{actorId:'pilot',contractId:'personal'},actor('pilot'));
 assert.equal(wallet(k),215);assert.equal(wallet(k,'helper'),205);assert.equal(escrow(k,'contract','personal').funds,0)
});
test('only authorized system can publish and fund a new mission; insufficient capital rolls back the publication',()=>{
 const k=make(),mission={missionId:'new-mission',templateId:'standard',target:{kind:'contest',contestId:'front-c',side:'attack'},factionIds:['blue-one'],ttl:10,maxCompletions:4};
 const args={contractId:'new-contract',planId:'field-investment',payer:'faction:blue-one',mission};
 const before=k.snapshot();
 assert.throws(()=>cmd(k,'fake','contract.publish',args,actor('pilot')),e=>e.code==='FORBIDDEN');
 assert.throws(()=>cmd(k,'unfunded','contract.publish',args),/Insufficient balance/);
 assert.deepEqual(k.snapshot(),before);
 const r=cmd(k,'publish','contract.publish',{...args,planId:'field-bounty'});
 assert.equal(r.value.id,'new-contract');assert.equal(k.snapshot().war.missions['new-mission'].status,'open');assert.equal(escrow(k,'contract','new-contract').funds,75)
});
test('finite investment source cannot promise an unfunded reward or burn the deposit on failed publication',()=>{
 const d=quiet();d.economy.pools.find(p=>p.id==='investment-fund').funds=100;d.initial.factions.find(f=>f.id==='blue-one').funds=100000;
 const k=make({definition:d}),before=k.snapshot();
 assert.throws(()=>open(k,'field-investment'),/Insufficient balance/);assert.deepEqual(k.snapshot(),before)
});
test('contract reward cannot be added retroactively to an already issued battle',()=>{
 const k=make();claim(k,'old');start(k,'old');open(k);
 assert.equal(settle(k,'old').value.contract,null);assert.equal(contract(k).completed,0);
 assert.equal(fight(k,'next').contract.executorFunds,25)
});
test('running stale result preserves frozen base reward but cannot consume expired contract or mutate a front',()=>{
 const k=make();open(k);claim(k,'old');start(k,'old');
 cmd(k,'peace','camp.set_relation',{a:'blue',b:'red',status:'ceasefire'});
 assert.equal(contract(k).status,'closed');assert.equal(faction(k),300);
 const r=settle(k,'old').value;
 assert.equal(r.reward,120);assert.equal(r.contract,null);assert.equal(r.worldApplied,false);assert.equal(r.appliedWP,0);
 assert.equal(wallet(k),240);assert.equal(contract(k).completed,0)
});
test('one remaining contract slot cannot be paid to two concurrent successful battles',()=>{
 const d=quiet();d.config.mode='coop';d.config.clock.mode='manual-window';d.economy.plans[0].slots=1;
 const k=make({definition:d});open(k);
 claim(k,'one');start(k,'one');claim(k,'two','helper');start(k,'two');
 assert.equal(settle(k,'one').value.contract.executorFunds,25);assert.equal(settle(k,'two').value.contract,null);
 assert.equal(contract(k).completed,1);assert.equal(contract(k).payments.length,1);assert.equal(faction(k),275)
});
test('BOT self-bounty is excluded; authorized autonomous payout goes only to its faction treasury',()=>{
 const d=quiet();delete d.director;
 const k=make({definition:d});open(k);
 const sim=(kernel,id)=>cmd(kernel,'sim-'+id,'battle.simulate',{actorId:'scout',battleId:id,missionId:'attack-c',outcome:'win'}).value;
 assert.equal(sim(k,'self').contract,null);assert.equal(faction(k),225);assert.equal(k.snapshot().actors.scout.funds,0);
 const l=make({definition:d});open(l,'field-bounty','faction:blue-two');
 const r=sim(l,'paid');assert.equal(r.contract.payee,'faction:blue-one');assert.equal(r.contract.executorFunds,25);
 assert.equal(faction(l),325);assert.equal(l.snapshot().actors.scout.funds,0)
});
test('proxy gear is reserved in the queue; cancellation and faction changes release it',()=>{
 const k=make();queue(k,'first',{mcvId:'red-mcv'});assert.equal(stock(k),1);
 cmd(k,'cancel','proxy.cancel',{actorId:'pilot',orderId:'first'},actor('pilot'));
 assert.equal(stock(k),2);assert.deepEqual(escrow(k,'order','first').stock,{});
 queue(k,'second',{mcvId:'red-mcv'});
 cmd(k,'release','squad.release',{actorId:'pilot',botId:'deputy'},actor('pilot'));
 assert.equal(k.snapshot().director.orders.second.status,'canceled');assert.equal(stock(k),2)
});
test('proxy contract can pay its owner once and consume only the authorized MCV',()=>{
 const d=quiet();d.director.simulation.drawBps=0;d.director.simulation.factionStrength={'blue-one':1000,'red-one':1};
 d.director.simulation.botPolicies.deputy.skill=1000;
 const k=make({definition:d,campaignId:'paid-proxy'});
 cmd(k,'fund','contract.fund',{actorId:'pilot',contractId:'contract',missionId:'attack-c',planId:'proxy-investment'},actor('pilot'));
 assert.equal(wallet(k),70);queue(k,'order',{mcvId:'red-mcv'});assert.equal(stock(k),1);wait(k);
 const s=k.snapshot(),o=s.director.orders.order,b=s.war.battles[o.battleId];
 assert.equal(o.status,'completed');assert.equal(b.request.arsenalId,'red-kit');assert.equal(b.settlement.mcvConsumed,'red-mcv');
 assert.equal(b.result.outcome,'win');assert.equal(b.settlement.reward,0);assert.equal(b.settlement.contract.payee,'actor:pilot');
 assert.equal(wallet(k),130);assert.equal(stock(k),2);assert.equal(s.actors.deputy.funds,0);assert.deepEqual(s.actors.deputy.stock,{});
 assert.equal(s.actors.pilot.experience,0);assert.equal(s.war.stats.pilot,undefined);assert.equal(s.war.proxyStats.pilot.win,1);
 assert.equal(s.economy.sink.stock['red-mcv'],1);assert.deepEqual(escrow(k,'order','order').stock,{});
 wait(k,'next');assert.equal(wallet(k),130);assert.equal(contract(k).completed,1)
});
test('public contract refund happens before treasury inheritance; personal gear and funds remain with same Actor',()=>{
 const k=make();open(k);queue(k,'order',{mcvId:'red-mcv'});
 cmd(k,'collapse','faction.terminate',{factionId:'blue-one',successorFactionId:'blue-two',reason:'test'});
 const s=k.snapshot();
 assert.equal(s.factions['blue-one'].funds,0);assert.equal(s.factions['blue-two'].funds,500);
 assert.equal(s.economy.contracts.contract.status,'closed');assert.equal(s.economy.escrows['contract:contract'].funds,0);
 assert.equal(s.actors.pilot.status,'awaiting');assert.equal(wallet(k),120);assert.equal(stock(k),2);assert.equal(s.actors.deputy.proxyOf,'pilot')
});
test('personal contract release follows the original Actor instead of becoming public inheritance',()=>{
 const k=make();cmd(k,'xp','actor.award_experience',{actorId:'pilot',amount:3});
 cmd(k,'fund','contract.fund',{actorId:'pilot',contractId:'contract',missionId:'attack-c',planId:'field-bounty'},actor('pilot'));
 assert.equal(wallet(k),45);
 cmd(k,'collapse','faction.terminate',{factionId:'blue-one',successorFactionId:'blue-two',reason:'test'});
 assert.equal(wallet(k),120);assert.equal(faction(k,'blue-two'),500);assert.equal(contract(k).status,'closed')
});
test('contract expiration returns remaining money once; existing battle reward and its original claim remain separate',()=>{
 const d=quiet();d.economy.plans[0].ttl=1;
 const k=make({definition:d});open(k);wait(k);
 assert.equal(contract(k).status,'closed');assert.equal(faction(k),300);
 wait(k,'again');assert.equal(faction(k),300);assert.equal(k.history({type:'contract.closed'}).items.length,1)
});
test('authorized transfer can grant finite stock or move funds; player cannot forge grants or spend another wallet',()=>{
 const k=make();
 assert.throws(()=>transfer(k,'fake','pool:mission-fund','actor:pilot',999,'funds',actor('pilot')),e=>e.code==='FORBIDDEN');
 transfer(k,'funds','faction:blue-one','actor:pilot',30);assert.equal(faction(k),270);assert.equal(wallet(k),150);
 transfer(k,'item','pool:mission-fund','actor:pilot',2,'red-mcv');assert.equal(stock(k),4);
 const before=k.snapshot();
 assert.throws(()=>transfer(k,'bad-item','actor:pilot','faction:blue-one',1,'red-mcv'));assert.deepEqual(k.snapshot(),before);
 assert.throws(()=>transfer(k,'overdraw','actor:pilot','actor:helper',151));assert.deepEqual(k.snapshot(),before)
});
test('existing founding and no-combat occupation use the same audited ledger',()=>{
 const d=quiet();d.initial.owners['zone-b']=null;
 const k=make({definition:d});
 cmd(k,'occupy','region.occupy',{actorId:'pilot',regionId:'zone-b'},actor('pilot'));
 cmd(k,'found','faction.create',{actorId:'free',factionId:'free-faction',name:'Free faction',campId:'free-camp',campName:'Free camp',color:'#112233',arsenalId:'blue-kit'},actor('free'));
 assert.equal(wallet(k),110);assert.equal(wallet(k,'free'),50);assert.equal(k.snapshot().economy.sink.funds,60);
 const rows=k.ledger({limit:10}).items;assert.deepEqual(rows.map(r=>r.reason),['region_occupation','faction_creation']);
 assert.equal(k.ledger({account:'actor:pilot'}).items.length,1)
});
test('save reload verifies all held assets and ledger replay; altered balances or missing escrow fail closed',()=>{
 const k=make();open(k);queue(k,'order',{mcvId:'red-mcv'});const saved=k.snapshot(),l=make({saved});
 assert.deepEqual(l.snapshot(),saved);const r1=wait(k),r2=wait(l);assert.deepEqual(r1,r2);assert.deepEqual(k.snapshot(),l.snapshot());
 for(const alter of [
  s=>s.actors.pilot.funds++,
  s=>s.economy.escrows['contract:contract'].funds++,
  s=>delete s.economy.escrows['order:order'],
  s=>s.economy.ledger[0].amount++
 ]){
  const corrupt=structuredClone(saved);alter(corrupt);assert.throws(()=>make({saved:corrupt}))
 }
});
test('disk commit failure rolls back payouts, inventory and contract progress together',()=>{
 const tmp=mkdtempSync(join(tmpdir(),'owdt-economy-'));
 try{
  const store=localSaveStore(join(tmp,'world.json'));let fail=false;
  const k=make({persist:s=>{if(fail)throw Error('disk');store.persist(s)}});
  open(k);claim(k,'battle','pilot','attack-c',{mcvId:'red-mcv'});start(k,'battle');
  const before=k.snapshot();fail=true;
  assert.throws(()=>settle(k,'battle'),/disk/);assert.deepEqual(k.snapshot(),before);assert.deepEqual(store.read(),before);
  const l=make({saved:store.read(),persist:store.persist});settle(l,'battle');
  assert.equal(wallet(l),265);assert.equal(stock(l),1);assert.equal(contract(l).completed,1);assert.equal(l.snapshot().economy.sink.stock['red-mcv'],1)
 }finally{rmSync(tmp,{recursive:true,force:true})}
});
test('ledger pagination returns copies and invalid data contracts are rejected on load',()=>{
 const k=make();open(k);fight(k,'battle');
 const page=k.ledger({limit:2});assert.equal(page.items.length,2);assert.ok(page.next);
 page.items[0].amount=999999;assert.notEqual(k.ledger({limit:2}).items[0].amount,999999);
 assert.ok(k.ledger({after:page.next}).items.every(r=>r.sequence>page.next));
 for(const alter of [
  d=>delete d.war,
  d=>d.economy.items[0].arsenalId='unknown',
  d=>d.economy.stockRewards['unknown']={win:{},loss:{},draw:{}},
  d=>d.economy.plans[0].allowSelf=true,
  d=>d.economy.plans[2].executors.push('autonomous')
 ]){const d=quiet();alter(d);assert.throws(()=>make({definition:d}))}
});

test('human and queued proxy share one available MCV inventory; no double allocation',()=>{
 const d=quiet();d.initial.actors.find(a=>a.id==='pilot').stock['red-mcv']=1;
 const k=make({definition:d});
 queue(k,'order',{mcvId:'red-mcv'});const before=k.snapshot();
 assert.throws(()=>claim(k,'human','pilot','attack-c',{mcvId:'red-mcv'}),/Insufficient balance/);assert.deepEqual(k.snapshot(),before);
 cmd(k,'cancel','proxy.cancel',{actorId:'pilot',orderId:'order'},actor('pilot'));
 claim(k,'human','pilot','attack-c',{mcvId:'red-mcv'});
 assert.throws(()=>queue(k,'second',{mcvId:'red-mcv'}),/Insufficient balance/);
 abort(k,'human');assert.equal(stock(k),1)
});
test('winning capture pays its contract before closing the front and refunds remaining slots',()=>{
 const d=quiet();d.rules[0].commands.find(c=>c.type==='contest.open').args.target=10;
 const k=make({definition:d});open(k);
 const r=fight(k,'capture');
 assert.equal(r.captured,true);assert.equal(r.contract.executorFunds,25);
 assert.equal(contract(k).status,'closed');assert.equal(contract(k).completed,1);assert.equal(faction(k),275);
 assert.equal(escrow(k,'contract','contract').funds,0);assert.equal(k.snapshot().regions['zone-c'].ownerFactionId,'blue-one')
});
test('legitimate recovery contract can pay the awaiting Actor without transferring old public property',()=>{
 const k=make();
 cmd(k,'collapse','faction.terminate',{factionId:'blue-one',successorFactionId:null,reason:'test'});
 cmd(k,'offer','invitation.issue',{invitationId:'rescue',actorId:'pilot',factionId:'blue-two',requiresRescue:true});
 cmd(k,'mission','mission.publish',{missionId:'rescue-mission',templateId:'standard',target:{kind:'recovery',invitationId:'rescue',regionId:'zone-a'},factionIds:['blue-two'],ttl:3,maxCompletions:1});
 open(k,'field-bounty','faction:blue-two','contract','rescue-mission');
 const r=fight(k,'rescue','pilot','rescue-mission');
 assert.equal(r.contract.payee,'actor:pilot');assert.equal(wallet(k),265);assert.equal(faction(k,'blue-two'),175);
 assert.equal(k.snapshot().actors.pilot.status,'awaiting');assert.equal(k.snapshot().invitations.rescue.ready,true);
 cmd(k,'accept','invitation.accept',{actorId:'pilot',invitationId:'rescue'},actor('pilot'));
 assert.equal(wallet(k),265);assert.equal(stock(k),2);assert.equal(k.snapshot().actors.pilot.factionId,'blue-two');assert.equal(faction(k),300)
});
test('unfunded stock reservation cannot partially deduct investment or create a contract',()=>{
 const d=quiet();d.economy.pools.find(p=>p.id==='investment-fund').stock={};
 const k=make({definition:d}),before=k.snapshot();
 assert.throws(()=>open(k,'proxy-investment','actor:pilot'),/Insufficient balance/);assert.deepEqual(k.snapshot(),before)
});
test('rule can publish a preconfigured funded contract and transfer a finite pool allocation once',()=>{
 const d=quiet();
 d.rules.push({id:'economic-rule',trigger:{event:'world.ticked'},policy:'once',priority:1,when:{all:[]},commands:[
 {type:'economy.transfer',args:{from:'pool:mission-fund',to:'actor:pilot',asset:'funds',amount:10,reason:'test_grant'}},
 {type:'contract.publish',args:{contractId:'rule-contract',planId:'field-bounty',payer:'faction:blue-one',mission:{missionId:'rule-mission',templateId:'standard',target:{kind:'contest',contestId:'front-c',side:'attack'},factionIds:['blue-one'],ttl:5,maxCompletions:4}}}]});
 const k=make({definition:d});wait(k);
 assert.equal(wallet(k),130);assert.equal(faction(k),225);assert.equal(contract(k,'rule-contract').status,'open');
 const l=make({definition:d,saved:k.snapshot()});wait(l,'next');assert.equal(wallet(l),130);assert.equal(faction(l),225);
 assert.equal(l.snapshot().ruleRuns['economic-rule'],1)
});
