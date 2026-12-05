import {makeAuto,noAI,buy,advance,charge,cards,poolStock,wallet,treasury,publicStock,proposals,state,health} from '../examples/autonomy-scenario.mjs';
const next=(k,n=1)=>advance(k,'demo-'+(state(k).tick+1),n);
const show=(tag,x)=>console.log(tag,JSON.stringify(x,null,2));
console.log('OpenWDT-X Autonomy Pilot 0.1 | actual WorldKernel commands');
const personal=makeAuto(noAI);
show('Personal authorization / initial',{tick:0,charge:charge(personal),wallet:wallet(personal),card:cards(personal,'emergency-repair'),pool:poolStock(personal)});
next(personal,2);
show('Charged facility',{tick:state(personal).tick,charge:charge(personal),ready:personal.playerView('pilot').cardAuthorizations[0].personal.available});
buy(personal);
show('Purchased card',{charge:charge(personal),wallet:wallet(personal),card:cards(personal,'emergency-repair'),pool:poolStock(personal)});
const k=makeAuto(d=>{d.governance.intel.adjacentScore=75});
console.log('\nAutonomous faction / 8 deterministic world cycles');
for(let i=0;i<8;i++){
 next(k);
 const s=state(k);
 show('Cycle '+s.tick,{publicTreasury:treasury(k),publicStrikeCards:publicStock(k),charge:charge(k,'mind-tower'),targetIntegrity:health(k,'zone-b'),targetOwner:s.regions['zone-b'].ownerFactionId,proposals:proposals(k).map(p=>({type:p.action.type,status:p.status,proposer:p.actorId,openedAt:p.openedAt,approvedAt:p.approvedAt,closedAt:p.closedAt})),construction:Object.values(s.facilities.instances).filter(x=>x.id.startsWith('auto-fac-')).map(x=>({template:x.templateId,status:x.status,remaining:x.remaining}))});
}
show('Public expenses',state(k).economy.ledger.filter(l=>l.from==='faction:red-one'&&['facility_construction','card_authorization_fee','city_card_used'].includes(l.reason)));
const repair=makeAuto(d=>{d.governance.autonomy.buildTemplates={};d.economy.cardRules.cities.sites['enemy-city']=75});
next(repair);
show('Repair proposed',{integrity:health(repair,'zone-c'),proposal:proposals(repair)[0].action});
next(repair);
show('Repair executed',{integrity:health(repair,'zone-c'),status:proposals(repair)[0].status,expense:state(repair).economy.ledger.find(l=>l.reason==='city_repair')});
