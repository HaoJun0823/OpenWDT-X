import test from 'node:test';
import assert from 'node:assert/strict';
import {WorldKernel} from '../packages/core/v2/index.mjs';
import {makeOps,operationsDefinition,cmd,claim,start,settle,abort,wait,state,wallet,hold,actor,control,advance,useCard,repair,health,cards,quote} from '../examples/operations-scenario.mjs';
const opts=['cash-2000','advanced-tech','armor'];
const take=(k,id='fight',extra={})=>claim(k,id,{optionIds:opts,...extra});
const rejectUnchanged=(k,f)=>{const before=state(k);assert.throws(f);assert.deepEqual(state(k),before)};
test('optional purchases merge with the regional fee in one escrow and freeze a single configuration',()=>{
 const k=makeOps(),r=take(k).request;
 assert.equal(r.economy.cards.deploymentFee,71);assert.equal(r.tactical.extraFee,46);assert.equal(r.tactical.startingCredits,8000);assert.equal(r.tactical.techLevel,3);assert.deepEqual(r.tactical.units,{'armor-platoon':3});assert.equal(wallet(k),49);assert.equal(hold(k,'deployment','fight').funds,71);
 assert.deepEqual(r.tactical.purchases.map(x=>[x.id,x.price]),[['advanced-tech',10],['armor',20],['cash-2000',16]]);
});
test('cancel returns all paid support funds and selected cards',()=>{
 const k=makeOps();take(k,'fight',{cardIds:['field-funding']});assert.equal(wallet(k),49);assert.equal(cards(k,'field-funding'),0);abort(k,'fight');assert.equal(wallet(k),120);assert.equal(cards(k,'field-funding'),1);assert.equal(hold(k,'deployment','fight').funds,0);assert.equal(state(k).economy.sink.funds,0);
});
test('start consumes the total once; settlement cannot bill a second time',()=>{
 const k=makeOps();take(k);start(k,'fight');const begun=state(k);start(k,'fight');assert.deepEqual(state(k),begun);assert.equal(begun.economy.sink.funds,71);
 const r=settle(k,'fight','loss');assert.equal(r.deploymentFee,71);assert.equal(wallet(k),69);const saved=state(k);settle(k,'fight','loss','again');assert.deepEqual(state(k).economy,saved.economy);
});
test('normal-tier cash is more expensive and special options are unavailable without an operational hub',()=>{
 const k=makeOps(d=>{d.economy.cardRules.cities.sites['supply-city']=75});
 assert.equal(quote(k).fee,45);assert.equal(quote(k).tactical.options.find(x=>x.id==='advanced-tech').available,false);
 rejectUnchanged(k,()=>take(k));const r=claim(k,'cash',{optionIds:['cash-2000']}).request;assert.equal(r.tactical.extraFee,20);assert.equal(r.economy.cards.deploymentFee,65)
});
test('profile, arsenal, option uniqueness, total caps and funds are validated atomically',()=>{
 const k=makeOps();
 for(const extra of [{optionIds:['unknown']},{optionIds:['cash-2000','cash-2000']},{optionIds:['cash-4000','cash-2000']},{optionIds:['cash-4000'],cardIds:['field-funding']},{optionIds:['armor'],cardIds:['red-mcv']},{source:'external',optionIds:['cash-2000']}]){
  rejectUnchanged(k,()=>claim(k,'bad',extra));
 }
 const poor=makeOps(d=>d.initial.actors.find(x=>x.id==='pilot').funds=70);rejectUnchanged(poor,()=>take(poor))
});
test('same selected option can never be executed by an unverified external adapter',()=>{
 const k=makeOps();const r=claim(k,'ordinary',{source:'external'}).request;assert.equal(r.tactical,undefined);assert.equal(r.economy.cards.deploymentFee,25)
});
test('paid and card starting cash combine, but a cap is shared',()=>{
 const k=makeOps(),r=claim(k,'combined',{optionIds:['cash-2000'],cardIds:['field-funding']}).request;assert.equal(r.tactical.startingCredits,10000);assert.equal(r.economy.cards.startingCredits,2000);assert.equal(r.economy.cards.deploymentFee,41)
});
test('a historic purchase remains frozen after loss of the facility used to quote it',()=>{
 const k=makeOps();take(k);const r=k.battle('fight').request;
 cmd(k,'destroy','facility.destroy',{facilityId:'oil-base'});
 assert.equal(k.battle('fight').status,'issued');assert.equal(quote(k).fee,45);assert.deepEqual(k.battle('fight').request,r);
 start(k,'fight');assert.equal(state(k).economy.sink.funds,71)
});
test('tactical save roundtrip and tampering of effects or price detected',()=>{
 const k=makeOps();take(k);const before=state(k);
 assert.deepEqual(state(new WorldKernel({...operationsDefinition(),saved:before})),before);
 const bad=structuredClone(before);bad.war.battles.fight.request.tactical.startingCredits=9000;
 assert.throws(()=>new WorldKernel({...operationsDefinition(),saved:bad}));
});
test('global hostile city strike consumes exactly one card, never captures land or changes WP',()=>{
 const k=makeOps(),before=state(k),r=useCard(k,'enemy-city','city-strike','strike').value;
 assert.equal(r.before,100);assert.equal(r.after,75);assert.equal(health(k,'zone-c'),75);assert.equal(cards(k,'city-strike'),1);assert.deepEqual(state(k).regions,before.regions);assert.deepEqual(state(k).war.contests,before.war.contests);
 const after=state(k);useCard(k,'enemy-city','city-strike','strike');assert.deepEqual(state(k),after);rejectUnchanged(k,()=>useCard(k,'enemy-city','city-strike','strike','pilot','new-command'))
});
test('strike legality checks hostile owner, card ownership and authorized actor',()=>{
 const k=makeOps();
 rejectUnchanged(k,()=>useCard(k,'supply-city','city-strike','bad'));
 rejectUnchanged(k,()=>useCard(k,'relay-site','city-strike','bad2'));
 rejectUnchanged(k,()=>useCard(k,'enemy-city','red-mcv','bad3'));
 rejectUnchanged(k,()=>useCard(k,'enemy-city','city-strike','bad4','helper'));
 rejectUnchanged(k,()=>useCard(k,'not-a-city','city-strike','bad5'));
 rejectUnchanged(k,()=>cmd(k,'impersonate','city.use_card',{actorId:'pilot',siteId:'enemy-city',cardId:'city-strike',actionId:'bad6'},actor('helper')));
});
test('city integrity survives transfer and belongs to the place, not previous owner',()=>{
 const k=makeOps();useCard(k,'enemy-city','city-strike','strike');control(k,'zone-c','blue-one');assert.equal(health(k,'zone-c'),75);assert.equal(state(k).regions['zone-c'].ownerFactionId,'blue-one');repair(k,'enemy-city',5,'repair-captured');assert.equal(health(k,'zone-c'),80)
});
test('owned city repair costs only personal funds and restores regional discount immediately',()=>{
 const k=makeOps(d=>{d.economy.cardRules.cities.sites['supply-city']=75});assert.equal(quote(k).fee,45);
 const publicBefore=state(k).factions['blue-one'].funds;const r=repair(k,'supply-city',5,'repair').value;
 assert.equal(r.cost,10);assert.equal(wallet(k),110);assert.equal(state(k).factions['blue-one'].funds,publicBefore);assert.equal(health(k,'zone-a'),80);assert.equal(quote(k).fee,25)
});
test('repair card uses one card and no C; repair beyond cap or foreign city is refused',()=>{
 const k=makeOps(d=>{d.economy.cardRules.cities.sites['supply-city']=50});
 rejectUnchanged(k,()=>repair(k,'enemy-city',1,'foreign'));rejectUnchanged(k,()=>repair(k,'supply-city',26,'too-much'));
 useCard(k,'supply-city','emergency-repair','repair');assert.equal(health(k,'zone-a'),75);assert.equal(wallet(k),120);assert.equal(cards(k,'emergency-repair'),0);rejectUnchanged(k,()=>useCard(k,'supply-city','emergency-repair','empty'))
});
test('damaged and critical cities reduce facility income while maintenance remains payable',()=>{
 for(const [integrity,expected] of [[100,50],[75,25],[49,0]]){
  const k=makeOps(d=>{d.economy.cardRules.cities.sites['supply-city']=integrity});
  wait(k);const ledger=state(k).economy.ledger;
  assert.equal(ledger.filter(r=>r.reason==='facility_income'&&r.ref==='oil-base').reduce((s,r)=>s+r.amount,0),expected);
  assert.equal(ledger.filter(r=>r.reason==='facility_maintenance'&&r.ref==='oil-base').reduce((s,r)=>s+r.amount,0),5)
 }
});
test('hidden cities do not disclose live integrity; own city is visible, confirmed report is marked stale',()=>{
 const k=makeOps();assert.equal(k.playerView('pilot').cities.find(x=>x.siteId==='enemy-city').integrity,null);
 assert.equal(k.playerView('pilot').cities.find(x=>x.siteId==='supply-city').integrity,100);
 cmd(k,'intel','intelligence.observe',{factionId:'blue-one',regionId:'zone-c',level:2});
 assert.equal(k.playerView('pilot').cities.find(x=>x.siteId==='enemy-city').integrity,100);
 useCard(k,'enemy-city','city-strike','strike');const city=k.playerView('pilot').cities.find(x=>x.siteId==='enemy-city');assert.equal(city.integrity,100);assert.equal(city.stale,true)
});
test('integrity journal and asset ledger survive reload; altered integrity is refused',()=>{
 const k=makeOps();useCard(k,'enemy-city','city-strike','strike');const saved=state(k);
 assert.deepEqual(state(new WorldKernel({...operationsDefinition(),saved})),saved);
 const corrupt=structuredClone(saved);corrupt.war.cities['zone-c'].integrity=100;
 assert.throws(()=>new WorldKernel({...operationsDefinition(),saved:corrupt}),/City integrity audit/);
});
test('disk failure rolls back both the card consumption and the city effect',()=>{
 let fail=false;const k=makeOps(()=>{},{persist:()=>{if(fail)throw new Error('disk failure')}});
 fail=true;rejectUnchanged(k,()=>useCard(k,'enemy-city','city-strike','strike'));fail=false;useCard(k,'enemy-city','city-strike','strike');assert.equal(cards(k,'city-strike'),1);assert.equal(health(k,'zone-c'),75)
});
test('invalid package options, target rules, site ids and duplicate site regions fail authoring validation',()=>{
 for(const change of [
  d=>d.economy.cardRules.tactical.options[0].prices.base=-1,
  d=>d.economy.cardRules.tactical.options[1].hubTemplates=['missing'],
  d=>d.economy.cardRules.cities.cards['city-strike'].target='owned',
  d=>d.economy.cardRules.cities.sites['unknown']=100,
  d=>{d.war.sites.push({id:'alias',regionId:'zone-a'});d.economy.cardRules.cities.sites.alias=100}
 ])assert.throws(()=>makeOps(change));
});

