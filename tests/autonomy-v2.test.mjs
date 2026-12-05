import test from 'node:test';
import assert from 'node:assert/strict';
import {WorldKernel,loadKernelPackage} from '../packages/core/v2/index.mjs';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {makeAuto,autonomyDefinition,noAI,buy,proposals,charge,treasury,publicStock,poolStock,state,wait,advance,cmd,actor,health,cards,wallet,useCard,control} from '../examples/autonomy-scenario.mjs';
const reject=(k,f)=>{const s=state(k);assert.throws(f);assert.deepEqual(state(k),s)};
const tick=(k,n=1)=>advance(k,'advance-'+(state(k).tick+1)+'-'+n,n);
const autoOnly=d=>{d.governance.autonomy.buildTemplates={};d.governance.autonomy.cooldownTicks=1};
const personal=(k,id='pilot')=>k.playerView(id).cardAuthorizations.find(x=>x.personal.facilityId==='oil-base').personal;
const propose=(k,proposalId,action)=>cmd(k,'create-'+proposalId,'proposal.create',{actorId:'pilot',proposalId,action},actor('pilot'));
test('authorization charges only in maintained world cycles; no payment before ready',()=>{
 const k=makeAuto(noAI);assert.equal(charge(k),0);reject(k,()=>buy(k));tick(k);assert.equal(charge(k),1);reject(k,()=>buy(k));tick(k);assert.equal(charge(k),2);assert.equal(personal(k).available,true);
});
test('personal card issuance is atomic, finite and charges exactly one fee',()=>{
 const k=makeAuto(noAI);tick(k,2);const r=buy(k).value;
 assert.equal(r.cost,20);assert.equal(r.itemId,'emergency-repair');assert.equal(wallet(k),100);assert.equal(cards(k,'emergency-repair'),1);assert.equal(poolStock(k),2);assert.equal(charge(k),0);
 const saved=state(k);assert.deepEqual(buy(k).value,r);assert.deepEqual(state(k),saved);
 reject(k,()=>buy(k,'buy','oil-base','pilot','different-command'));reject(k,()=>buy(k,'too-early'))
});
test('one charged facility is shared; holding limit prevents a second personal acquisition',()=>{
 const k=makeAuto(noAI);tick(k,2);buy(k);tick(k,2);assert.equal(charge(k),2);assert.equal(personal(k).held,1);assert.equal(personal(k).available,false);reject(k,()=>buy(k,'second'));
});
test('pool exhaustion and insufficient wallet do not burn charge or debit',()=>{
 for(const change of [d=>{delete d.economy.pools.find(p=>p.id==='production-fund').stock['emergency-repair']},d=>{d.initial.actors.find(x=>x.id==='pilot').funds=19}]){
  const k=makeAuto(d=>{noAI(d);change(d)});tick(k,2);assert.equal(charge(k),2);reject(k,()=>buy(k));assert.equal(personal(k).available,false);
 }
});
test('damaged-city authorization remains unavailable until city and charge are restored',()=>{
 const k=makeAuto(d=>{noAI(d);d.economy.cardRules.cities.sites['supply-city']=75});tick(k,2);assert.equal(charge(k),0);
 cmd(k,'repair','city.repair',{actorId:'pilot',siteId:'supply-city',points:5,actionId:'repair'},actor('pilot'));tick(k,2);assert.equal(charge(k),2);buy(k);assert.equal(cards(k,'emergency-repair'),1)
});
test('loss of facility destroys future charge but not acquired cards',()=>{
 const k=makeAuto(noAI);tick(k,2);buy(k);tick(k);cmd(k,'destroy','facility.destroy',{facilityId:'oil-base'});assert.equal(charge(k),0);assert.equal(cards(k,'emergency-repair'),1);reject(k,()=>buy(k,'lost'));
});
test('only controlled facilities can issue cards; players cannot issue from public treasury or impersonate BOT',()=>{
 const k=makeAuto(noAI);tick(k,2);
 reject(k,()=>buy(k,'foreign','mind-tower'));reject(k,()=>buy(k,'other','oil-base','helper'));
 reject(k,()=>cmd(k,'public','facility.authorize_public_card',{factionId:'blue-one',facilityId:'oil-base',actionId:'public'},actor('pilot')));
 reject(k,()=>cmd(k,'bot','facility.authorize_card',{actorId:'opposition',facilityId:'mind-tower',actionId:'bot'},actor('opposition')));
});
test('public issue uses same charge, budget and finite pool, independently of personal holding',()=>{
 const k=makeAuto(noAI);tick(k,2);const before=treasury(k,'blue-one');
 cmd(k,'public','facility.authorize_public_card',{factionId:'blue-one',facilityId:'oil-base',actionId:'public'});
 assert.equal(treasury(k,'blue-one'),before-20);assert.equal(publicStock(k,'emergency-repair','blue-one'),1);assert.equal(cards(k,'emergency-repair'),0);assert.equal(charge(k),0);
 reject(k,()=>buy(k,'conflict'));
});
test('card acquisition reloads; tampered charge and ledger-backed history are refused',()=>{
 const k=makeAuto(noAI);tick(k,2);buy(k);const saved=state(k);
 assert.deepEqual(state(new WorldKernel({...autonomyDefinition(noAI),saved})),saved);
 const corrupt=structuredClone(saved);corrupt.facilities.instances['oil-base'].charge=2;
 assert.throws(()=>new WorldKernel({...autonomyDefinition(noAI),saved:corrupt}),/authorization charge/);
 const altered=structuredClone(saved);altered.history.find(e=>e.type==='facility.card_authorized').payload.cost++;
 assert.throws(()=>new WorldKernel({...autonomyDefinition(noAI),saved:altered}),/authorization history/);
});
test('persist failure rolls back purchase payment, grant, charge and action receipt',()=>{
 let fail=false;const k=makeAuto(noAI,{persist:()=>{if(fail)throw new Error('disk failure')}});tick(k,2);fail=true;reject(k,()=>buy(k));fail=false;buy(k);assert.equal(cards(k,'emergency-repair'),1)
});
test('AI representative proposes a real public construction project, then obtains actual votes and construction',()=>{
 const k=makeAuto();tick(k);let [p]=proposals(k);
 assert.equal(p.actorId,'opposition');assert.equal(p.action.type,'facility.build');assert.equal(p.action.args.regionId,'zone-f');assert.equal(p.status,'open');assert.equal(p.chambers[0].seats[0].vote,null);assert.equal(state(k).facilities.instances[p.action.args.facilityId],undefined);
 const before=treasury(k);tick(k);p=proposals(k)[0];assert.equal(p.status,'executed');assert.ok(p.approvedAt!==null);assert.equal(state(k).facilities.instances[p.action.args.facilityId].status,'building');assert.ok(treasury(k)<before);assert.equal(state(k).actors.opposition.funds,0);
 assert.ok(state(k).economy.ledger.some(l=>l.reason==='facility_construction'&&l.from==='faction:red-one'&&l.amount===80))
});
test('AI proposes only as BOT representative; a player-represented faction is not auto-governed',()=>{
 const k=makeAuto();tick(k,3);
 assert.equal(proposals(k,'blue-one').length,0);assert.equal(proposals(k,'blue-two').length,0);
});
test('a human-controlled decisive voting seat is never voted by the planner',()=>{
 const k=makeAuto((d)=>{
  d.initial.actors.find(x=>x.id==='helper').factionId='red-one';d.initial.actors.find(x=>x.id==='helper').experience=8;
  d.governance.initialOffices['blue-two']={representative:null,officers:[]}
 });
 tick(k);let p=proposals(k)[0];tick(k);p=proposals(k)[0];
 assert.equal(p.status,'open');assert.equal(p.chambers[0].seats.find(x=>x.actorId==='helper').vote,null);
 assert.equal(state(k).facilities.instances[p.action.args.facilityId],undefined);
 cmd(k,'yes','proposal.vote',{actorId:'helper',proposalId:p.id,chamberKind:'faction',chamberId:'red-one',choice:'yes'},actor('helper'));
 tick(k);assert.equal(proposals(k)[0].status,'executed')
});
test('BOT no votes are respected and construction never bypasses rejection',()=>{
 const k=makeAuto(d=>{d.governance.botYesBps=0});tick(k);const p=proposals(k)[0];tick(k);assert.equal(proposals(k)[0].status,'rejected');assert.equal(state(k).facilities.instances[p.action.args.facilityId],undefined)
});
test('treasury reserve is checked again after proposal and before execution',()=>{
 const k=makeAuto();tick(k);const p=proposals(k)[0];const money=treasury(k);
 cmd(k,'drain','economy.transfer',{from:'faction:red-one',to:'faction:blue-one',asset:'funds',amount:money-100,reason:'test_reserve'});
 tick(k);assert.equal(proposals(k)[0].status,'canceled');assert.equal(proposals(k)[0].reason,'autonomous_budget_or_authority');assert.equal(state(k).facilities.instances[p.action.args.facilityId],undefined)
});
test('poor BOT faction skips unaffordable projects and preserves personal accounts',()=>{
 const k=makeAuto(d=>{d.initial.factions.find(f=>f.id==='red-one').funds=30});const b=wallet(k);tick(k,2);assert.equal(proposals(k).length,0);assert.equal(wallet(k),b);assert.equal(state(k).actors.opposition.funds,0)
});
test('BOT repair proposal pays public funds and restores actual city integrity',()=>{
 const k=makeAuto(d=>{autoOnly(d);d.economy.cardRules.cities.sites['enemy-city']=75});
 tick(k);const p=proposals(k)[0];assert.equal(p.action.type,'city.public_repair');assert.equal(p.action.args.points,5);assert.equal(health(k,'zone-c'),75);tick(k);assert.equal(health(k,'zone-c'),80);assert.equal(proposals(k)[0].status,'executed');
 assert.ok(state(k).economy.ledger.some(l=>l.reason==='city_repair'&&l.from==='faction:red-one'&&l.amount===10))
});
test('BOT may claim a public strategic card but only after charge and approval',()=>{
 const k=makeAuto(autoOnly);tick(k);assert.equal(proposals(k).length,0);tick(k);let [p]=proposals(k);assert.equal(p.action.type,'facility.authorize_public_card');assert.equal(publicStock(k),0);tick(k);assert.equal(proposals(k)[0].status,'executed');assert.equal(publicStock(k),1);assert.equal(charge(k,'mind-tower'),0);
 assert.ok(state(k).economy.ledger.some(l=>l.reason==='card_authorization_fee'&&l.from==='faction:red-one'&&l.amount===40))
});
test('BOT does not strike a hidden city and does not bypass holding cap',()=>{
 const k=makeAuto(autoOnly);tick(k,8);assert.equal(publicStock(k),1);assert.equal(health(k,'zone-a'),100);assert.equal(health(k,'zone-b'),100);assert.equal(proposals(k).filter(p=>p.action.type==='facility.authorize_public_card').length,1);
 assert.equal(proposals(k).filter(p=>p.action.type==='city.public_use_card').length,0)
});
test('BOT can use public strategic cards against confirmed hostile sites via votes',()=>{
 const k=makeAuto(d=>{autoOnly(d);d.governance.intel.adjacentScore=75});
 tick(k,3);assert.equal(publicStock(k),1);const action=proposals(k).find(p=>p.action.type==='city.public_use_card');assert.ok(action);assert.equal(action.action.args.siteId,'relay-site');tick(k);assert.equal(health(k,'zone-b'),75);assert.equal(publicStock(k),0);assert.equal(state(k).regions['zone-b'].ownerFactionId,'blue-two');
 assert.ok(state(k).economy.ledger.some(l=>l.reason==='city_card_used'&&l.from==='faction:red-one'))
});
test('public city proposals cannot spend other factions funds or bypass actor auth',()=>{
 const k=makeAuto(noAI);reject(k,()=>propose(k,'foreign',{type:'city.public_repair',args:{factionId:'red-one',siteId:'enemy-city',points:5,actionId:'foreign'}}));
 reject(k,()=>cmd(k,'direct','city.public_repair',{factionId:'blue-one',siteId:'supply-city',points:5,actionId:'direct'},actor('pilot')))
});
test('AI proposals stop when the representative changes, and never force proxy autonomy',()=>{
 const k=makeAuto();tick(k);cmd(k,'vacate','governance.appoint',{factionId:'red-one',representative:null,officers:[]});
 assert.equal(proposals(k)[0].status,'canceled');tick(k,3);assert.equal(proposals(k).length,1)
});
test('same seed and commands yield identical autonomous proposals, ledger and snapshot after reload',()=>{
 const a=makeAuto(),b=makeAuto();tick(a,5);tick(b,5);assert.deepEqual(state(a),state(b));const c=new WorldKernel({...autonomyDefinition(),saved:state(a)});tick(a,3);tick(c,3);assert.deepEqual(state(a),state(c))
});
test('invalid package authorization, shared charge or planner policy is rejected',()=>{
 for(const change of [
 d=>{d.facilities.templates.find(t=>t.id==='refinery').effects.find(e=>e.type==='authorization').chargeTicks=0},
 d=>{d.facilities.templates.find(t=>t.id==='refinery').effects.find(e=>e.type==='authorization').itemId='red-mcv'},
 d=>{d.facilities.templates.find(t=>t.id==='mind-array').effects.push({type:'ability',abilityId:'test',chargeTicks:2,radius:1,target:'hostile'})},
 d=>{d.governance.autonomy.buildTemplates.unknown=100},d=>{d.governance.autonomy.reserveFunds=-1}
 ])assert.throws(()=>makeAuto(change))
});