test('preview includes legal held MCV alternatives and filters arsenal-specific paid support',()=>{
 const k=makeOps(),view=quote(k).tactical;
 assert.equal(view.source,'mock');assert.equal(view.options.some(x=>x.id==='armor'),true);
 const red=view.alternatives.find(x=>x.cardId==='red-mcv');
 assert.equal(red.arsenalId,'red-kit');assert.equal(red.options.some(x=>x.id==='armor'),false);
 assert.deepEqual(k.playerView('pilot').missions.find(m=>m.id==='attack-c').tactical,view);
});
test('a zero-integrity city does not consume a strike card for a no-op',()=>{
 const k=makeOps(d=>{d.economy.cardRules.cities.sites['enemy-city']=0});
 rejectUnchanged(k,()=>useCard(k,'enemy-city','city-strike','wasted'));
});
test('city card production via the existing facility stock effect uses a finite pool',()=>{
 const k=makeOps(d=>{
  const item='city-strike';d.economy.pools.find(p=>p.id==='production-fund').stock[item]=1;
  d.facilities.templates.find(t=>t.id==='refinery').effects.push({type:'stock',poolId:'production-fund',itemId:item,amount:1})
 });
 wait(k);assert.equal(state(k).factions['blue-one'].stock['city-strike'],1);assert.equal(state(k).economy.pools['production-fund'].stock['city-strike']??0,0);
 wait(k,'wait-again');assert.equal(state(k).factions['blue-one'].stock['city-strike'],1);
});