test('restored disabled facility and city are separate repair decisions',()=>{
 const k=makeAuto(d=>{autoOnly(d);d.facilities.placements.find(x=>x.id==='mind-tower').status='disabled'});
 tick(k);assert.equal(proposals(k)[0].action.type,'facility.restore');tick(k);assert.equal(state(k).facilities.instances['mind-tower'].status,'active');assert.equal(charge(k,'mind-tower'),0);tick(k);assert.equal(charge(k,'mind-tower'),1)
});
test('one-tick authorizations do not recharge within their approval tick',()=>{
 const k=makeAuto(d=>{autoOnly(d);d.facilities.templates.find(t=>t.id==='mind-array').effects[0].chargeTicks=1});
 tick(k);assert.equal(proposals(k)[0].action.type,'facility.authorize_public_card');tick(k);assert.equal(charge(k,'mind-tower'),0);assert.equal(publicStock(k),1);tick(k);assert.equal(charge(k,'mind-tower'),1)
});
test('ordinary player public purchase is also governed by votes and cannot be executed before approval',()=>{
 const k=makeAuto(noAI);tick(k,2);
 const action={type:'facility.authorize_public_card',args:{factionId:'blue-one',facilityId:'oil-base',actionId:'approved-buy'}};
 propose(k,'authorize',action);
 reject(k,()=>cmd(k,'too-early','proposal.execute',{actorId:'pilot',proposalId:'authorize'},actor('pilot')));
 cmd(k,'vote','proposal.vote',{actorId:'pilot',proposalId:'authorize',chamberKind:'faction',chamberId:'blue-one',choice:'yes'},actor('pilot'));
 cmd(k,'execute','proposal.execute',{actorId:'pilot',proposalId:'authorize'},actor('pilot'));
 assert.equal(publicStock(k,'emergency-repair','blue-one'),1);assert.equal(charge(k),0);assert.equal(wallet(k),120)
});
test('operator transfer cannot forge internal card authorization or city ledger reasons',()=>{
 const k=makeAuto(noAI);
 for(const reason of ['card_authorization_fee','card_authorization_grant','city_card_used','city_repair'])
  reject(k,()=>cmd(k,'forge-'+reason,'economy.transfer',{from:'pool:production-fund',to:'actor:pilot',asset:'emergency-repair',amount:1,reason}))
});
test('world-cycle persistence failure rolls back autonomous proposal and vote history',()=>{
 let fail=false;const k=makeAuto(()=>{},{persist:()=>{if(fail)throw new Error('disk failure')}});
 fail=true;reject(k,()=>tick(k));fail=false;tick(k);assert.equal(proposals(k).length,1);
 fail=true;reject(k,()=>tick(k));fail=false;tick(k);assert.equal(proposals(k)[0].status,'executed')
});

test('restricted history keeps personal acquisition private and shares public actions with the faction',()=>{
 const dir=fileURLToPath(new URL('./fixtures/strategic-v2/',import.meta.url));
 const map=JSON.parse(readFileSync(new URL('./fixtures/strategic-v2/map.json',import.meta.url),'utf8')),pkg=loadKernelPackage(dir,map),d=structuredClone(pkg.definition);
 d.director.fronts.maxNewPerTick=0;
 for(const b of d.initial.actors.filter(a=>a.kind==='bot'))d.director.simulation.botPolicies[b.id]={enabled:false,skill:100,followBps:0,weights:{attack:100,defense:100,site:100,recovery:100}};
 d.economy.items.push({id:'city-strike',arsenalId:null,profileIds:[],card:{kind:'strategic'}});
 d.economy.pools.find(p=>p.id==='production-fund').stock['city-strike']=3;
 d.war.sites.push({id:'target-city',regionId:'zone-c'});
 d.economy.cardRules={deploymentFees:{},maxSupportCards:0,cities:{sites:{'target-city':100},cards:{'city-strike':{delta:-25,target:'hostile'}},repairCostPerPoint:2,maxRepairPerAction:25}};
 d.facilities.templates.find(t=>t.id==='command-post').effects.push({type:'authorization',itemId:'city-strike',poolId:'production-fund',cost:20,chargeTicks:1,holdLimit:1});
 const k=new WorldKernel({...pkg,definition:d,campaignId:'auth-journal',clock:()=>1700000000000});
 tick(k);buy(k,'private','command-origin');
 const events=(id,type)=>k.playerHistory(id,{limit:500}).items.filter(e=>e.type===type);
 assert.equal(events('pilot','facility.card_authorized').length,1);
 assert.equal(events('wing','facility.card_authorized').length,0);
 tick(k);cmd(k,'public','facility.authorize_public_card',{factionId:'blue-one',facilityId:'command-origin',actionId:'public'});
 assert.equal(events('wing','facility.card_authorized').length,1);
 assert.equal(events('helper','facility.card_authorized').length,0);
 cmd(k,'strike','city.public_use_card',{factionId:'blue-one',siteId:'target-city',cardId:'city-strike',actionId:'strike'});
 assert.equal(events('wing','city.integrity_changed')[0].payload.sourceFactionId,'blue-one');
 assert.equal(events('helper','city.integrity_changed').length,0)
});
